import assert from 'node:assert/strict'
import test from 'node:test'
import { PinRecord, type Geometry } from '@pinpoint/shared'
import { raycast } from '@pinpoint/bridge'
import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three'
import { boxDelta, dragBox, editorPosition, HANDLES, slugError, uniqueSlug } from './model'
import { PreviewHistory, previewFor } from './preview'

const box = { x: 10, y: 20, width: 30, height: 40 }
const geometry: Geometry = {
  before: box, after: box, delta: boxDelta(box, box), handlesUsed: [],
  viewport: { width: 1280, height: 800, scrollX: 0, scrollY: 0 },
}

test('all eight handles keep their opposite edge anchored', () => {
  assert.equal(HANDLES.length, 8)
  for (const handle of HANDLES) {
    const { after, delta } = dragBox(geometry, handle, 1, 2)
    assert.equal(after.x, handle.includes('w') ? 11 : 10)
    assert.equal(after.y, handle.includes('n') ? 22 : 20)
    assert.equal(after.x + after.width, handle.includes('e') ? 41 : 40)
    assert.equal(after.y + after.height, handle.includes('s') ? 62 : 60)
    assert.deepEqual(delta, boxDelta(box, after))
  }
})

test('editor placement leaves room for handles and stays inside a resized viewport', () => {
  const view = { width: 1280, height: 720 }
  const panel = { width: 308, height: 470 }
  const selection = { x: 90, y: 180, width: 300, height: 90 }
  assert.deepEqual(editorPosition(selection, panel, view), { left: 408, top: 166 })
  assert.equal(editorPosition({ ...selection, x: 880 }, panel, view).left, 554)
  assert.deepEqual(editorPosition(null, panel, view), { left: 964, top: 62 })
  const compact = { width: 375, height: 620 }
  assert.deepEqual(editorPosition(null, panel, compact, { left: 940, top: 200 }), { left: 59, top: 140 })
  const collapsed = editorPosition(selection, { ...panel, height: 50 }, compact)
  assert.ok(collapsed.top > selection.y + selection.height)
})

test('resize, move and repeated drags preserve initial geometry and signed deltas', () => {
  const resized = dragBox(geometry, 'nw', 100, 100)
  assert.deepEqual(resized.after, { x: 39, y: 59, width: 1, height: 1 })
  const moved = dragBox(dragBox(resized, 'move', -12, 4), 'move', 3, 10)
  assert.deepEqual(moved.delta, { x: 20, y: 53, width: -29, height: -39 })
  assert.deepEqual(moved.handlesUsed, ['nw', 'move'])
  assert.deepEqual(geometry.handlesUsed, [])
  assert.deepEqual(geometry.before, { x: 10, y: 20, width: 30, height: 40 })
})

test('mention generation and validation distinguish new pins from edits', () => {
  const pin = PinRecord.parse({
    id: 'one', slug: 'hero-title', color: 'slate', status: 'open', tags: [], comment: '',
    target: { kind: 'web-dom', selector: '#hero-title', tagName: 'H1' }, geometry, propertyDiff: {},
  })
  assert.equal(uniqueSlug('  Hi! There ', []), 'hi-there')
  assert.equal(uniqueSlug('Hero  Title', [pin]), 'hero-title-2')
  assert.equal(uniqueSlug('!!!', []), 'pin')
  assert.equal(slugError(pin, [pin]), undefined)
  assert.ok(slugError({ ...pin, id: 'two' }, [pin]))
  assert.ok(slugError({ ...pin, slug: 'bad slug' }, []))
})

test('mesh previews isolate shared materials and restore the last saved appearance', () => {
  const scene = new Scene()
  const material = new MeshBasicMaterial({ color: '#123456' })
  const mesh = new Mesh(new BoxGeometry(), material)
  scene.add(mesh)
  const camera = new PerspectiveCamera(60, 1)
  camera.position.z = 3
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) } as HTMLCanvasElement
  const hit = raycast({ scene, camera, canvas }, 50, 50)!
  const pin = PinRecord.parse({
    id: 'one', slug: 'box', color: 'slate', status: 'open', tags: [], comment: '',
    target: hit.target, geometry, propertyDiff: { transform3d: { color: '#ff0000', wireframe: true } },
  })
  const history = new PreviewHistory()
  const first = previewFor(hit)
  first.apply(pin)
  first.commit(history)
  const saved = mesh.material
  assert.notEqual(saved, material)
  assert.equal(saved.color.getHexString(), 'ff0000')
  assert.equal(material.color.getHexString(), '123456')
  const next = previewFor(hit)
  next.apply({ ...pin, propertyDiff: { transform3d: { color: '#abcdef', wireframe: false } } })
  assert.equal(mesh.material, saved)
  assert.equal(mesh.material.color.getHexString(), 'abcdef')
  next.restore()
  assert.equal(mesh.material.wireframe, true)
  assert.equal(mesh.material.color.getHexString(), 'ff0000')
  let disposed = false
  saved.addEventListener('dispose', () => { disposed = true })
  history.clear()
  assert.equal(mesh.material, material)
  assert.equal(disposed, true)
})
