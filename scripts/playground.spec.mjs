import { test, expect } from '@playwright/test'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { startPlayground } from './playground.mjs'

// The SDK belongs to the MCP package. Exercise its production entry point
// from outside the checkout, just as a local coding client would.
const fromMcp = createRequire(new URL('../packages/mcp/package.json', import.meta.url))
const { Client } = fromMcp('@modelcontextprotocol/sdk/client/index.js')
const { StdioClientTransport } = fromMcp('@modelcontextprotocol/sdk/client/stdio.js')
const api = 'http://127.0.0.1:47821'
let directory, workspace, home, host, client

test.beforeAll(async () => {
  test.setTimeout(600_000) // First Cargo build on an empty CI runner
  directory = await mkdtemp(join(await realpath(tmpdir()), 'pinpoint-smoke-'))
  workspace = join(directory, 'project')
  home = join(directory, 'profile')
  await Promise.all([mkdir(workspace), mkdir(home)])
  host = await startPlayground({ workspace, home, watch: false })
  client = new Client({ name: 'pinpoint-playground', version: '0.2.0' })
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [resolve('packages/mcp/dist/index.js')], cwd: directory,
    env: { PINPOINT_WORKSPACE: workspace, HOME: home, USERPROFILE: home },
  }))
})

test.afterAll(async () => {
  await Promise.all([client?.close(), host?.stop()])
  if (directory && dirname(directory) === await realpath(tmpdir()) && basename(directory).startsWith('pinpoint-smoke-')) {
    await rm(directory, { recursive: true, force: true, maxRetries: 3 })
  }
})

test.beforeEach(async ({ page }) => {
  const snapshot = page.waitForResponse(r => r.url() === api + '/pins' && r.ok())
  await page.goto('/')
  await snapshot
})

async function call(name, args) {
  const result = await client.callTool({ name: 'pinpoint_' + name, arguments: args })
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
  return result.structuredContent
}

async function resource(path) {
  const { contents } = await client.readResource({ uri: 'pinpoint://' + path })
  return JSON.parse(contents[0].text)
}

const button = (page, name) => page.getByRole('button', { name, exact: true })
const badge = (page, slug) => page.locator('[data-pin-slug="' + slug + '"]')

async function savePatch(page, slug) {
  await page.getByLabel('Slug').fill(slug)
  const response = page.waitForResponse(r => r.url() === api + '/pins/' + slug + '/writeback' && r.request().method() === 'POST')
  await button(page, 'Apply Direct Writeback').click()
  const result = await response
  expect(result.ok(), await result.text()).toBeTruthy()
  const { path, css } = await result.json()
  expect(await readFile(join(workspace, path), 'utf8')).toBe(css)
  await button(page, 'Close').click()
  return css
}

test('resize, upload font, write CSS, resolve via MCP and recover offline', async ({ page }) => {
  const title = page.locator('#hero-title')
  await button(page, 'Inspect').click()
  await title.click()
  await expect(page.locator('[data-handle]:not([data-handle="move"])')).toHaveCount(8)
  const edge = await page.locator('[data-handle="e"]').boundingBox()
  const x = edge.x + edge.width / 2, y = edge.y + edge.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 24, y, { steps: 4 })
  await page.mouse.up()
  await page.getByLabel('Font size', { exact: true }).fill('62')
  await expect(title).toHaveCSS('font-size', '62px')

  // Reuse a local font only for this run. No font files ship in the repo.
  const font = [process.env.PINPOINT_TEST_FONT, 'C:/Windows/Fonts/arial.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf',
  ].find(path => path && existsSync(path))
  expect(font, 'Point PINPOINT_TEST_FONT to a local TTF or WOFF2 fixture').toBeTruthy()
  await page.locator('input[aria-label="Upload font"]').setInputFiles(font)
  await expect(title).toHaveCSS('font-family', /Pinpoint-/)
  await button(page, 'Note').click()
  await button(page, 'cobalt').click()
  await button(page, '#typography').click()
  await page.getByLabel('Comment').fill('Loosen the title.')
  await expect(page.locator('#record-json')).toContainText('Loosen the title.')
  const css = await savePatch(page, 'optics-title')
  expect(css).toContain('@font-face')
  expect(css).toContain('font-size: 62px')
  const slug = 'optics-title'
  const pin = await resource('pins/' + slug)
  expect(pin).toMatchObject({
    slug, color: 'cobalt', tags: ['typography'], comment: 'Loosen the title.',
    target: { kind: 'web-dom', selector: '#hero-title', sourceHint: 'playground/main.tsx' },
    geometry: { delta: { width: 24 }, handlesUsed: ['e'] },
    propertyDiff: { typography: { fontSize: 62 } },
  })
  const file = pin.propertyDiff.typography.uploadedFont.path
  const copied = await readFile(join(workspace, '.pinpoint/patches/assets', file))
  expect(copied.equals(await readFile(font))).toBeTruthy()
  expect((await call('get_pin', { slug })).stagedPaths.font).toBe(join(home, '.pinpoint/assets', file))
  expect((await call('export_css_patch', { slug })).css).toBe(css)
  expect((await call('list_pins', { status: 'open', color: 'cobalt' })).pins).toContainEqual(pin)
  expect((await call('get_batch_by_tag', { tag: 'typography' })).pins).toContainEqual(pin)
  expect(await resource('tags/typography')).toContainEqual(pin)
  expect(await resource('colors/cobalt')).toContainEqual(pin)
  await expect(badge(page, slug)).toHaveAttribute('data-color', 'cobalt')
  const resolved = (await call('resolve_pin', { slug })).pin
  await expect(badge(page, slug)).toHaveAttribute('data-color', 'sage')
  expect(resolved.status).toBe('resolved')
  await page.close()
  await host.stop()
  expect(await resource('pins')).toContainEqual(resolved)
  host = await startPlayground({ workspace, home, watch: false })
  expect(await (await fetch(api + '/pins')).json()).toContainEqual(resolved)
})

