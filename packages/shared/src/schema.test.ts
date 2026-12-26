import assert from 'node:assert/strict'
import test from 'node:test'
import { Asset, PinRecord, Target } from './index'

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
