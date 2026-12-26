import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { emit } from '@tauri-apps/api/event'
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { isPageTarget, resolveHit } from '@pinpoint/bridge'
import { BlenderTarget, PinRecord, Pins, WindowsUiaTarget, type UiaCapture } from '@pinpoint/shared'
import { adapterNames, filterPins, targetLabel, uiaDraft, updateAxis } from './model'
import { NativeProperties } from './NativeProperties'
import { PinList, StickyNoteLayer } from './StickyNoteLayer'
import { hasWindowsAdapter, locateControl, subscribeToUia } from './uia'

const fixtures = new URL('../scripts/fixtures/native-pins.json', import.meta.url)
const pins = Pins.parse(JSON.parse(readFileSync(fixtures, 'utf8')))
const target = WindowsUiaTarget.parse(pins[0].target)
const blender = BlenderTarget.parse(pins[1].target)
const geometry = pins[0].geometry

test('UIA drafts preserve both coordinate spaces and generate unique slugs without display names', () => {
  const first = uiaDraft(target, geometry, pins)
  assert.deepEqual(PinRecord.parse(first), first)
  assert.equal(first.slug, 'draft-print')
  assert.deepEqual(first.tags, ['uia'])
  assert.equal(first.geometry.before.x, -400)
  assert.deepEqual(first.target, target)
  assert.equal(uiaDraft(target, geometry, [first]).slug, 'draft-print-2')
  const unnamed = { ...target, path: [{ ...target.path[1], automationId: '', name: 'Private label' }] }
  assert.equal(uiaDraft(unnamed, geometry, []).slug, 'draft-button')
  assert.equal(targetLabel(unnamed), 'Private label')
  assert.equal(targetLabel(blender), blender.objectName)
})

test('native targets never attach to web elements or produce web badges', () => {
  for (const { target } of pins) {
    assert.equal(isPageTarget(target), false)
    assert.equal(resolveHit(target), null)
  }
  const page = { ...pins[0], id: 'web', slug: 'web', target: { kind: 'web-dom' as const, selector: 'b', tagName: 'B' } }
  const props = { pins: [...pins, page], open() {} }
  const markers = renderToStaticMarkup(createElement(StickyNoteLayer, props))
  assert.match(markers, /data-pin-slug="web"/)
  assert.doesNotMatch(markers, /print-button|bearing-rim/)
  const list = renderToStaticMarkup(createElement(PinList, props))
  for (const pin of props.pins) {
    assert.ok(list.includes('@' + pin.slug))
    assert.ok(list.includes(adapterNames[pin.target.kind]))
  }
})

test('workspace search filters across adapters and scopes @mentions and #tags to their fields', () => {
  const web = { ...pins[0], id: 'web', slug: 'nav', comment: 'Check @bearing-rim #blender',
    tags: ['layout'], target: { kind: 'web-dom' as const, selector: '#top', tagName: 'NAV' } }
  const all = [...pins, web]
  assert.equal(filterPins(all, '  '), all)
  assert.deepEqual(filterPins(all, '@bearing #BLEND'), [pins[1]])
  assert.deepEqual(filterPins(all, 'Windows   UIA Draft.exe margin'), [pins[0]])
  assert.deepEqual(filterPins(all, 'Blender BearingMesh'), [pins[1]])
  assert.deepEqual(filterPins(all, 'DOM @nav #layout'), [web])
  assert.deepEqual(filterPins(all, '#layout draft'), [])
  const render = (count: number) => renderToStaticMarkup(createElement(PinList, {
    pins: Array.from({ length: count }, (_, i) => ({ ...web, id: String(i), slug: 'item-' + i })), open() {},
  }))
  assert.doesNotMatch(render(5), /Search pins/)
  assert.match(render(6), /aria-label="Search pins"/)
})

test('ordinary web pages render native metadata without registering desktop shortcuts or commands', async () => {
  assert.equal(hasWindowsAdapter(), false)
  assert.equal(subscribeToUia(() => assert.fail()), undefined)
  await assert.rejects(locateControl(pins[0].slug), /desktop on Windows/)
  const windows = renderToStaticMarkup(createElement(NativeProperties, { target, propose() {} }))
  assert.match(windows, /Draft.exe/)
  assert.match(windows, /-600, 72 · 180 × 48/)
  assert.doesNotMatch(windows, /<button/)
  const scene = renderToStaticMarkup(createElement(NativeProperties, {
    target: blender, transform: pins[1].propertyDiff.transform3d, propose() {},
  }))
  assert.ok(scene.includes(blender.objectPath))
  assert.ok(scene.includes(blender.objectId))
  assert.match(scene, /World XYZ/)
  assert.match(scene, /Local XYZ/)
  assert.match(scene, /View bookmark/)
  assert.match(scene, /Proposed transform/)
  assert.match(scene, /aria-label="Scale Z"[^>]+value="1\.25"/)
  assert.match(scene, /aria-label="Rotation X"/)
  assert.match(scene, /Refresh/)
  assert.match(scene, /Apply transform/)
  assert.doesNotMatch(scene, /Material color|Wireframe/)
  const snapshot = renderToStaticMarkup(createElement(NativeProperties, {
    target: { ...blender, objectTransform: undefined }, propose() {},
  }))
  assert.match(snapshot, /Read-only snapshot/)
  assert.doesNotMatch(snapshot, /type="number"|Apply transform/)
})

test('a Blender proposal preserves signed scale and exact untouched components in radians', () => {
  const scale = [-1.000012, 0.000039, 3] as [number, number, number]
  assert.deepEqual(updateAxis('scale', scale, 2, -2), [-1.000012, 0.000039, -2])
  assert.deepEqual(updateAxis('scale', scale, 0, 0), [0, 0.000039, 3])
  const rotation = [Math.PI / 7, Math.PI / 3, 0] as [number, number, number]
  assert.deepEqual(updateAxis('rotation', rotation, 2, -90), [Math.PI / 7, Math.PI / 3, -Math.PI / 2])
  assert.equal(rotation[2], 0)
})

test('Tauri events validate captures, unsubscribe and locate by saved slug only', async t => {
  const desktop = { isTauri: true, navigator: { userAgent: 'Windows NT' }, window: { crypto } }
  for (const [key, value] of Object.entries(desktop)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const expected = { state: 'attached', bounds: target.physicalBounds, dpi: 144 }
  mockIPC((command, data) => {
    assert.equal(command, 'locate_uia')
    assert.deepEqual(data, { slug: pins[0].slug })
    return expected
  }, { shouldMockEvents: true })
  try {
    const captures: UiaCapture[] = []
    const stop = subscribeToUia(event => captures.push(event))
    assert.ok(stop)
    await emit('pinpoint-uia', { target, geometry })
    await emit('pinpoint-uia', { error: 'Control unavailable' })
    await emit('pinpoint-uia', { target: blender, geometry })
    assert.deepEqual(captures[0], { target, geometry })
    assert.deepEqual(captures[1], { error: 'Control unavailable' })
    assert.ok('error' in captures[2])
    assert.deepEqual(await locateControl(pins[0].slug), expected)
    stop()
    await emit('pinpoint-uia', { target, geometry })
    assert.equal(captures.length, 3)
  } finally { clearMocks() }
})