test('right-click media, replace and crop it, then verify the exact asset copy', async ({ page }) => {
  const plate = page.locator('#plate')
  await plate.click({ button: 'right' })
  await button(page, 'Properties').click()
  const replacement = resolve('src-tauri/icons/icon.png')
  await page.locator('input[aria-label="Replace image"]').setInputFiles(replacement)
  await expect(plate).toHaveCSS('content', /47821\/assets\/.+\.png/)
  await page.getByLabel('Zoom', { exact: true }).fill('125')
  await page.getByLabel('Focal X', { exact: true }).fill('35')
  await page.getByLabel('Focal Y', { exact: true }).fill('60')
  await expect(plate).toHaveCSS('object-position', '35% 60%')
  await button(page, 'Note').click()
  await button(page, '#asset-swap').click()
  const css = await savePatch(page, 'aperture-plate')
  const { pin, stagedPaths } = await call('get_pin', { slug: 'aperture-plate' })
  expect(pin.propertyDiff.media).toMatchObject({ zoom: 1.25, objectPosition: [35, 60] })
  const file = pin.propertyDiff.media.replacedSrc.path
  expect(css).toContain('url("./assets/' + file + '")')
  expect(stagedPaths.image).toBe(join(home, '.pinpoint/assets', file))
  for (const path of [stagedPaths.image, join(workspace, '.pinpoint/patches/assets', file)]) {
    expect(await readFile(path)).toEqual(await readFile(replacement))
  }
})

test('toggle with the keyboard, move a container, change padding and follow scroll', async ({ page }) => {
  const panel = page.locator('#specimen .description')
  await page.keyboard.press('Alt+Shift+KeyP')
  await expect(button(page, 'Inspect')).toHaveAttribute('aria-pressed', 'true')
  await panel.click({ position: { x: 10, y: 10 } })
  const frame = page.locator('[data-handle="move"]')
  await frame.hover()
  const box = await frame.boundingBox()
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2 + 7, { steps: 4 })
  await page.mouse.up()
  await expect(panel).toHaveCSS('translate', '12px 7px')
  await page.getByLabel('Padding', { exact: true }).fill('44')
  await expect(panel).toHaveCSS('padding-top', '44px')
  await button(page, 'Note').click()
  const css = await savePatch(page, 'description-panel')
  expect(css).toContain('translate: 12px 7px')
  expect(css).toContain('padding: 44px')
  const marker = badge(page, 'description-panel')
  await expect(marker).toBeVisible()
  const origin = await marker.boundingBox()
  await page.evaluate(() => window.scrollBy(0, 40))
  await expect.poll(async () => Math.round(origin.y - (await marker.boundingBox()).y)).toBe(40)
})

