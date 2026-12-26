import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Asset, PinRecord, Pins, Target, UiaCapture, UiaLocation } from './index'

const rect = { x: 0, y: 0, width: 40, height: 16 }
const pin = {
  id: 'demo-1', slug: 'demo-title', tags: ['layout'], status: 'open', color: 'cobalt',
  comment: '', target: { kind: 'web-dom', selector: 'h1', tagName: 'H1' },
  geometry: { before: rect, after: rect, delta: { ...rect, width: 0, height: 0 },
    viewport: { width: 900, height: 600, scrollX: 0, scrollY: 0 }, handlesUsed: [] },
  propertyDiff: { typography: { fontWeight: 600, color: '#202022' } },
}
test('wire records enforce slugs, colors and staged basenames', () => {
  assert.deepEqual(PinRecord.parse(pin), pin)
  for (const fields of [{slug:'../x'}, {tags:['#bug']}, {color:'blue'}, {screenshot:'abc'}]) {
    assert.equal(PinRecord.safeParse({ ...pin, ...fields }).success, false)
  }
  assert.equal(Asset.safeParse({ name: 'photo.png', path: '../photo.png' }).success, false)
})
test('only staged files of the right kind and properties matching the adapter are accepted', () => {
  const uploadedFont = { name: 'My font.woff2', path: '4'.repeat(64) + '.woff2' }
  const parsed = (propertyDiff: unknown) => PinRecord.safeParse({ ...pin, propertyDiff }).success
  assert.ok(parsed({ typography: { uploadedFont } }))
  assert.equal(parsed({ media: { replacedSrc: uploadedFont } }), false)
  assert.equal(parsed({ transform3d: { wireframe: true } }), false)
})
test('3D anchors need complete local and world coordinates', () => {
  const mesh = { kind: 'threejs-3d', meshName: 'Wheel', nodePath: '/Wheel',
    worldPoint: [1,2,3], localPoint: [0,0,1], normal: [0,1,0],
    cameraBookmark: { position: [1,0,2], target: [0,0,0], zoom: 1 } }
  assert.deepEqual(Target.parse(mesh), mesh)
  assert.equal(Target.safeParse({ ...mesh, localPoint: [1,2] }).success, false)
})

const fixtures = JSON.parse(readFileSync(new URL('../../../scripts/fixtures/native-pins.json', import.meta.url), 'utf8'))
test('native snapshots round-trip alongside existing v0.1 pins without migrating them', () => {
  const mixed = [pin, ...fixtures]
  assert.deepEqual(Pins.parse(mixed), mixed)
  for (const { target } of fixtures) {
    assert.equal(Target.safeParse({ ...target, version: 2 }).success, false)
  }
})

test('UIA anchors require positive DPI and explicit ancestry, and exclude editable values', () => {
  const [native] = fixtures
  const { target, geometry } = native
  assert.ok(UiaCapture.safeParse({ target, geometry }).success)
  assert.ok(UiaLocation.safeParse({ state: 'detached', reason: 'Window closed' }).success)
  assert.ok(UiaLocation.safeParse({ state: 'attached', bounds: target.physicalBounds, dpi: 144 }).success)
  for (const patch of [{ dpi: 0 }, { path: [] }, { value: 'private' }, { windowHandle: '0x0' }, { windowHandle: '0x00000000000000001' },
    { executable: 'C:/Apps/Draft.exe' }, { path: [{ ...target.path[0], index: -1 }] }]) {
    assert.equal(Target.safeParse({ ...target, ...patch }).success, false)
  }
  assert.equal(PinRecord.safeParse({ ...native, propertyDiff: { layout: { padding: 2 } } }).success, false)
})

test('Blender targets validate scene identity, projection, face and orientation', () => {
  const { target, ...rest } = fixtures[1]
  for (const patch of [{ sceneId: '' }, { objectId: '' }, { faceIndex: -1 }, { normal: [0,0,0] },
    { viewBookmark: { ...target.viewBookmark, rotation: [0,0,0,0] } }]) {
    assert.equal(Target.safeParse({ ...target, ...patch }).success, false)
  }
  assert.equal(PinRecord.safeParse({ ...rest, target, propertyDiff: { media: { opacity: 1 } } }).success, false)
  const { objectTransform, ...readOnly } = target
  assert.ok(objectTransform)
  assert.ok(PinRecord.safeParse({ ...rest, target: readOnly, propertyDiff: {} }).success)
  assert.equal(PinRecord.safeParse({ ...rest, target: readOnly }).success, false)
  for (const transform3d of [{ color: '#f0f0f0' }, { wireframe: false }]) {
    assert.equal(PinRecord.safeParse({ ...rest, target, propertyDiff: { transform3d } }).success, false)
  }
})
