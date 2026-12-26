import { hitRect, type Hit } from '@pinpoint/bridge'
import { Slug, type Geometry, type PinRecord, type Rect, type Target, type Vec3, type WindowsUiaTarget } from '@pinpoint/shared'

export const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
export type Handle = typeof HANDLES[number] | 'move'

export function boxDelta(before: Rect, after: Rect): Rect {
  return {
    x: after.x - before.x, y: after.y - before.y,
    width: after.width - before.width, height: after.height - before.height,
  }
}

/** Resize from the pointer-down frame. The opposite edge stays fixed at the minimum size. */
export function dragBox(start: Geometry, handle: Handle, dx: number, dy: number): Geometry {
  const box = { ...start.after }
  if (handle === 'move') {
    box.x += dx
    box.y += dy
  } else {
    if (handle.includes('e')) box.width = Math.max(1, box.width + dx)
    if (handle.includes('s')) box.height = Math.max(1, box.height + dy)
    if (handle.includes('w')) {
      const change = Math.min(box.width - 1, dx)
      box.width -= change
      box.x += change
    }
    if (handle.includes('n')) {
      const change = Math.min(box.height - 1, dy)
      box.height -= change
      box.y += change
    }
  }
  return {
    ...start, after: box, delta: boxDelta(start.before, box),
    handlesUsed: [...new Set([...start.handlesUsed, handle])],
  }
}

export function uniqueSlug(label: string, pins: PinRecord[]) {
  const stem = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pin'
  const used = new Set(pins.map(pin => pin.slug))
  let slug = stem
  for (let i = 2; used.has(slug); i++) slug = stem + '-' + i
  return slug
}

export const adapterNames = {
  'web-dom': 'DOM',
  'threejs-3d': 'Three.js',
  'windows-uia': 'Windows UIA',
  'blender-3d': 'Blender',
} satisfies Record<Target['kind'], string>

export function targetLabel(target: Target): string {
  switch (target.kind) {
    case 'web-dom': return target.selector
    case 'threejs-3d': return target.meshName
    case 'blender-3d': return target.objectName
    case 'windows-uia': {
      const leaf = target.path.at(-1)
      return leaf?.name || leaf?.automationId || leaf?.className || target.executable
    }
  }
}

// Restrict prefixed terms to their intended field. A comment mentioning
// another pin should not be mistaken for that pin's own slug.
export function filterPins(pins: PinRecord[], query: string): PinRecord[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return pins
  return pins.filter(pin => {
    const { target } = pin
    const source = target.kind === 'windows-uia' ? target.executable
      : target.kind === 'blender-3d' ? [target.sceneName, target.objectPath, target.meshName].join(' ') : ''
    const text = [pin.slug, pin.comment, ...pin.tags, pin.status, pin.color, target.kind,
      adapterNames[target.kind], targetLabel(target), source].join(' ').toLowerCase()
    return terms.every(term => {
      if (term.startsWith('@')) return pin.slug.includes(term.slice(1))
      if (term.startsWith('#')) return pin.tags.some(tag => tag.includes(term.slice(1)))
      return text.includes(term)
    })
  })
}

export function uiaDraft(target: WindowsUiaTarget, geometry: Geometry, pins: PinRecord[]): PinRecord {
  const control = target.path.at(-1)
  // Avoid copying potentially sensitive window labels into mention names or paths.
  const app = target.executable.replace(/\.exe$/i, '')
  const id = control?.automationId || control?.className || 'control'
  return {
    id: crypto.randomUUID(), status: 'open', color: 'vermilion', tags: ['uia'], comment: '',
    slug: uniqueSlug((app + '-' + id).slice(0, 80), pins),
    target, geometry, propertyDiff: {},
  }
}

export function slugError(pin: PinRecord, pins: PinRecord[]) {
  if (!Slug.safeParse(pin.slug).success) return 'Use lowercase letters, digits and internal hyphens.'
  if (pins.some(other => other.id !== pin.id && other.slug === pin.slug)) return 'That name is already in use.'
}

export function freshPin(hit: Hit, pins: PinRecord[]): PinRecord {
  const before = hitRect(hit)
  const { target } = hit
  return {
    id: crypto.randomUUID(), status: 'open', color: 'vermilion', tags: [], comment: '',
    slug: uniqueSlug(target.kind === 'threejs-3d' ? target.meshName : hit.element.id || target.tagName, pins),
    target,
    geometry: {
      before, after: before, delta: boxDelta(before, before), handlesUsed: [],
      viewport: { width: innerWidth, height: innerHeight, scrollX, scrollY },
    },
    propertyDiff: {},
  }
}

export function display(n: number) {
  return String(Math.round(n * 10) / 10)
}

// Convert only the edited axis. The other components may have more precision
// than the values rendered in the number inputs.
export function updateAxis(kind: 'scale' | 'rotation', values: Vec3, index: number, input: number): Vec3 {
  const next: Vec3 = [...values]
  next[index] = kind === 'rotation' ? input * (Math.PI / 180) : input
  return next
}

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(n, max))
}

export type Size = { width: number, height: number }
export type Position = { left: number, top: number }

/** Place the editor alongside the selection when space permits. Re-clamp
 * manually dragged panels too, including when a native pin has no page box. */
export function editorPosition(rect: Rect | null, panel: Size, view: Size, offset?: Position): Position {
  const edge = view.width - panel.width - 8
  const bottom = view.height - panel.height - 10
  const fit = (left: number, top: number) => ({
    left: clamp(left, 8, edge), top: clamp(top, 62, bottom),
  })
  if (offset) return fit(offset.left, offset.top)
  if (!rect) return fit(edge, 62)
  const right = rect.x + rect.width + 18
  const left = rect.x - panel.width - 18
  if (right <= edge) return fit(right, rect.y - 14)
  if (left >= 8) return fit(left, rect.y - 14)
  const below = rect.y + rect.height + 16
  const above = rect.y - panel.height - 38
  if (below <= bottom) return fit(rect.x, below)
  if (above >= 62) return fit(rect.x, above)
  const farSide = rect.x + rect.width / 2 < view.width / 2 ? edge : 8
  return fit(farSide, rect.y + rect.height / 2 < view.height / 2 ? bottom : 62)
}
