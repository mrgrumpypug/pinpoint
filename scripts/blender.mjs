import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { startPlayground } from './playground.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const url = 'http://127.0.0.1:47821/health'
const companion = resolve(root, '..', 'pinpoint-blender', 'pinpoint_bridge.py')

function findBlender() {
  const candidates = process.env.BLENDER_BIN ? [process.env.BLENDER_BIN] : [
    'blender',
    ...(process.platform === 'win32' ? [
      join(process.env.ProgramFiles || 'C:/Program Files', 'Blender Foundation', 'Blender 5.3', 'blender.exe'),
    ] : []),
    ...(process.platform === 'darwin' ? ['/Applications/Blender.app/Contents/MacOS/Blender'] : []),
  ]
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8', windowsHide: true })
    if (!probe.error && probe.status === 0 && /^Blender \d+/m.test(probe.stdout)) return candidate
  }
  throw Error('Blender executable unavailable. Set BLENDER_BIN to the full executable path. Tested with Blender 5.3.')
}

export function sameWorkspace(health, workspace) {
  return health?.ok === true && typeof health.workspace === 'string' && isAbsolute(health.workspace) &&
    relative(health.workspace, workspace) === ''
}

async function currentHost(workspace) {
  let response
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(2000), redirect: 'error' })
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false
    throw Error('Cannot verify the active Pinpoint host.', { cause: error })
  }
  if (!response.ok || !sameWorkspace(await response.json(), workspace)) {
    throw Error('Port 47821 belongs to a different workspace or service. Close it or select the correct PINPOINT_WORKSPACE.')
  }
  return true
}

export function blenderArgs({ test, online, bridge = companion }, workspace) {
  if (!isAbsolute(bridge)) throw Error('PINPOINT_BLENDER_BRIDGE must be an absolute path to the panel script.')
  if (test) return ['--background', '--factory-startup', '--online-mode', '--python-exit-code', '1',
    '--python', join(dirname(bridge), 'test_bridge.py'), '--', '--live', workspace]
  return [...(online ? ['--online-mode'] : []), '--python', bridge]
}

async function main() {
  const { values } = parseArgs({ options: {
    test: { type: 'boolean' }, 'online-mode': { type: 'boolean' }, 'no-open': { type: 'boolean' },
  } })
  // The optional companion is a separate checkout. Never fetch or install
  // a Python script on behalf of the user.
  const bridge = process.env.PINPOINT_BLENDER_BRIDGE || companion
  if (!isAbsolute(bridge) || !(await stat(bridge).catch(() => undefined))?.isFile()) {
    throw Error('Clone https://github.com/mrgrumpypug/pinpoint-blender into ../pinpoint-blender ' +
      'or set PINPOINT_BLENDER_BRIDGE to the absolute path of a trusted pinpoint_bridge.py script.')
  }
  const executable = findBlender()
  const temp = await realpath(tmpdir())
  const scratch = values.test ? await mkdtemp(join(temp, 'pinpoint-blender-')) : undefined
  let host
  try {
    const workspace = scratch ?? await realpath(process.env.PINPOINT_WORKSPACE || root)
    if (scratch || !await currentHost(workspace)) {
      host = await startPlayground({ workspace, home: scratch, open: !scratch && !values['no-open'] })
    }
    console.log('Pinpoint workspace', workspace)
    if (!scratch) console.log('Use the Pinpoint tab in the 3D View sidebar. Blender must allow network access for loopback IPC.')
    const args = blenderArgs({ test: values.test, online: values['online-mode'], bridge }, workspace)
    const child = spawn(executable, args, {
      cwd: root, windowsHide: !!scratch, stdio: 'inherit',
      env: { ...process.env, PINPOINT_WORKSPACE: workspace, PYTHONDONTWRITEBYTECODE: '1',
        ...(scratch ? { TEMP: scratch, TMP: scratch, TMPDIR: scratch, BLENDER_USER_RESOURCES: scratch } : {}) },
    })
    const [code, signal] = await once(child, 'close')
    if (code !== 0) throw Error('Blender exited with ' + (signal || code))
  } finally {
    await host?.stop()
    if (scratch && dirname(scratch) === temp && basename(scratch).startsWith('pinpoint-blender-')) {
      await rm(scratch, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