test('pin a real mesh, edit it and follow its local point through orbit and reload', async ({ page }) => {
  const lens = page.locator('#lens')
  await page.waitForFunction(() => !!window.__PINPOINT_THREE__)
  await lens.click({ button: 'right' })
  await button(page, 'Properties').click()
  await page.getByLabel('Scale X', { exact: true }).fill('1.05')
  await page.getByLabel('Wireframe').check()
  await button(page, 'Bookmark camera').click()
  await button(page, 'Note').click()
  await page.getByLabel('Slug').fill('front-optic')
  await button(page, '#3d').click()
  await button(page, 'Save pin').click()
  const marker = badge(page, 'front-optic')
  await expect(marker).toBeVisible()
  await button(page, 'Close').click()
  const pin = await resource('pins/front-optic')
  expect(pin.target.kind).toBe('threejs-3d')
  expect(pin.target.nodePath).toContain(encodeURIComponent(pin.target.meshName))
  for (const vector of [pin.target.localPoint, pin.target.worldPoint, pin.target.normal, pin.target.cameraBookmark.position]) {
    expect(vector).toHaveLength(3)
    expect(vector.every(Number.isFinite)).toBeTruthy()
  }
  expect(pin.propertyDiff.transform3d.scale[0]).toBe(1.05)
  expect(pin.propertyDiff.transform3d.wireframe).toBe(true)
  await marker.click()
  const patch = JSON.parse(await savePatch(page, 'front-optic'))
  expect(patch).toEqual({ target: pin.target, transform3d: pin.propertyDiff.transform3d })
  expect(await call('export_css_patch', { slug: pin.slug })).toEqual(patch)
  const original = await marker.boundingBox()
  const bounds = await lens.boundingBox()
  const x = bounds.x + bounds.width * .35, y = bounds.y + bounds.height * .45
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 35, y + 18, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => Math.abs((await marker.boundingBox()).x - original.x)).toBeGreaterThan(2)
  await page.reload()
  await expect(marker).toBeVisible()
})

test('the standalone script mounts on a plain page, persists a pin and restores the page on teardown', async ({ page }) => {
  await page.goto('/scripts/fixtures/vanilla.html')
  const heading = page.locator('#sample-heading')
  const original = await heading.evaluate(node => getComputedStyle(node).fontSize)
  await page.addScriptTag({ path: resolve('dist/inject/pinpoint.js') })
  await page.getByText('Local', { exact: true }).waitFor()
  await button(page, 'Inspect').click()
  await heading.click()
  await page.getByLabel('Font size', { exact: true }).fill('56')
  await button(page, 'Note').click()
  await savePatch(page, 'vanilla-title')
  await expect(heading).toHaveCSS('font-size', '56px')
  await page.evaluate(() => window.Pinpoint.unmount())
  await expect(page.locator('[data-pinpoint-hud]')).toHaveCount(0)
  await expect(heading).toHaveCSS('font-size', original)
  await page.evaluate(() => window.Pinpoint.mount())
  await expect(badge(page, 'vanilla-title')).toBeVisible()
  await expect(badge(page, 'optics-title')).toBeHidden()
  expect((await resource('pins/vanilla-title')).target.selector).toBe('#sample-heading')
  await button(page, 'Inspect').click()
  await page.locator('#serving').click()
  const edge = page.locator('[data-handle="e"]')
  await edge.hover()
  const bounds = await edge.boundingBox()
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width/2 + 20, bounds.y + bounds.height/2, { steps: 3 })
  await page.mouse.up()
  await expect(page.locator('#serving')).toHaveCSS('display', 'inline-block')
  await button(page, 'Note').click()
  const css = await savePatch(page, 'serving-size')
  expect(css).toContain('display: inline-block')
  expect((await call('export_css_patch', { slug: 'serving-size' })).css).toBe(css)
})

