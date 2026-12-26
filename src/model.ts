import { hitRect, type Hit } from '@pinpoint/bridge'
import { Slug, type Geometry, type PinRecord, type Rect } from '@pinpoint/shared'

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

export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(n, max))
}
