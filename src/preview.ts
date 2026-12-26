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

// Keep one undo per changed property while the HUD is mounted. A detached target
// can be collected even if its pin continues to exist in the workspace.
export class PreviewHistory {
  private undo = new WeakMap<object, Map<string, () => void>>()
  private targets = new Set<WeakRef<object>>()

  remember(target: object, key: string, restore: () => void) {
    let fields = this.undo.get(target)
    if (!fields) {
      fields = new Map()
      this.undo.set(target, fields)
      this.targets.add(new WeakRef(target))
    }
    if (!fields.has(key)) fields.set(key, restore)
  }

  clear() {
    const renders: Array<() => void> = []
    for (const ref of this.targets) {
      const target = ref.deref()
      if (!target) continue
      this.undo.get(target)?.forEach((restore, key) => {
        if (key === 'render') renders.push(restore)
        else restore()
      })
      this.undo.delete(target)
    }
    this.targets.clear()
    renders.forEach(render => render())
  }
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
  function undo([value, priority]: [string, string], key: string) {
    if (value) style.setProperty(key, value, priority)
    else style.removeProperty(key)
  }
  return {
    commit(history: PreviewHistory) {
      previous.forEach((value, key) => history.remember(element, key, () => undo(value, key)))
    },
    restore() {
      previous.forEach(undo)
      previous.clear()
    },
    apply({ geometry: { after, delta, handlesUsed }, propertyDiff }: PinRecord) {
      if (handlesUsed.length) {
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
        set('display', layout.display)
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
    commit(history: PreviewHistory) {
      if (!reuse && clones) history.remember(mesh, 'material', () => {
        mesh.material = original
        clones?.forEach(mat => mat.dispose())
      })
      if (!mesh.scale.equals(scale)) history.remember(mesh, 'scale', () => mesh.scale.copy(scale))
      if (!mesh.rotation.equals(rotation)) history.remember(mesh, 'rotation', () => mesh.rotation.copy(rotation))
      history.remember(context, 'render', () => {
        if (context.canvas.isConnected) context.invalidate?.()
      })
    },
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
      if (context.canvas.isConnected) context.invalidate?.()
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