test('native notes stay off the page and round-trip through the HUD, JSON patches and MCP', async ({ page, request }) => {
  const native = JSON.parse(await readFile(new URL('./fixtures/native-pins.json', import.meta.url), 'utf8'))
  for (const pin of native) {
    const saved = await request.post(api + '/pins', { data: pin })
    expect(saved.ok(), await saved.text()).toBeTruthy()
    await button(page, 'Pins').click()
    const row = button(page, '@' + pin.slug)
    await expect(row).toHaveAttribute('data-adapter', pin.target.kind)
    await expect(badge(page, pin.slug)).toHaveCount(0)
    await row.click()
    const editor = page.getByLabel('Pin editor', { exact: true })
    const comment = 'Revised ' + pin.comment
    await page.getByLabel('Comment').fill(comment)
    await button(page, 'Properties').click()
    if (pin.target.kind === 'windows-uia') {
      await expect(editor).toContainText('Draft.exe')
      await expect(editor).toContainText('144')
      await expect(button(page, 'Locate control')).toHaveCount(0)
    } else {
      await expect(editor).toContainText('BearingMesh')
      await expect(editor).toContainText('4, 0, 9')
      await editor.getByRole('spinbutton', { name: 'Scale X', exact: true }).fill('-2')
      await editor.getByRole('spinbutton', { name: 'Rotation Z', exact: true }).fill('90')
      pin.propertyDiff.transform3d = { scale: [-2, 1, 1.25], rotation: [0, 0, Math.PI / 2] }
    }
    await expect(page.locator('[data-selection-box]')).toHaveCount(0)
    const response = page.waitForResponse(r => r.url() === api + '/pins/' + pin.slug + '/writeback' && r.request().method() === 'POST')
    await button(page, 'Export JSON').click()
    const { path, css } = await (await response).json()
    expect(path).toBe('.pinpoint/patches/' + pin.slug + '.json')
    expect(await readFile(join(workspace, path), 'utf8')).toBe(css)
    expect(JSON.parse(css)).toEqual(await call('export_css_patch', { slug: pin.slug }))
    const updated = { ...pin, comment }
    expect((await call('list_pins', { kind: pin.target.kind })).pins).toContainEqual(updated)
    expect(await resource('pins/' + pin.slug)).toEqual(updated)
    await button(page, 'Close').click()
    await button(page, 'Pins').click()
    await call('resolve_pin', { slug: pin.slug })
    await expect(row).toHaveAttribute('data-color', 'sage')
    await button(page, 'Pins').click()
  }
})

test('a keyboard user can nudge a selection and find a mixed workspace pin', async ({ page, request }) => {
  await button(page, 'Inspect').click()
  await page.locator('#hero-title').click()
  const frame = page.getByLabel('Move or resize selection')
  await frame.press('ArrowRight')
  await frame.press('Shift+ArrowDown')
  await frame.press('Control+Shift+ArrowRight')
  await expect.poll(async () => JSON.parse(await page.locator('#record-json').innerText()).geometry.delta)
    .toMatchObject({ x: 1, y: 10, width: 10, height: 0 })
  await page.keyboard.press('Escape')
  const [, pin] = JSON.parse(await readFile(new URL('./fixtures/native-pins.json', import.meta.url), 'utf8'))
  for (let i = 0; i < 6; i++) {
    const saved = await request.post(api + '/pins', {
      data: { ...pin, slug: 'search-' + i, id: 'search-' + i, comment: 'Review part ' + i },
    })
    expect(saved.ok()).toBeTruthy()
  }
  await button(page, 'Pins').click()
  const search = page.getByRole('searchbox', { name: 'Search pins' })
  await search.fill('no-such-note')
  await expect(page.getByText('No matching pins')).toBeVisible()
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await search.fill('Blender #3d @search-4')
  await expect(button(page, '@search-4')).toBeVisible()
  await expect(button(page, '@search-3')).toHaveCount(0)
  await search.press('Enter')
  await expect(page.getByLabel('Comment')).toHaveValue('Review part 4')
  await expect(page.locator('[data-selection-box]')).toHaveCount(0)
})

test('a passive overlay can observe, clear, reopen and dispose a semantic selection', async ({ page }) => {
  await page.goto('/scripts/fixtures/layer.html')
  await page.getByText('Local', { exact: true }).waitFor()
  const heading = page.locator('#fixture-heading')
  const events = () => page.evaluate(() => window.observer.messages)
  await button(page, 'Inspect').click()
  await heading.hover()
  const target = { kind: 'web-dom', selector: '#fixture-heading' }
  await expect.poll(async () => (await events()).at(-1)).toMatchObject({ type: 'hover', target })
  await heading.click()
  await expect.poll(async () => (await events()).slice(-2)).toMatchObject([
    { type: 'lock', target }, { type: 'geometry', geometry: { delta: { x: 0 } } },
  ])
  await page.getByLabel('Move or resize selection').press('Shift+ArrowLeft')
  await expect.poll(async () => (await events()).at(-1)).toMatchObject({ type: 'geometry', geometry: { delta: { x: -10 } } })
  await button(page, 'Note').click()
  await page.getByLabel('Slug').fill('overlay-example')
  await button(page, 'Save pin').click()
  await expect(badge(page, 'overlay-example')).toBeVisible()
  await button(page, 'Close').click()
  expect((await events()).at(-1).type).toBe('clear')
  await badge(page, 'overlay-example').click()
  await expect.poll(async () => (await events()).slice(-2)).toMatchObject([
    { type: 'lock', target }, { type: 'geometry', geometry: { delta: { x: -10 } } },
  ])
  await page.evaluate(() => window.observer.stop())
  expect(await page.evaluate(() => window.observer.isDisposed())).toBe(true)
  const before = await events()
  await heading.click()
  expect(await events()).toEqual(before)
})
