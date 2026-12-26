import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  connectInspector, elementType, hitRect, resolveHit, type Hit, type OverlayLayer,
} from '@pinpoint/bridge'
import type { PinRecord, PropertyDiff, Rect } from '@pinpoint/shared'
import { persist, useConnection, writeback } from './connection'
import { Icon, Mark } from './icons'
import { clamp, freshPin, slugError } from './model'
import { disposeFonts, PreviewHistory, previewFor, registerFont } from './preview'
import { Properties } from './Properties'
import { SelectionBox, useBounds } from './SelectionBox'
import { NoteEditor, PinList, StickyNoteLayer } from './StickyNoteLayer'
import css from './hud.css?inline'

export interface PinpointHUDProps {
  onPinsChange?(pins: PinRecord[]): void
  onSelectionChange?(pin: PinRecord | null): void
  layer?: OverlayLayer
}

interface Session {
  hit: Hit | null
  preview: ReturnType<typeof previewFor> | null
  pin: PinRecord
  original: PinRecord
  saved: boolean
}

function position(rect: Rect | null, height: number) {
  const edge = innerWidth - 308
  if (!rect) return { left: Math.max(8, edge), top: 62 }
  const right = rect.x + rect.width + 18
  const left = rect.x - 314
  let x = right <= edge ? right : left
  let y = rect.y - 14
  if (x < 8) {
    x = rect.x
    const below = rect.y + rect.height + 16
    if (below + height <= innerHeight) y = below
    else if (rect.y - height > 92) y = rect.y - height - 38
    else x = rect.x + rect.width / 2 < innerWidth / 2 ? edge : 8
  }
  return { left: clamp(x, 8, edge), top: clamp(y, 62, innerHeight - height - 10) }
}

