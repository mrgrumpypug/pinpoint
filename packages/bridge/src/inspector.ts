import type { OverlayLayer, Target } from '@pinpoint/shared'
import { domRect, domHit, resolveDom, type DomHit } from './dom'
import { meshAnchor, meshRect, raycast, resolveMesh, type ThreeHit } from './three'

export type Hit = DomHit | ThreeHit

// Only web targets have an anchor that can be projected into this page.
// Desktop and Blender coordinates belong to their own surfaces.
export function isPageTarget(target: Target): target is Hit['target'] {
  return target.kind === 'web-dom' || target.kind === 'threejs-3d'
}

export function hitRect(hit: Hit) {
  return 'mesh' in hit ? meshRect(hit) : domRect(hit.element)
}

export function anchor(hit: Hit) {
  if (!hit.element.isConnected) return null
  if ('mesh' in hit) return meshAnchor(hit)
  const { x, y, width, height } = domRect(hit.element)
  return width && height ? { x: x + width, y } : null
}

export function resolveHit(target: Target): Hit | null {
  if (!isPageTarget(target)) return null
  if (target.kind === 'web-dom') return resolveDom(target)
  const context = window.__PINPOINT_THREE__
  return context ? resolveMesh(context, target) : null
}

function inspectable(event: MouseEvent) {
  const el = event.target
  if (!(el instanceof HTMLElement || el instanceof SVGElement) ||
      el === document.documentElement || el === document.body || el.closest('[data-pinpoint-ignore]')) return null
  return el
}

function hitAt(event: MouseEvent) {
  const el = inspectable(event)
  if (!el || !el.isConnected) return null
  const context = window.__PINPOINT_THREE__
  if (context?.canvas === el) return raycast(context, event.clientX, event.clientY)
  return domHit(el)
}

export interface InspectorHooks {
  inspecting(): boolean
  onHover(hit: Hit | null): void
  onLock(hit: Hit, note: boolean): void
  layer?: OverlayLayer
}

/** Install capture handlers on a cooperating page. Returns the complete teardown. */
export function connectInspector({ inspecting, onHover, onLock, layer }: InspectorHooks) {
  const controller = new AbortController()
  const capture = { capture: true, signal: controller.signal }
  let frame = 0

  function clear() {
    cancelAnimationFrame(frame)
    onHover(null)
    layer?.receive({ type: 'clear' })
  }

  window.addEventListener('pointermove', event => {
    if (!inspecting()) return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      if (!inspecting()) return
      const hit = hitAt(event)
      if (!hit) return clear()
      onHover(hit)
      layer?.receive({ type: 'hover', target: hit.target, rect: hitRect(hit) })
    })
  }, capture)
  document.documentElement.addEventListener('pointerleave', () => {
    if (inspecting()) clear()
  }, { signal: controller.signal })
  window.addEventListener('pointerdown', event => {
    if (inspecting() && inspectable(event)) {
      event.stopImmediatePropagation()
      event.preventDefault()
    }
  }, capture)

  function lock(event: MouseEvent) {
    const note = event.type === 'contextmenu'
    if ((!note && !inspecting()) || !inspectable(event)) return
    const hit = hitAt(event)
    if (!hit && note) return
    event.preventDefault()
    event.stopImmediatePropagation()
    clear()
    if (!hit) return
    onLock(hit, note)
    layer?.receive({ type: 'lock', target: hit.target, rect: hitRect(hit) })
  }
  window.addEventListener('click', lock, capture)
  window.addEventListener('contextmenu', lock, capture)
  return () => {
    cancelAnimationFrame(frame)
    controller.abort()
    layer?.dispose()
  }
}
