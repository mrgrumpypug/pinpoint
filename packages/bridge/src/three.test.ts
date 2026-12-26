import assert from 'node:assert/strict'
import test from 'node:test'
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3 } from 'three'
import { cameraBookmark, meshAnchor, meshRect, nodePath, raycast, resolveMesh, restoreCamera } from './three'

function sceneFixture() {
  const scene = new Scene()
  scene.name = 'Optics'
  const lens = new Group()
  lens.name = 'Helix/50'
  scene.add(lens)
  const mesh = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial())
  mesh.name = 'Front element'
  lens.add(mesh)
  lens.position.z = 1
  mesh.scale.z = 0.5
  const camera = new PerspectiveCamera(60, 2, 0.1, 100)
  camera.position.z = 6
  const canvas = {
    getBoundingClientRect: () => ({ left: 20, top: 80, width: 400, height: 200 }),
  } as HTMLCanvasElement
  const controls = { target: new Vector3(), update() {} }
  return { context: { scene, camera, canvas, controls }, mesh, lens }
}

test('canvas-relative raycasting keeps mesh and world points distinct', () => {
  const { context, mesh } = sceneFixture()
  const hit = raycast(context, 220, 180)
  assert.ok(hit)
  assert.deepEqual(hit.target, {
    kind: 'threejs-3d', meshName: 'Front element', nodePath: '/Optics/Helix%2F50/Front%20element',
    worldPoint: [0, 0, 1.5], localPoint: [0, 0, 1], normal: [0, 0, 1],
    cameraBookmark: { position: [0, 0, 6], target: [0, 0, 0], zoom: 1 },
  })
  assert.equal(resolveMesh(context, hit.target)?.mesh, mesh)
  assert.deepEqual(meshAnchor(hit), { x: 220, y: 180 })
  const rect = meshRect(hit)
  assert.ok(Math.abs(rect.x + rect.width / 2 - 220) < 1e-8)
  assert.ok(Math.abs(rect.y + rect.height / 2 - 180) < 1e-8)
})

test('camera bookmarks restore projection and pins follow their local point', () => {
  const { context, mesh } = sceneFixture()
  const hit = raycast(context, 220, 180)!
  const bookmark = cameraBookmark(context)
  context.camera.position.set(6, 0, 0)
  context.camera.lookAt(0, 0, 0)
  assert.notEqual(meshAnchor(hit)?.x, 220)
  restoreCamera(context, bookmark)
  assert.deepEqual(meshAnchor(hit), { x: 220, y: 180 })
  mesh.position.x = 1.5
  assert.ok(meshAnchor(hit)!.x > 220)
  mesh.position.z = 9
  assert.equal(meshAnchor(hit), null)
})

test('a hidden or explicitly ignored parent excludes the whole subtree', () => {
  const { context, lens } = sceneFixture()
  assert.equal(raycast(context, 0, 0), null)
  lens.visible = false
  assert.equal(raycast(context, 220, 180), null)
  lens.visible = true
  lens.userData.pinpointIgnore = true
  assert.equal(raycast(context, 220, 180), null)
})

test('duplicate mesh names remain unambiguous in the hierarchy', () => {
  const { context, lens, mesh } = sceneFixture()
  const sibling = mesh.clone()
  sibling.position.x = 3
  lens.add(sibling)
  const hit = raycast(context, 220, 180)!
  assert.notEqual(nodePath(mesh), nodePath(sibling))
  assert.equal(resolveMesh(context, hit.target)?.mesh, mesh)
  lens.remove(mesh)
  assert.equal(resolveMesh(context, hit.target), null)
})
