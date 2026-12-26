import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  connectInspector, elementType, hitRect, isPageTarget, resolveHit, type Hit, type OverlayLayer,
} from '@pinpoint/bridge'
import type { PinRecord, PropertyDiff, UiaCapture } from '@pinpoint/shared'
import { persist, useConnection, writeback } from './connection'
import { Icon, Mark } from './icons'
import { adapterNames, editorPosition, freshPin, slugError, targetLabel, uiaDraft, type Position } from './model'
import { NativeProperties } from './NativeProperties'
import { hasWindowsAdapter, subscribeToUia } from './uia'
import { disposeFonts, PreviewHistory, previewFor, registerFont } from './preview'
import { Properties } from './Properties'
import { readoutPosition, SelectionBox, useBounds } from './SelectionBox'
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

function viewport() {
  return { width: innerWidth, height: innerHeight }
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
  const [captureError, setCaptureError] = useState('')
  const [size, setSize] = useState({ width: 308, height: 460 })
  const [view, setView] = useState(viewport)
  const [collapsed, setCollapsed] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const pinsButton = useRef<HTMLButtonElement>(null)
  const keyboardPin = useRef(false)
  const [offset, setOffset] = useState<Position>()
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
    if (list || keyboardPin.current) pinsButton.current?.focus({ preventScroll: true })
    keyboardPin.current = false
    setList(false)
    select(null)
    setOffset(undefined)
    setCollapsed(false)
    setDragging(false)
    notify('')
    setCaptureError('')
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

  function open(hit: Hit | null, note: boolean, pin: PinRecord, saved: boolean) {
    if (busy) return
    dismiss()
    const preview = hit && previewFor(hit)
    setNote(note)
    select({ hit, pin, preview, original: pin, saved })
    const font = pin.propertyDiff.typography?.uploadedFont
    if (font) void registerFont(font).catch(() => notify('The staged font is unavailable.'))
    // Pointer locks come from connectInspector. Reopening an existing pin
    // bypasses that path and must identify the target before its geometry.
    if (saved && hit) layer?.receive({ type: 'lock', target: hit.target, rect: hitRect(hit) })
    else if (!isPageTarget(pin.target)) layer?.receive({ type: 'lock', target: pin.target, rect: pin.geometry.before })
  }
  function openSaved(record: PinRecord, fromKeyboard = false) {
    if (busy) return
    open(resolveHit(record.target), true, record, true)
    keyboardPin.current = fromKeyboard
  }
  function openPage(hit: Hit, note: boolean) { open(hit, note, freshPin(hit, pins), false) }
  function captureWindows(capture: UiaCapture) {
    if ('error' in capture) {
      setCaptureError(capture.error)
    } else if (busy || (session && session.pin !== session.original)) {
      setCaptureError('Save or close your current edits, then capture the control again.')
    } else {
      open(null, true, uiaDraft(capture.target, capture.geometry, pins), false)
    }
  }

  const handlers = useRef({ inspecting, openPage, captureWindows, shortcut, toggle, dismiss, busy })
  handlers.current = { inspecting, openPage, captureWindows, shortcut, toggle, dismiss, busy }
  useEffect(() => subscribeToUia(capture => handlers.current.captureWindows(capture)), [])
  useEffect(() => {
    const detach = connectInspector({
      inspecting: () => handlers.current.inspecting,
      onHover: setHover,
      onLock: (hit, note) => handlers.current.openPage(hit, note),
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
      if (active.pin === active.original) return { ...active, original: record, pin: record }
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
    if (keyboardPin.current) element.querySelector<HTMLInputElement>('input[aria-label="Slug"]')?.focus({ preventScroll: true })
    const resize = () => {
      setSize({ width: element.offsetWidth, height: element.offsetHeight })
      setView(viewport())
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      observer.disconnect()
    }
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

  const native = pin && !isPageTarget(pin.target) ? pin.target : null
  const title = native ? adapterNames[native.kind]
    : hit && ('mesh' in hit ? '3D Mesh' : { text: 'Typography', layout: 'Layout', media: 'Media' }[elementType(hit.element)])
  const label = pin && targetLabel(pin.target)
  const hoverLabel = hover && targetLabel(hover.target)
  const invalid = pin && slugError(pin, pins)
  const panelPosition = editorPosition(box, size, view, offset)
  return <>
    <style>{css}</style>
    <div className="bar flex items-center" role="group" aria-label="Pinpoint controls">
      <div className="brand flex items-center"><Mark />Pinpoint</div>
      <span className="divider" />
      <button className="inspect" aria-label="Inspect" aria-keyshortcuts="Alt+Shift+P" aria-pressed={inspecting}
        title="Inspect an element or mesh (Alt+Shift+P)" onClick={toggle} disabled={busy}>
        <Icon name="inspect" size={17} />Inspect
      </button>
      <button ref={pinsButton} className="pin-menu" aria-label="Pins" aria-expanded={list} aria-pressed={list} title="Workspace pins"
        onClick={() => { dismiss(); setList(!list) }} disabled={busy}>
        <Icon name="pin" size={17} />Pins <span className="counter mono">{pins.length}</span>
      </button>
      <span className="hint truncate">{inspecting ? 'Click to lock · Esc to cancel' : ''}</span>
      {hasWindowsAdapter() && <span className="native-shortcut" title="Point at a Windows control and press Alt+Shift+U to draft a pin">
        Windows UIA <kbd>Alt</kbd><kbd>Shift</kbd><kbd>U</kbd>
      </span>}
      <span className="status flex items-center" role="status" title={online ? 'Connected to the local workspace' : 'Waiting for the local daemon'}>
        <span className="dot" data-online={online} />{online ? 'Local' : 'Offline'}
      </span>
      <span className="divider" />
      <button className="keys" title="Toggle inspection" aria-label="Toggle inspection" disabled={busy} onClick={toggle}>
        <kbd>Alt</kbd><kbd>Shift</kbd><kbd>P</kbd>
      </button>
    </div>
    {captureError && <div className="panel capture-error" role="alert">
      <div><strong>Windows UIA</strong><p>{captureError}</p></div>
      <button aria-label="Dismiss capture error" onClick={() => setCaptureError('')}><Icon name="close" /></button>
    </div>}
    {list && <PinList pins={pins} open={openSaved} />}
    {!inspecting && <StickyNoteLayer pins={pins} open={openSaved} />}
    {hoverBox && inspecting && <>
      <div className="outline hover" style={{
        left: hoverBox.x, top: hoverBox.y, width: hoverBox.width, height: hoverBox.height,
      }} />
      <span className="hover-label mono truncate" style={readoutPosition(hoverBox)}>{hoverLabel}</span>
    </>}
    {pin && session && <>
      {box && hit && <SelectionBox box={box} geometry={pin.geometry} mesh={'mesh' in hit}
        change={geometry => edit({ geometry })} onNote={() => { setNote(true); setCollapsed(false) }} onDrag={setDragging} />}
      <section ref={panel} key={pin.id} aria-label="Pin editor" className="panel editor"
        data-collapsed={collapsed} aria-busy={busy}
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
          <Icon name="grip" size={14} />
          <strong>{title ?? 'Detached'}</strong>
          <small className="mono truncate" title={label}>{label}</small>
          <button title="Reset unsaved changes" aria-label="Reset changes" disabled={busy} onClick={reset}><Icon name="undo" /></button>
          <button title={collapsed ? 'Expand editor' : 'Collapse editor'} aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand editor' : 'Collapse editor'} onClick={() => setCollapsed(!collapsed)}>
            <Icon name={collapsed ? 'expand' : 'hide'} />
          </button>
          <button aria-label="Close" title="Close (Esc)" disabled={busy} onClick={dismiss}><Icon name="close" /></button>
        </header>
        <div className="tabs flex" hidden={collapsed}>
          <button aria-pressed={!note} disabled={!hit && !native} onClick={() => setNote(false)}><Icon name="adjust" />Properties</button>
          <button aria-pressed={note} onClick={() => setNote(true)}><Icon name="notes" />Note</button>
        </div>
        <div className="panel-body" key={note ? 'note' : 'properties'} hidden={collapsed}>
          <fieldset className="controls flex flex-col" disabled={busy}>
            {!hit && !native && <p className="warning">Target unavailable on this page.</p>}
            {note && native && <div className="native-source">
              <span className="truncate mono">{native.kind === 'windows-uia' ? native.executable : native.sceneName}</span>
              <span>{session.saved ? pin.status : 'Unsaved draft'}</span>
            </div>}
            {note ? <NoteEditor pin={pin} pins={pins} edit={edit} notify={notify} />
              : native ? <NativeProperties target={native} transform={pin.propertyDiff.transform3d}
                propose={transform3d => edit({ propertyDiff: transform3d ? { transform3d } : {} })}
                savedSlug={session.saved ? session.original.slug : undefined} />
              : hit && <Properties hit={hit} pin={pin} edit={edit} change={change} />}
          </fieldset>
        </div>
        <footer hidden={collapsed}>
          {message && <p role="status">{message}</p>}
          {invalid && !note && <p className="warning">{invalid} Edit the Note to rename it.</p>}
          <button className="primary w-full" disabled={busy || !!invalid} onClick={() => save(false)}>
            <Icon name="pin" />{busy ? 'Saving…' : 'Save pin'}
          </button>
          <button className="write w-full" disabled={busy || !!invalid} onClick={() => save(true)}
            title={native ? 'Save this pin and write a JSON patch to .pinpoint/patches/' : undefined}>
            <Icon name="export" size={15} />{native ? 'Export JSON' : 'Apply Direct Writeback'}
          </button>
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
