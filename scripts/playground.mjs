import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { realpath } from 'node:fs/promises'
import { createServer as createSocket } from 'node:net'
import { relative, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const host = '127.0.0.1'

async function buildHost(desktop) {
  // Read Cargo's executable path so CARGO_TARGET_DIR and native target
  // overrides work without assuming the default target/debug directory.
  const args = ['build', '--locked', '--manifest-path', 'src-tauri/Cargo.toml',
    '--message-format=json-render-diagnostics']
  if (!desktop) args.push('--no-default-features')
  const cargo = spawn('cargo', args, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true })
  let executable
  const lines = createInterface({ input: cargo.stdout })
  lines.on('line', line => {
    if (!line.startsWith('{')) return
    const event = JSON.parse(line)
    if (event.reason === 'compiler-artifact' && event.target.name === 'pinpoint' && event.executable) {
      executable = event.executable
    }
  })
  const [code] = await once(cargo, 'close')
  if (code !== 0 || !executable) throw Error('Could not build the Pinpoint host. See Cargo diagnostics above.')
  return executable
}

async function ensureFreePort(port) {
  const socket = createSocket()
  socket.listen(port, host)
  try {
    await once(socket, 'listening')
  } catch (error) {
    throw Error('Cannot start Pinpoint on ' + host + ':' + port + '. Close the existing process first.', { cause: error })
  } finally {
    socket.close()
  }
}

async function waitForHealth(child, workspace) {
  const deadline = Date.now() + 30_000
  const url = 'http://127.0.0.1:47821/health'
  let detail = ''
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw Error('Pinpoint host exited during startup (' + (child.exitCode ?? child.signalCode) + '). See host diagnostics above.')
    }
    const response = await fetch(url, {
      redirect: 'error', signal: AbortSignal.timeout(1_000),
    }).catch(error => { detail = error.cause?.message ?? error.message })
    if (response?.ok) {
      const status = await response.json()
      if (status.ok && typeof status.workspace === 'string' && relative(status.workspace, workspace) === '') return
      throw Error('Workspace mismatch at ' + url + '. Expected ' + workspace + ' and received ' + status.workspace + '.')
    }
    if (response) detail = 'HTTP ' + response.status
    await delay(100)
  }
  throw Error('Pinpoint startup health check failed at ' + url + ' (' + detail + ').')
}

export async function startPlayground({
  desktop = false, open = false, workspace = process.env.PINPOINT_WORKSPACE || root, home, watch = true,
} = {}) {
  const directory = await realpath(workspace)
  await Promise.all([ensureFreePort(5173), ensureFreePort(47821)])
  const executable = await buildHost(desktop)
  const vite = await createServer({ root, server: {
    host, port: 5173, strictPort: true, open: false,
    ...(!watch && { watch: null, hmr: false }),
  } })
  let child
  let closing
  function killHost() {
    if (child && child.exitCode === null && child.signalCode === null) child.kill()
  }
  function stop() {
    return closing ??= (async () => {
      const running = child && child.exitCode === null && child.signalCode === null
      const stopped = running ? once(child, 'close') : Promise.resolve()
      killHost()
      await Promise.all([vite.close(), stopped])
      process.off('exit', killHost)
    })()
  }
  process.once('exit', killHost)
  try {
    // Desktop opens the configured devUrl immediately. Never hand a browser
    // session to a daemon that was already running in a different workspace.
    if (desktop) await vite.listen()
    child = spawn(executable, [], {
      cwd: root, stdio: 'inherit', windowsHide: !desktop,
      env: { ...process.env, PINPOINT_WORKSPACE: directory, ...(home ? { HOME: home, USERPROFILE: home } : {}) },
    })
    await once(child, 'spawn')
    const closed = once(child, 'close').then(async ([code]) => {
      await stop()
      return code
    })
    await waitForHealth(child, directory)
    if (!desktop) await vite.listen()
    vite.printUrls()
    if (!desktop && open) vite.openBrowser()
    return { stop, closed, pid: child.pid }
  } catch (error) {
    await stop()
    throw error
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    desktop: { type: 'boolean' }, 'no-open': { type: 'boolean' },
  } })
  const session = await startPlayground({ desktop: values.desktop, open: !values['no-open'] })
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => void session.stop())
  process.exitCode = (await session.closed) ?? 0
}
