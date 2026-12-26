import { DAEMON_URL, type Asset, type PinRecord } from '@pinpoint/shared'
import type { DomHit, Hit, ThreeHit } from '@pinpoint/bridge'
import type { Color, Material } from 'three'

function assetURL(asset: Asset) {
  return DAEMON_URL + '/assets/' + encodeURIComponent(asset.path)
}

const fonts = new Map<string, FontFace>()
export async function registerFont(asset: Asset, bytes?: ArrayBuffer) {
  const family = 'Pinpoint-' + asset.path.split('.')[0].slice(0, 10)
  if (!fonts.has(family)) {
    const face = await new FontFace(family, bytes ?? 'url("' + assetURL(asset) + '")').load()
    document.fonts.add(face)
    fonts.set(family, face)
  }
  return family
}

export function disposeFonts() {
  fonts.forEach(font => document.fonts.delete(font))
  fonts.clear()
}

function domPreview({ element }: DomHit) {
  const { style } = element
  const previous = new Map<string, [string, string]>()
  function set(key: string, value: string | number | undefined) {
    if (value === undefined) return
    if (!previous.has(key)) previous.set(key, [style.getPropertyValue(key), style.getPropertyPriority(key)])
    style.setProperty(key, String(value), 'important')
  }
  function px(key: string, value?: number) {
    if (value !== undefined) set(key, value + 'px')
  }
  return {
    restore() {
      previous.forEach(([value, priority], key) => {
        if (value) style.setProperty(key, value, priority)
        else style.removeProperty(key)
      })
      previous.clear()
    },
    apply({ geometry: { after, delta, handlesUsed }, propertyDiff }: PinRecord) {
      if (handlesUsed.length) {
        if (getComputedStyle(element).display === 'inline') set('display', 'inline-block')
        set('translate', delta.x + 'px ' + delta.y + 'px')
        if (handlesUsed.some(h => h !== 'move')) set('box-sizing', 'border-box')
        if (handlesUsed.some(h => h !== 'move' && /[ew]/.test(h))) px('width', after.width)
        if (handlesUsed.some(h => h !== 'move' && /[ns]/.test(h))) px('height', after.height)
      }
      const { typography: text, media, layout } = propertyDiff
      if (text) {
        set('font-family', text.fontFamily)
        px('font-size', text.fontSize)
        set('font-weight', text.fontWeight)
        set('font-style', text.fontStyle)
        set('text-transform', text.textTransform)
        px('letter-spacing', text.letterSpacing)
        set('line-height', text.lineHeight)
        set('color', text.color)
      }
      if (media) {
        if (media.replacedSrc) set('content', 'url("' + assetURL(media.replacedSrc) + '")')
        set('scale', media.zoom)
        set('object-fit', media.objectFit)
        if (media.objectPosition) set('object-position', media.objectPosition.map(v => v + '%').join(' '))
        set('opacity', media.opacity)
        px('border-radius', media.borderRadius)
      }
      if (layout) {
        px('padding', layout.padding)
        px('margin', layout.margin)
        px('gap', layout.gap)
        set('background-color', layout.backgroundColor)
        px('border-radius', layout.borderRadius)
      }
    },
  }
}

export type MeshMaterial = Material & { color?: Color, wireframe?: boolean }

// Reopening a saved pin should reuse its private material, even if the rest of the
// scene still shares the original. The mesh remains the owner of the saved clone.
const privateMaterials = new WeakSet<Material>()

function meshPreview({ mesh, context }: ThreeHit) {
  const original = mesh.material
  const rotation = mesh.rotation.clone()
  const scale = mesh.scale.clone()
  const materials: MeshMaterial[] = Array.isArray(original) ? original : [original]
  const reuse = materials.every(material => privateMaterials.has(material))
  const previous = materials.map(mat => ({ color: mat.color?.clone(), wireframe: mat.wireframe }))
  let clones: MeshMaterial[] | undefined = reuse ? materials : undefined
  return {
    restore() {
      mesh.material = original
      if (reuse) {
        previous.forEach(({ color, wireframe }, i) => {
          if (color) materials[i].color?.copy(color)
          if (wireframe !== undefined) materials[i].wireframe = wireframe
        })
      } else {
        clones?.forEach(mat => mat.dispose())
        clones = undefined
      }
      mesh.scale.copy(scale)
      mesh.rotation.copy(rotation)
      context.invalidate?.()
    },
    apply({ propertyDiff: { transform3d: diff } }: PinRecord) {
      if (!diff) return
      if (diff.scale) mesh.scale.fromArray(diff.scale)
      if (diff.rotation) mesh.rotation.set(...diff.rotation)
      if (diff.color !== undefined || diff.wireframe !== undefined) {
        // Materials can be shared by multiple parts. Isolate only the edited mesh.
        if (!clones) {
          clones = materials.map(mat => mat.clone())
          clones.forEach(mat => privateMaterials.add(mat))
          mesh.material = Array.isArray(original) ? clones : clones[0]
        }
        for (const mat of clones) {
          if (diff.color) mat.color?.set(diff.color)
          if (diff.wireframe !== undefined && 'wireframe' in mat) mat.wireframe = diff.wireframe
        }
      }
      context.invalidate?.()
    },
  }
}

export function previewFor(hit: Hit) {
  return 'mesh' in hit ? meshPreview(hit) : domPreview(hit)
}
