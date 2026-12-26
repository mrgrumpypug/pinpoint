import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { hitRect, type Hit } from '@pinpoint/bridge'
import type { Geometry, Rect } from '@pinpoint/shared'
import { clamp, display, dragBox, HANDLES, type Handle } from './model'

export function useBounds(hit: Hit | null) {
  const [box, setBox] = useState<Rect | null>(null)
  useLayoutEffect(() => {
    if (!hit) {
      setBox(null)
      return
    }
    let previous: Rect | null = null
    let frame = 0
    function measure() {
      if (!hit?.element.isConnected) {
        if (previous) setBox(null)
        previous = null
      } else {
        const rect = hitRect(hit)
        if (!previous || previous.x !== rect.x || previous.y !== rect.y ||
            previous.width !== rect.width || previous.height !== rect.height) {
          previous = rect
          setBox(rect)
        }
      }
      frame = requestAnimationFrame(measure)
    }
    measure()
    return () => cancelAnimationFrame(frame)
  }, [hit])
  return box
}

interface BoxProps {
  box: Rect
  geometry: Geometry
  mesh: boolean
  change(geometry: Geometry): void
  onNote(): void
  onDrag(value: boolean): void
}

export function SelectionBox({ box, geometry, mesh, change, onNote, onDrag }: BoxProps) {
  const start = useRef<{ geometry: Geometry, handle: Handle, x: number, y: number, id: number } | null>(null)
  function down(event: PointerEvent, handle: Handle) {
    if (event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    start.current = { geometry, handle, x: event.clientX, y: event.clientY, id: event.pointerId }
    onDrag(true)
  }
  function move(event: PointerEvent) {
    const drag = start.current
    if (!drag || drag.id !== event.pointerId) return
    const dx = Math.round(event.clientX - drag.x), dy = Math.round(event.clientY - drag.y)
    change(dragBox(drag.geometry, drag.handle, dx, dy))
  }

  const { x, y, width, height } = box
  const { delta } = geometry
  const top = clamp(y > 87 ? y - 28 : y + height + 10, 55, innerHeight - 24)
  const left = clamp(x, 6, innerWidth - 200)
  const moved = delta.x || delta.y || delta.width || delta.height
  return <>
    <div className="outline" data-selection-box="" style={{ left: x, top: y, width, height }}
      onPointerMove={move}
      onLostPointerCapture={() => { start.current = null; onDrag(false) }}
      onContextMenu={event => { event.preventDefault(); onNote() }}>
      {!mesh && <>
        <div className="move" data-handle="move" onPointerDown={e => down(e, 'move')} />
        {HANDLES.map(handle => <span key={handle}
          className={'handle ' + (handle.length === 2 ? 'corner' : 'edge')}
          data-handle={handle} style={{ cursor: handle + '-resize' }}
          onPointerDown={event => down(event, handle)} />)}
      </>}
    </div>
    <div className="measurements mono flex" style={{ left, top }}>
      <span>{display(width)} × {display(height)}</span>
      <span>X {display(x)} · Y {display(y)}</span>
      {!!moved && <span>Δ {display(delta.x)}, {display(delta.y)} · {display(delta.width)} × {display(delta.height)} px</span>}
    </div>
  </>
}