function Instruments({ onPinsChange, onSelectionChange, layer }: PinpointHUDProps) {
  const [inspecting, setInspecting] = useState(false)
  const [hover, setHover] = useState<Hit | null>(null)
  const [session, select] = useState<Session | null>(null)
  const [history] = useState(() => new PreviewHistory())
  const [note, setNote] = useState(false)
  const [list, setList] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [message, notify] = useState('')
  const [height, setHeight] = useState(460)
  const panel = useRef<HTMLElement>(null)
  const [offset, setOffset] = useState<{ left: number, top: number }>()
  const grab = useRef<{ x: number, y: number } | null>(null)
  const current = useRef(session)
  current.current = session
  const pin = session?.pin
  const hit = session?.hit ?? null
  const box = useBounds(hit)
  const hoverBox = hover && hitRect(hover)
  const lastShortcut = useRef(0)
  const { pins, online, upsert } = useConnection(shortcut)

  function dismiss() {
    const active = current.current
    if (active && (!active.saved || active.pin !== active.original)) {
      active.preview?.restore()
      if (active.saved) active.preview?.apply(active.original)
    }
    if (active?.saved) active.preview?.commit(history)
    setInspecting(false)
    setHover(null)
    setList(false)
    select(null)
    setOffset(undefined)
    setDragging(false)
    notify('')
    layer?.receive({ type: 'clear' })
  }

  function toggle() {
    if (busy) return
    dismiss()
    setInspecting(!inspecting)
  }
  function shortcut() {
    // When the global shortcut also reaches the focused browser, process it once.
    const now = Date.now()
    if (now - lastShortcut.current > 220) toggle()
    lastShortcut.current = now
  }

  function open(hit: Hit | null, note: boolean, saved?: PinRecord) {
    if (busy || (!hit && !saved)) return
    dismiss()
    const record = saved ?? freshPin(hit!, pins)
    const preview = hit && previewFor(hit)
    setNote(note)
    select({ hit, pin: record, preview, original: record, saved: !!saved })
    const font = record.propertyDiff.typography?.uploadedFont
    if (font) void registerFont(font).catch(() => notify('The staged font is unavailable.'))
  }
  function openSaved(record: PinRecord) { open(resolveHit(record.target), true, record) }

  const handlers = useRef({ inspecting, open, shortcut, toggle, dismiss, busy })
  handlers.current = { inspecting, open, shortcut, toggle, dismiss, busy }
  useEffect(() => {
    const detach = connectInspector({
      inspecting: () => handlers.current.inspecting,
      onHover: setHover,
      onLock: (hit, note) => handlers.current.open(hit, note),
      layer,
    })
    function keydown(event: KeyboardEvent) {
      if (event.repeat || handlers.current.busy) return
      if (event.code === 'KeyP' && event.altKey && event.shiftKey) {
        event.preventDefault()
        handlers.current.shortcut()
      } else if (event.key === 'Escape') handlers.current.dismiss()
    }
    const toggle = () => handlers.current.toggle()
    window.addEventListener('keydown', keydown)
    window.addEventListener('pinpoint:toggle', toggle)
    return () => {
      detach()
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('pinpoint:toggle', toggle)
    }
  }, [layer])
  useEffect(() => () => {
    current.current?.preview?.restore()
    history.clear()
    disposeFonts()
  }, [history])

  const callbacks = useRef({ onPinsChange, onSelectionChange })
  callbacks.current = { onPinsChange, onSelectionChange }
  useEffect(() => { callbacks.current.onPinsChange?.(pins) }, [pins])
  useEffect(() => { callbacks.current.onSelectionChange?.(pin ?? null) }, [pin])
  useEffect(() => {
    select(active => {
      if (!active?.saved) return active
      const record = pins.find(other => other.id === active.pin.id)
      if (!record || record.status === active.original.status) return active
      const { status, color } = record
      return { ...active, original: record, pin: { ...active.pin, status, color } }
    })
  }, [pins])
  useLayoutEffect(() => {
    if (session?.preview) session.preview.apply(session.pin)
  }, [session?.preview, pin?.geometry, pin?.propertyDiff])
  useEffect(() => {
    if (pin) layer?.receive({ type: 'geometry', geometry: pin.geometry })
  }, [layer, pin?.geometry])
  useLayoutEffect(() => {
    if (!panel.current) return
    const element = panel.current
    const resize = () => setHeight(element.offsetHeight)
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [pin?.id])

  function edit(patch: Partial<PinRecord>) {
    notify('')
    // Inline text has no transformable box. Preserve the display change in
    // the patch so a saved resize works outside the live preview, too.
    if (patch.geometry && pin && hit && !('mesh' in hit) &&
        getComputedStyle(hit.element).display === 'inline') {
      patch.propertyDiff = { ...pin.propertyDiff, layout: { ...pin.propertyDiff.layout, display: 'inline-block' } }
    }
    select(active => active && active.pin.id === pin?.id ? { ...active, pin: { ...active.pin, ...patch } } : active)
  }
  function change(diff: PropertyDiff) {
    select(active => {
      if (!active || active.pin.id !== pin?.id) return active
      const previous = active.pin.propertyDiff
      const merged = { ...previous }
      for (const [key, value] of Object.entries(diff)) {
        const name = key as keyof PropertyDiff
        merged[name] = { ...previous[name], ...value }
      }
      return { ...active, pin: { ...active.pin, propertyDiff: merged } }
    })
    notify('')
  }
  async function save(patch: boolean) {
    if (!session || !pin || busy || slugError(pin, pins)) return
    setBusy(true)
    notify('')
    try {
      const record = await persist(pin)
      upsert(record)
      select(active => active && { ...active, pin: record, saved: true, original: record })
      notify(patch ? 'Wrote ' + await writeback(record.slug) : 'Saved @' + record.slug)
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Local save failed.')
    } finally { setBusy(false) }
  }
  function reset() {
    session?.preview?.restore()
    select(active => active && { ...active, pin: active.original })
    if (session?.saved) session.preview?.apply(session.original)
    notify('')
  }

  const title = hit && ('mesh' in hit ? '3D Mesh' : { text: 'Typography', layout: 'Layout', media: 'Media' }[elementType(hit.element)])
  const label = pin && (pin.target.kind === 'web-dom' ? pin.target.selector : pin.target.meshName)
  const hoverLabel = hover && (hover.target.kind === 'web-dom' ? hover.target.selector : hover.target.meshName)
  const invalid = pin && slugError(pin, pins)
  const panelPosition = offset ? {
    left: clamp(offset.left, 8, innerWidth - 304), top: clamp(offset.top, 62, innerHeight - height - 10),
  } : position(box, height)
  return <>
    <style>{css}</style>
    <div className="bar flex items-center">
      <div className="brand flex items-center"><Mark />Pinpoint</div>
      <span className="divider" />
      <button className="inspect" aria-label="Inspect" aria-pressed={inspecting} onClick={toggle} disabled={busy}>
        <Icon name="inspect" size={17} />Inspect
      </button>
      <button aria-label="Pins" aria-pressed={list} onClick={() => { dismiss(); setList(!list) }} disabled={busy}>
        <Icon name="pin" size={17} />Pins <span className="counter mono">{pins.length}</span>
      </button>
      <span className="hint truncate">{inspecting ? 'Click to lock · Esc to cancel' : ''}</span>
      <span className="status flex items-center" title={online ? 'Connected to the local workspace' : 'Waiting for the local daemon'}>
        <span className="dot" data-online={online} />{online ? 'Local' : 'Offline'}
      </span>
      <span className="divider" />
      <button className="keys" title="Toggle inspection" aria-label="Toggle inspection" onClick={toggle}>
        <kbd>Alt</kbd><kbd>Shift</kbd><kbd>P</kbd>
      </button>
    </div>
    {list && <PinList pins={pins} open={openSaved} />}
    {!inspecting && <StickyNoteLayer pins={pins} open={openSaved} />}
    {hoverBox && inspecting && <div className="outline hover" style={{
      left: hoverBox.x, top: hoverBox.y, width: hoverBox.width, height: hoverBox.height,
    }}><span className="mono truncate">{hoverLabel}</span></div>}
    {pin && session && <>
      {box && hit && <SelectionBox box={box} geometry={pin.geometry} mesh={'mesh' in hit}
        change={geometry => edit({ geometry })} onNote={() => setNote(true)} onDrag={setDragging} />}
      <section ref={panel} key={pin.id} aria-label="Pin editor" className="panel editor"
        style={{ ...panelPosition, visibility: dragging ? 'hidden' : 'visible' }}>
        <header className="flex items-center" title="Drag to reposition"
          onPointerDown={event => {
            if (event.button !== 0 || !event.isPrimary || (event.target as Element).closest('button')) return
            event.currentTarget.setPointerCapture(event.pointerId)
            grab.current = { x: event.clientX - panelPosition.left, y: event.clientY - panelPosition.top }
          }}
          onPointerMove={event => {
            if (grab.current) setOffset({ left: event.clientX - grab.current.x, top: event.clientY - grab.current.y })
          }}
          onLostPointerCapture={() => { grab.current = null }}>
          <strong>{title ?? 'Detached'}</strong>
          <small className="mono truncate" title={label}>{label}</small>
          <button title="Reset unsaved changes" aria-label="Reset changes" disabled={busy} onClick={reset}><Icon name="undo" /></button>
          <button aria-label="Close" title="Close (Esc)" disabled={busy} onClick={dismiss}><Icon name="close" /></button>
        </header>
        <div className="tabs flex">
          <button aria-pressed={!note} disabled={!hit} onClick={() => setNote(false)}><Icon name="adjust" />Properties</button>
          <button aria-pressed={note} onClick={() => setNote(true)}><Icon name="notes" />Note</button>
        </div>
        <fieldset className="controls flex flex-col" disabled={busy}>
          {!hit && <p className="warning">Target unavailable on this page.</p>}
          {note || !hit ? <NoteEditor pin={pin} pins={pins} edit={edit} notify={notify} /> :
            <Properties hit={hit} pin={pin} edit={edit} change={change} />}
        </fieldset>
        <footer>
          {message && <p role="status">{message}</p>}
          {invalid && !note && <p className="warning">{invalid} Edit the Note to rename it.</p>}
          <button className="primary w-full" disabled={busy || !!invalid} onClick={() => save(false)}>
            <Icon name="pin" />Save pin
          </button>
          <button className="write w-full" disabled={busy || !!invalid} onClick={() => save(true)}>Apply Direct Writeback</button>
        </footer>
      </section>
    </>}
  </>
}

/** Use an open shadow root so host CSS and the editor never style one another. */
export function PinpointHUD(props: PinpointHUDProps) {
  const [root, setRoot] = useState<ShadowRoot | null>(null)
  useLayoutEffect(() => {
    const host = document.createElement('div')
    host.dataset.pinpointHud = ''
    host.dataset.pinpointIgnore = ''
    document.body.append(host)
    setRoot(host.attachShadow({ mode: 'open' }))
    return () => host.remove()
  }, [])
  return root && createPortal(<Instruments {...props} />, root)
}
