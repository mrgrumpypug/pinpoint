import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type {} from '@pinpoint/bridge'

const TAU = Math.PI * 2

// Engraving maps are produced locally, at print resolution. No network textures.
function engraving(front: boolean) {
  const page = document.createElement('canvas')
  page.width = 2048
  page.height = front ? 2048 : 160
  const pen = page.getContext('2d')!
  pen.fillStyle = '#17191b'
  pen.fillRect(0, 0, page.width, page.height)
  pen.textAlign = 'center'
  pen.fillStyle = '#f1ede5'
  if (front) {
    pen.translate(1024, 1024)
    function arc(text: string, angle: number, ink: string) {
      pen.save()
      pen.rotate(angle - (text.length - 1) * 0.037)
      pen.fillStyle = ink
      pen.font = 'bold 68px Arial'
      for (const letter of text) {
        pen.fillText(letter, 0, -847)
        pen.rotate(.074)
      }
      pen.restore()
    }
    arc('H E L I X    1 : 1 . 8    /    5 0', .12, '#f4f1eb')
    arc('P R I M E     N º   0 0 1 7', Math.PI, '#e8e5de')
    arc('Ø 6 7', -1.63, '#ed5931')
    arc('●', 1.65, '#ed5931')
  } else {
    pen.font = 'bold 38px Arial'
    const values = ['∞','10','5','3','2','1.5','1','0.8','0.6','0.5','0.45','m']
    for (let i=0; i<128; i++) {
      const x = i * 16
      pen.fillStyle = i % 16 === 0 ? '#ff6437' : '#f7f4ed'
      pen.fillRect(x, 6, i % 8 ? 2 : 4, i % 8 ? 12 : 29)
      if (i % 8 === 0) pen.fillText(values[(i/8) % values.length], x + 1, 84)
    }
    pen.fillStyle = '#f36135'
    pen.fillRect(0, 124, 2048, 4)
  }
  const map = new T.CanvasTexture(page)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

export function buildLens(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.03
  const scene = new T.Scene()
  scene.name = 'Optics'
  const studio = new RoomEnvironment()
  const pmrem = new T.PMREMGenerator(renderer)
  const env = pmrem.fromScene(studio, 0.04)
  scene.environment = env.texture
  studio.dispose()
  pmrem.dispose()

  const camera = new T.PerspectiveCamera(29, 1, 0.05, 80)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minDistance = 5
  controls.maxDistance = 17
  controls.enableZoom = false
  const lens = new T.Group()
  lens.name = 'Helix-50'
  scene.add(lens)

  // Each serviceable part has a stable name and its own material.
  function part(name: string, shape: T.BufferGeometry, z: number, color: string,
    roughness = .32, metalness = .74, map?: T.Texture) {
    const mesh = new T.Mesh(shape, new T.MeshStandardMaterial({ color, roughness, metalness, map: map ?? null }))
    mesh.name = name
    mesh.position.z = z
    lens.add(mesh)
    return mesh
  }
  function barrel(name: string, radius: number, z: number, depth: number, color: string, bevel = .018) {
    const h = depth / 2
    const points = [
      [0,-h],[radius-bevel,-h],[radius,-h+bevel],[radius,h-bevel],[radius-bevel,h],[0,h],
    ].map(([x,y])=>new T.Vector2(x,y))
    const geo = new T.LatheGeometry(points, 128).rotateX(Math.PI/2)
    return part(name, geo, z, color)
  }
  function trim(name: string, radius: number, z: number, thickness: number, color: string) {
    return part(name, new T.TorusGeometry(radius, thickness, 10, 128), z, color, .24, .86)
  }
  function ribbing(name: string, r: number, z: number, depth: number, count: number) {
    // Corrugated barrel with flat lands and tapered grooves in one pickable mesh.
    const positions: number[] = []
    const indices: number[] = []
    for (let i=0; i<count*4; i++) {
      const a = i / (count*4) * TAU
      const radius = r - (i % 4 < 2 ? .022 : 0)
      for (const side of [-.5, .5]) positions.push(radius*Math.cos(a),radius*Math.sin(a),depth*side)
      const n = i*2, m = (n+2)%(count*8)
      indices.push(n,m,n+1,m,m+1,n+1)
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    part(name, geometry, z, '#282a2d', .38, .58)
  }

  barrel('Mount', .98, -1.09, .27, '#b8b8b3')
  barrel('Rear flange', 1.07, -.969, .07, '#454444')
  barrel('Aperture control', 1.12, -.77, .31, '#1b1b1d')
  ribbing('Aperture grip', 1.136, -.77, .21, 112)
  trim('Rear chamfer', 1.091, -.619, .017, '#bababa')
  barrel('Index collar', 1.095, -.47, .28, '#202023')
  part('Distance scale', new T.CylinderGeometry(1.098,1.098,.25,160,1,true).rotateX(Math.PI/2),
    -.47, '#ffffff', .46, .22, engraving(false))
  barrel('Signal ring', 1.125, -.30, .084, '#ef4319', .009).material.metalness = .24
  barrel('Focus barrel', 1.165, .11, .724, '#191b1d')
  ribbing('Focus grip', 1.18, .11, .61, 152)
  barrel('Front shoulder', 1.135, .588, .212, '#222427')
  trim('Machined edge', 1.129, .526, .009, '#b6b5b1')
  barrel('Filter thread', 1.153, .817, .245, '#131416')
  ribbing('Filter grip', 1.162, .797, .112, 176)
  trim('Front rim', 1.137, .943, .016, '#48494b')
  const face = new T.RingGeometry(.847, 1.12, 144)
  const coords = face.getAttribute('position'), uv = face.getAttribute('uv')
  for (let i=0; i<coords.count; i++) uv.setXY(i, .5 + coords.getX(i)/2.24, .5 + coords.getY(i)/2.24)
  part('Nameplate', face, .945, '#ffffff', .54, .24, engraving(true))
  for (let i=0; i<5; i++) trim('Baffle '+(i+1),.836-i*.023,.953,.012,'#171819')
  const glass = part('Front element', new T.SphereGeometry(.737,96,48),.948,'#0e2429',.095,.59)
  glass.scale.z = .215
  const light = new T.DirectionalLight('#fff8ea', 2)
  light.position.set(-2,6,3)
  scene.add(light)
  const edge = new T.DirectionalLight('#d9e7ff', 1.6)
  edge.position.set(3, -1, -3)
  scene.add(edge)

  const invalidate = () => renderer.render(scene, camera)
  const reset = () => {
    camera.position.set(4.65, 3.28, 5.48)
    camera.zoom = 1
    camera.updateProjectionMatrix()
    controls.target.set(0,0,0)
    controls.update()
    invalidate()
  }
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w,h,false)
    camera.aspect = w/h
    camera.fov = 29 / Math.min(1,camera.aspect)
    camera.updateProjectionMatrix()
    invalidate()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  controls.addEventListener('change', invalidate)
  resize()
  reset()
  window.__PINPOINT_THREE__ = { scene, camera, canvas, controls, invalidate }
  return {
    reset,
    zoom(factor: number) {
      camera.position.multiplyScalar(T.MathUtils.clamp(camera.position.length()*factor,5,17)/camera.position.length())
      controls.update()
    },
    dispose() {
      if (window.__PINPOINT_THREE__?.canvas === canvas) delete window.__PINPOINT_THREE__
      observer.disconnect()
      controls.removeEventListener('change',invalidate)
      controls.dispose()
      lens.traverse(object => {
        if (object instanceof T.Mesh) {
          object.geometry.dispose()
          object.material.map?.dispose()
          object.material.dispose()
        }
      })
      env.dispose()
      renderer.dispose()
    },
  }
}
