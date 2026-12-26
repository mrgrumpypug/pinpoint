import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { PinRecord } from '@pinpoint/shared'
import { httpServer } from '../src/http'
import { exportPatch } from '../src/patch'
import { Store } from '../src/store'

const fontFile = 'a'.repeat(64) + '.otf'
const headline: PinRecord = {
  id: '1', slug: 'headline', status: 'open', color: 'cobalt', tags: ['layout', 'typography'], comment: 'Widen',
  target: { kind: 'web-dom', selector: '#hero', tagName: 'H1', sourceHint: 'example.tsx:2' },
  geometry: {
    before: { x: 20, y: 30, width: 100, height: 50 }, after: { x: 18, y: 40, width: 120, height: 50 },
    delta: { x: -2, y: 10, width: 20, height: 0 }, handlesUsed: ['e', 'move'],
    viewport: { width: 900, height: 500, scrollX: 0, scrollY: 0 },
  },
  propertyDiff: {
    typography: { fontFamily: 'Book', uploadedFont: { name: 'Book.otf', path: fontFile }, fontSize: 24 },
    layout: { margin: 0 },
  },
}
const mesh: PinRecord = {
  ...headline, id: '2', slug: 'lever', tags: ['layout', '3d'], color: 'ochre',
  target: {
    kind: 'threejs-3d', meshName: 'Lever', nodePath: '/Motor/Lever', worldPoint: [1,2,3], localPoint: [0,0,1],
    normal: [0,1,0], cameraBookmark: { position: [1,2,1], target: [0,0,0], zoom: 2 },
  },
  propertyDiff: { transform3d: { scale: [2,2,2], wireframe: false } },
}

async function listen(server: Server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  return address.port
}

const newClient = () => new Client({ name: 'pinpoint-test', version: '0.2.0' })

