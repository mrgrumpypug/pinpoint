import {
  Matrix3, Raycaster, Vector2, Vector3, type Mesh, type Object3D,
  type OrthographicCamera, type PerspectiveCamera,
} from 'three'
import type { CameraBookmark, Rect, ThreeTarget, Vec3 } from '@pinpoint/shared'

export interface ThreeContext {
  scene: Object3D
  camera: PerspectiveCamera | OrthographicCamera
  canvas: HTMLCanvasElement
  controls?: { target: Vector3, update(): unknown }
  invalidate?(): void
}

declare global {
  interface Window { __PINPOINT_THREE__?: ThreeContext }
}

export interface ThreeHit {
  target: ThreeTarget
  element: HTMLCanvasElement
  mesh: Mesh
  context: ThreeContext
}

export function cameraBookmark({ camera, controls }: ThreeContext): CameraBookmark {
  const aim = controls?.target ?? camera.getWorldDirection(new Vector3()).add(camera.position)
  return { position: camera.position.toArray(), target: aim.toArray(), zoom: camera.zoom }
}

export function restoreCamera(context: ThreeContext, bookmark: CameraBookmark) {
  const { camera, controls } = context
  camera.position.fromArray(bookmark.position)
  camera.zoom = bookmark.zoom
  camera.updateProjectionMatrix()
  camera.lookAt(...bookmark.target)
  controls?.target.fromArray(bookmark.target)
  controls?.update()
  camera.updateMatrixWorld()
  context.invalidate?.()
}

function nodeName(node: Object3D) {
  return node.name || node.type
}

// Names survive reloads. Only append an ordinal where siblings share a name.
export function nodePath(node: Object3D): string {
  const path = []
  for (let n: Object3D | null = node; n; n = n.parent) {
    const name = nodeName(n)
    const siblings = n.parent?.children.filter(sibling => nodeName(sibling) === name) ?? []
    path.unshift(encodeURIComponent(name) + (siblings.length > 1 ? '[' + siblings.indexOf(n) + ']' : ''))
  }
  return '/' + path.join('/')
}

function pickable(child: Object3D) {
  for (let node: Object3D | null = child; node; node = node.parent) {
    if (!node.visible || node.userData.pinpointIgnore) return false
  }
  return true
}

export function resolveMesh(context: ThreeContext, target: ThreeTarget): ThreeHit | null {
  let result: ThreeHit | null = null
  context.scene.traverseVisible(node => {
    const mesh = node as Mesh
    if (mesh.isMesh && pickable(mesh) && nodeName(mesh) === target.meshName && nodePath(mesh) === target.nodePath) {
      result = { mesh, context, element: context.canvas, target }
    }
  })
  return result
}

export function raycast(context: ThreeContext, x: number, y: number): ThreeHit | null {
  const { scene, camera, canvas } = context
  const { left, top, width, height } = canvas.getBoundingClientRect()
  if (!width || !height || x < left || x > left + width || y < top || y > top + height) return null
  scene.updateMatrixWorld()
  camera.updateWorldMatrix(true, false)
  const ray = new Raycaster()
  ray.layers.mask = camera.layers.mask
  ray.setFromCamera(new Vector2(2 * (x - left) / width - 1, 1 - 2 * (y - top) / height), camera)
  for (const hit of ray.intersectObject(scene, true)) {
    const mesh = hit.object as Mesh
    if (!mesh.isMesh || !hit.face || !pickable(mesh)) continue
    const material = Array.isArray(mesh.material) ? mesh.material[hit.face.materialIndex] : mesh.material
    if (!material?.visible) continue
    const normal = hit.face.normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(mesh.matrixWorld))
    const localPoint = mesh.worldToLocal(hit.point.clone())
    return {
      mesh, context, element: canvas,
      target: {
        kind: 'threejs-3d', meshName: nodeName(mesh), nodePath: nodePath(mesh),
        worldPoint: hit.point.toArray(), localPoint: localPoint.toArray(), normal: normal.toArray(),
        cameraBookmark: cameraBookmark(context),
      },
    }
  }
  return null
}

function project(hit: ThreeHit, point: Vec3) {
  const { mesh, context: { camera } } = hit
  camera.updateWorldMatrix(true, false)
  return mesh.localToWorld(new Vector3(...point)).project(camera)
}

export function meshAnchor(hit: ThreeHit) {
  if (!pickable(hit.mesh)) return null
  const point = project(hit, hit.target.localPoint)
  if (![point.x, point.y, point.z].every(value => Math.abs(value) <= 1)) return null
  const { left, top, width, height } = hit.element.getBoundingClientRect()
  return { x: left + (point.x + 1) * width / 2, y: top + (1 - point.y) * height / 2 }
}

export function meshRect(hit: ThreeHit): Rect {
  const { geometry } = hit.mesh
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const { left, top, width, height } = hit.element.getBoundingClientRect()
  let x0 = 1, y0 = 1, x1 = -1, y1 = -1
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    const point = project(hit, [x, y, z])
    x0 = Math.min(x0, point.x)
    y0 = Math.min(y0, -point.y)
    x1 = Math.max(x1, point.x)
    y1 = Math.max(y1, -point.y)
  }
  return {
    x: left + (Math.max(-1, x0) + 1) * width / 2,
    y: top + (Math.max(-1, y0) + 1) * height / 2,
    width: Math.max(0, Math.min(1, x1) - Math.max(-1, x0)) * width / 2,
    height: Math.max(0, Math.min(1, y1) - Math.max(-1, y0)) * height / 2,
  }
}
