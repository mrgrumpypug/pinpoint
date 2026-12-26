import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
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

export function readoutPosition({ x, y, height }: Rect): CSSProperties {
  // The delta can wrap to a second line. Position the whole readout by its
  // edge rather than guessing its height or covering the upper handles.
  const above = y > (innerWidth < 480 ? 115 : 87)
  return {
    '--left': clamp(x, 6, innerWidth - 6) + 'px',
    '--top': clamp(above ? y - 8 : y + height + 10, 55, innerHeight - 6) + 'px',
    '--offset': above ? '-100%' : '0px',
  } as CSSProperties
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
  function nudge(event: KeyboardEvent) {
    if (event.altKey || event.metaKey || start.current) return
    const step = event.shiftKey ? 10 : 1
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
    if (!dx && !dy) return
    event.preventDefault()
    event.stopPropagation()
    change(dragBox(geometry, event.ctrlKey ? (dx ? 'e' : 's') : 'move', dx, dy))
  }

  const { x, y, width, height } = box
  const { delta } = geometry
  const moved = delta.x || delta.y || delta.width || delta.height
  return <>
    <div className="outline" data-selection-box="" style={{ left: x, top: y, width, height }}
      onPointerMove={move}
      onLostPointerCapture={() => { start.current = null; onDrag(false) }}
      onContextMenu={event => { event.preventDefault(); onNote() }}>
      {!mesh && <>
        <div className="move" data-handle="move" tabIndex={0} role="group"
          aria-label="Move or resize selection"
          title="Arrow keys move · Ctrl resizes · Shift steps by 10 px"
          aria-description="Use arrow keys to move. Hold Ctrl to resize or Shift for ten pixels."
          onKeyDown={nudge} onPointerDown={e => down(e, 'move')} />
        {HANDLES.map(handle => <span key={handle}
          className={'handle ' + (handle.length === 2 ? 'corner' : 'edge')}
          data-handle={handle} style={{ cursor: handle + '-resize' }}
          onPointerDown={event => down(event, handle)} />)}
      </>}
    </div>
    <div className="measurements mono flex" style={readoutPosition(box)}>
      <span>{display(width)} × {display(height)}</span>
      <span>X {display(x)} · Y {display(y)}</span>
      {!!moved && <span>Δ {display(delta.x)}, {display(delta.y)} · {display(delta.width)} × {display(delta.height)} px</span>}
    </div>
  </>
}
