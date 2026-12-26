// Opt in on an unlocked Windows desktop. The test briefly places its own
// sample button under the pointer. It never sends keyboard or mouse input.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from '@playwright/test'
import { startPlayground } from './playground.mjs'

if (process.platform !== 'win32') throw Error('This test requires an interactive Windows desktop.')
const cargo = spawn('cargo', ['test', '--locked', '--manifest-path', 'src-tauri/Cargo.toml',
  '--no-run', '--message-format=json-render-diagnostics'], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true })
let binary
createInterface({ input: cargo.stdout }).on('line', line => {
  if (!line.startsWith('{')) return
  const event = JSON.parse(line)
  if (event.target?.name === 'pinpoint' && event.profile?.test && event.executable) binary = event.executable
})
const [code] = await once(cargo, 'close')
assert.ok(code === 0 && binary, 'Missing the native test binary')
execFileSync(binary, ['--exact', 'uia::tests::native_dialog_hit_test_move_password_and_destroy', '--ignored'], {
  stdio: 'inherit', windowsHide: true,
})

const listener = createServer().listen(0, '127.0.0.1')
await once(listener, 'listening')
const port = listener.address().port
await new Promise(resolve => listener.close(resolve))
const parent = await realpath(tmpdir())
const workspace = await mkdtemp(join(parent, 'pinpoint-windows-'))
let app, browser, fixture, closed
try {
  process.env.WEBVIEW2_USER_DATA_FOLDER = join(workspace, 'WebView')
  process.env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-address=127.0.0.1 --remote-debugging-port=' + port
  app = await startPlayground({ desktop: true, workspace, home: workspace, watch: false })
  assert.ok(app.pid, 'Cannot identify the Pinpoint child process')
  const cdp = 'http://127.0.0.1:' + port
  for (let i = 0; i < 80; i++) {
    if ((await fetch(cdp + '/json/version').catch(() => undefined))?.ok) break
    await delay(250)
  }
  browser = await chromium.connectOverCDP(cdp, { timeout: 5000 })
  const page = browser.contexts()[0].pages()[0]
  page.setDefaultTimeout(10000)
  await page.waitForURL('http://127.0.0.1:5173/')
  await page.getByText('Local', { exact: true }).waitFor()
  await page.getByText('Windows UIA', { exact: false }).first().waitFor({ state: 'attached' })
  const button = name => page.getByRole('button', { name, exact: true })
  const pins = async () => (await fetch('http://127.0.0.1:47821/pins')).json()

  fixture = spawn(binary, ['--exact', 'uia::tests::desktop_hotkey_fixture', '--ignored', '--nocapture'], {
    stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true,
    env: { ...process.env, PINPOINT_TEST_DESKTOP_PID: String(app.pid) },
  })
  closed = once(fixture, 'close').then(([code]) => code)
  const editor = page.getByLabel('Pin editor', { exact: true })
  await editor.getByText('Pinpoint sample button', { exact: true }).waitFor()
  assert.deepEqual(await pins(), [], 'A capture should be an unsaved draft')
  await editor.getByLabel('Slug', { exact: true }).fill('sample-button')
  await button('Save pin').click()
  await editor.getByText('Saved @sample-button', { exact: true }).waitFor()
  const [pin] = await pins()
  assert.equal(pin.target.kind, 'windows-uia')
  assert.equal(pin.target.processId, fixture.pid)
  assert.equal(pin.target.path.at(-1).automationId, '42')
  assert.equal(pin.target.path.at(-1).name, 'Pinpoint sample button')
  assert.equal(pin.target.path[0].name, '')
  assert.ok(!JSON.stringify(pin).includes('Private test window title'))
  assert.deepEqual(pin.propertyDiff, {})
  assert.deepEqual(JSON.parse(await readFile(join(workspace, '.pinpoint', 'pins.json'), 'utf8')), [pin])

  await button('Close').click()
  await button('Pins').click()
  await button('@sample-button').click()
  await button('Properties').click()
  await button('Locate control').click()
  await editor.locator('[data-location="attached"]').waitFor()
  fixture.stdin.end()
  assert.equal(await closed, 0)
  await button('Locate control').click()
  await editor.locator('[data-location="detached"]').waitFor()
  console.log('Windows UIA capture, draft, save, reopen, live locate and detach passed.')
} finally {
  if (fixture && !fixture.stdin.destroyed) fixture.stdin.end()
  await closed
  await browser?.close().catch(() => {})
  await app?.stop()
  if (dirname(workspace) === parent && basename(workspace).startsWith('pinpoint-windows-')) {
    await rm(workspace, { recursive: true, force: true, maxRetries: 10 })
  }
}