test('stdio discovers all families, reads DOM and 3D, calls all tools, isolates workspaces and recovers offline', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'pinpoint-mcp-'))
  const file = join(workspace, '.pinpoint', 'pins.json')
  t.after(() => rm(workspace, { recursive: true, force: true }))
  await mkdir(join(workspace, '.pinpoint'))
  let active = await realpath(workspace)
  let current = headline
  let reads = 0
  let writes = 0
  const daemon = createServer((req, res) => {
    res.setHeader('content-type', 'application/json')
    if (req.url === '/health') {
      res.end(JSON.stringify({ ok: true, workspace: active }))
    } else if (req.url === '/pins' && req.method === 'GET') {
      reads++
      res.end(JSON.stringify([current, mesh]))
    } else if (req.url === '/pins/headline/resolve' && req.method === 'POST') {
      writes++
      current = { ...current, status: 'resolved', color: 'sage' }
      res.end(JSON.stringify(current))
    } else res.writeHead(404).end()
  })
  const port = await listen(daemon)
  const client = newClient()
  t.after(async () => {
    await client.close()
    if (daemon.listening) daemon.close()
  })
  // Run the real entry point from outside the checkout with no prior build required.
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ['--import', import.meta.resolve('tsx'), fileURLToPath(new URL('../src/index.ts', import.meta.url))],
    cwd: tmpdir(), env: { PINPOINT_WORKSPACE: workspace, PINPOINT_DAEMON_PORT: String(port) },
  }))
  const read = async (path: string) => {
    const uri = 'pinpoint://' + path
    const { contents } = await client.readResource({ uri })
    assert.equal(contents[0].uri, uri)
    assert.equal(contents[0].mimeType, 'application/json')
    assert.ok('text' in contents[0])
    return JSON.parse(contents[0].text)
  }
  const call = (name: string, args: Record<string, unknown>) =>
    client.callTool({ name: 'pinpoint_' + name, arguments: args })
  const tool = async (name: string, args: Record<string, unknown>) => {
    const result = await call(name, args)
    assert.ok(!result.isError, JSON.stringify(result.content))
    assert.ok(Array.isArray(result.content))
    assert.deepEqual(result.structuredContent, JSON.parse(result.content[0].text))
    return result.structuredContent as Record<string, unknown>
  }

  const resources = (await client.listResources()).resources.map(item => item.uri)
  for (const uri of ['pins', 'pins/headline', 'pins/lever', 'tags/typography', 'tags/3d', 'colors/sage', 'colors/cobalt']) {
    assert.ok(resources.includes('pinpoint://' + uri))
  }
  assert.equal(reads, 1)
  assert.deepEqual((await client.listResourceTemplates()).resourceTemplates.map(x => x.uriTemplate), [
    'pinpoint://pins/{slug}', 'pinpoint://tags/{tag}', 'pinpoint://colors/{color}',
  ])
  const completion = await client.complete({
    ref: { type: 'ref/resource', uri: 'pinpoint://pins/{slug}' }, argument: { name: 'slug', value: 'hea' },
  })
  assert.deepEqual(completion.completion.values, ['headline'])
  assert.deepEqual(await read('pins'), [headline, mesh])
  assert.deepEqual(await read('pins/lever'), mesh)
  assert.deepEqual(await read('tags/layout'), [headline, mesh])
  assert.deepEqual(await read('colors/cobalt'), [headline])
  await assert.rejects(read('pins/missing'))
  await assert.rejects(read('colors/purple'))

  const slug = { slug: 'headline' }
  assert.equal((await client.listTools()).tools.length, 5)
  assert.deepEqual(await tool('list_pins', { status: 'open', color: 'ochre', tag: 'layout' }), { pins: [mesh] })
  assert.deepEqual(await tool('list_pins', { status: 'resolved', tag: '3d' }), { pins: [] })
  assert.deepEqual(await tool('get_batch_by_tag', { tag: 'typography' }), { pins: [headline] })
  const detail = await tool('get_pin', slug)
  assert.deepEqual(detail.pin, headline)
  assert.deepEqual(detail.stagedPaths, { font: join(homedir(), '.pinpoint', 'assets', fontFile) })
  assert.match(String(detail.summary), /Δw 20.*typography.fontSize/)
  assert.equal((await call('get_pin', { slug: '@bad' })).isError, true)
  assert.deepEqual(await tool('export_css_patch', { slug: 'lever' }), { target: mesh.target, transform3d: mesh.propertyDiff.transform3d })
  const patch = await tool('export_css_patch', slug)
  assert.equal(patch.css, `@font-face {
  font-family: "Book";
  src: url("./assets/${fontFile}");
}
#hero {
  box-sizing: border-box;
  width: 120px;
  translate: -2px 10px;
  font-family: "Book";
  font-size: 24px;
  margin: 0px;
}
`)
  assert.match(String(patch.tailwind), /^@layer utilities/)
  assert.deepEqual(await tool('resolve_pin', slug), { pin: { ...headline, status: 'resolved', color: 'sage' } })
  assert.deepEqual(await read('colors/sage'), [current])
  assert.equal((await call('resolve_pin', { slug: '../other' })).isError, true)
  active = tmpdir()
  assert.deepEqual(await read('pins'), [])
  assert.equal((await call('resolve_pin', slug)).isError, true)
  assert.equal(writes, 1)

  daemon.close()
  await once(daemon, 'close')
  await writeFile(file, JSON.stringify([headline]))
  assert.deepEqual(await read('pins'), [headline])
  assert.deepEqual(await tool('export_css_patch', slug), patch)
  assert.equal((await call('resolve_pin', slug)).isError, true)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), [headline])
  const [win, blender] = JSON.parse(await readFile(new URL('../../../scripts/fixtures/native-pins.json', import.meta.url), 'utf8'))
  await writeFile(file, JSON.stringify([headline, mesh, win, blender]))
  assert.deepEqual(await read('pins/' + win.slug), win)
  assert.deepEqual(await read('tags/blender'), [blender])
  assert.deepEqual(await tool('list_pins', { kind: 'windows-uia' }), { pins: [win] })
  assert.deepEqual(await tool('list_pins', { kind: 'blender-3d', tag: '3d' }), { pins: [blender] })
  assert.equal((await call('list_pins', { kind: 'unknown' })).isError, true)
  assert.match(String((await tool('get_pin', { slug: win.slug })).summary), /Draft.exe.*144 DPI/)
  assert.match(String((await tool('get_pin', { slug: blender.slug })).summary), /Bearing.*Face 7/)
  assert.deepEqual(await tool('export_css_patch', { slug: win.slug }), { target: win.target, geometry: win.geometry })
  assert.deepEqual(await tool('export_css_patch', { slug: blender.slug }), {
    target: blender.target, transform3d: blender.propertyDiff.transform3d,
  })
  await writeFile(file, JSON.stringify([headline, headline]))
  await assert.rejects(read('pins'), /valid Pinpoint records/)
  await writeFile(file, '{"invalid":true}')
  await assert.rejects(read('pins'), /valid Pinpoint records/)
})

test('asset URLs use staged basenames and CSS interpolation is guarded', () => {
  const result = exportPatch({ ...headline, propertyDiff: { media: {
    src: 'file:///untrusted', replacedSrc: { name: 'image.jpg', path: 'swapped.jpg' },
    zoom: 1.5, objectPosition: [0, 60], opacity: 0,
  } } })
  assert.match(String(result.css), /content: url\("\.\/assets\/swapped.jpg"\)/)
  assert.match(String(result.css), /object-position: 0% 60%;\n  opacity: 0;/)
  assert.doesNotMatch(String(result.css), /untrusted/)
  assert.deepEqual(result.stagedPaths, { image: join(homedir(), '.pinpoint', 'assets', 'swapped.jpg') })
  assert.throws(() => exportPatch({ ...headline, target: { kind: 'web-dom', selector: '#bad}body{', tagName: 'H1' } }))
})

test('optional Streamable HTTP serves MCP only on the local endpoint', async t => {
  const server = httpServer(new Store())
  const url = new URL(`http://127.0.0.1:${await listen(server)}/mcp`)
  const client = newClient()
  t.after(async () => { await client.close(); server.close() })
  const crossOrigin = await fetch(url, { method: 'POST', headers: { Origin: 'https://other.invalid' } })
  assert.equal(crossOrigin.status, 403)
  await client.connect(new StreamableHTTPClientTransport(url))
  assert.equal((await client.listTools()).tools.length, 5)
})
