import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { anchor, isPageTarget, resolveHit } from '@pinpoint/bridge'
import { COLORS, type PinRecord } from '@pinpoint/shared'
import { Icon } from './icons'
import { adapterNames, filterPins, slugError, targetLabel } from './model'

type PinsProps = { pins: PinRecord[], open(pin: PinRecord, fromKeyboard?: boolean): void }

export function StickyNoteLayer({ pins: workspacePins, open }: PinsProps) {
  const pins = useMemo(() => workspacePins.filter(pin => isPageTarget(pin.target)), [workspacePins])
  const refs = useRef(new Map<string, HTMLButtonElement>())
  useEffect(() => {
    if (!pins.length) return
    const entries = pins.map(pin => ({ pin, hit: resolveHit(pin.target) }))
    let frame = 0
    let retry = 0
    function tick(now: number) {
      const collisions = new Map<string, number>()
      for (const entry of entries) {
        const badge = refs.current.get(entry.pin.id)
        if (!badge) continue
        if (entry.hit && (!entry.hit.element.isConnected ||
            ('mesh' in entry.hit && entry.hit.context !== window.__PINPOINT_THREE__))) entry.hit = null
        if (!entry.hit && now >= retry) entry.hit = resolveHit(entry.pin.target)
        const point = entry.hit && anchor(entry.hit)
        const hidden = !point || point.y < 52 || point.y > innerHeight || point.x < 0 || point.x > innerWidth + 1
        if (badge.hidden !== hidden) badge.hidden = hidden
        if (!point || badge.hidden) continue
        const key = Math.round(point.x) + '/' + Math.round(point.y)
        const index = collisions.get(key) ?? 0
        collisions.set(key, index + 1)
        const columns = Math.max(1, Math.floor(point.x / 25))
        const left = Math.max(0, Math.min(point.x - 10, innerWidth - 26) - (index % columns) * 25)
        const top = Math.max(54, point.y - 14) + Math.floor(index / columns) * 25
        const transform = 'translate3d(' + left + 'px, ' + top + 'px, 0)'
        if (badge.style.transform !== transform) badge.style.transform = transform
      }
      if (now >= retry) retry = now + 500
      frame = requestAnimationFrame(tick)
    }
    tick(performance.now())
    return () => cancelAnimationFrame(frame)
  }, [pins])
  return <>{pins.map((pin, index) => <button key={pin.id} ref={button => {
    if (button) refs.current.set(pin.id, button)
    else refs.current.delete(pin.id)
  }}
    hidden className="badge" style={{ backgroundColor: COLORS[pin.color] }}
    data-pin-slug={pin.slug} data-color={pin.color} aria-label={'Open @' + pin.slug}
    title={'@' + pin.slug + (pin.comment ? ' · ' + pin.comment : '')}
    onClick={event => open(pin, event.detail === 0)}>
    {pin.status === 'resolved' ? <Icon name="check" size={14} /> : index + 1}
  </button>)}</>
}

export function PinList({ pins, open }: PinsProps) {
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const rows = useRef<HTMLDivElement>(null)
  const searchable = pins.length > 5
  const matches = useMemo(() => searchable ? filterPins(pins, query) : pins, [pins, query, searchable])

  useLayoutEffect(() => {
    const first = search.current ?? rows.current?.querySelector('button')
    first?.focus({ preventScroll: true })
  }, [])
  function clearSearch() {
    setQuery('')
    if (rows.current) rows.current.scrollTop = 0
    search.current?.focus()
  }
  function navigate(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'Escape' && searchable && query) {
      event.preventDefault()
      event.stopPropagation()
      clearSearch()
    } else if (event.key === 'Enter' && event.target === search.current && matches[0]) {
      event.preventDefault()
      open(matches[0], true)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const buttons = Array.from(rows.current?.querySelectorAll('button') ?? [])
      if (!buttons.length) return
      event.preventDefault()
      event.stopPropagation()
      const index = buttons.findIndex(button => button === event.target)
      const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? buttons.length - 1 : index - 1
      const destination = buttons[next] ?? search.current ?? (next < 0 ? buttons.at(-1) : buttons[0])
      destination?.focus()
    }
  }
  return <section className="panel list" aria-label="Workspace pins" onKeyDown={navigate}>
    <div className="list-heading flex items-center">
      <Icon name="pin" /><strong>Workspace pins</strong>
      {searchable && <output aria-label="Matching pins">{matches.length} / {pins.length}</output>}
    </div>
    {searchable && <div className="mention search flex items-center">
      <Icon name="search" />
      <input ref={search} type="search" aria-label="Search pins" placeholder="Search @name, #tag or notes"
        aria-description="Use arrows to browse results. Enter opens the first match. Escape clears the search."
        spellCheck={false} value={query} onChange={event => {
          setQuery(event.target.value)
          if (rows.current) rows.current.scrollTop = 0
        }} />
      {query && <button aria-label="Clear search" title="Clear search (Esc)" onClick={clearSearch}><Icon name="close" /></button>}
    </div>}
    <div ref={rows} className="pin-rows">
      {!pins.length && <p>Right-click an element or a mesh to create your first note.</p>}
      {!!pins.length && !matches.length && <p>No matching pins</p>}
      {matches.map(pin => <button className="row" key={pin.id} onClick={event => open(pin, event.detail === 0)}
        aria-label={'@' + pin.slug} data-adapter={pin.target.kind} data-color={pin.color}
        aria-description={[adapterNames[pin.target.kind], targetLabel(pin.target), pin.status].join(' · ')}>
        <span className="dot" style={{ background: COLORS[pin.color] }} />
        <span className="list-label">
          <span className="truncate mono" title={'@' + pin.slug}>@{pin.slug}</span>
          <small className="truncate" title={targetLabel(pin.target)}>{adapterNames[pin.target.kind]} · {targetLabel(pin.target)}</small>
        </span>
        <small>{pin.status}</small>
        <Icon name="next" size={13} />
      </button>)}
    </div>
  </section>
}

const TAGS = ['typography', 'layout', 'asset-swap', 'bug', '3d']
const NATIVE_TAGS = {
  'windows-uia': ['uia', 'layout', 'accessibility', 'bug'],
  'blender-3d': ['blender', '3d', 'material', 'bug'],
}
export function NoteEditor({ pin, pins, edit, notify }: {
  pin: PinRecord, pins: PinRecord[], edit(change: Partial<PinRecord>): void, notify(message: string): void,
}) {
  const invalid = slugError(pin, pins)
  const tags = isPageTarget(pin.target) ? TAGS : NATIVE_TAGS[pin.target.kind]
  async function copy() {
    try {
      await navigator.clipboard.writeText('@' + pin.slug)
      notify('Copied @' + pin.slug)
    } catch { notify('Clipboard unavailable. Select @' + pin.slug + ' to copy.') }
  }
  return <>
    <div>
      <span className="label">Mention</span>
      <div className="mention flex items-center">
        <span className="mono">@</span>
        <input aria-label="Slug" value={pin.slug} spellCheck={false} aria-invalid={!!invalid}
          onChange={event => edit({ slug: event.target.value.replace(/^@/, '').toLowerCase() })} />
        <button aria-label="Copy mention" title="Copy mention" disabled={!!invalid} onClick={copy}><Icon name="copy" /></button>
      </div>
      {invalid && <p className="warning" role="alert">{invalid}</p>}
    </div>
    <div className="colors flex items-center justify-between">
      <span>Pin color</span>
      <div className="flex items-center">
        {Object.entries(COLORS).map(([name, value]) => <button key={name}
          aria-label={name} title={name} aria-pressed={pin.color === name} style={{ backgroundColor: value }}
          onClick={() => edit({ color: name as PinRecord['color'] })}>
          {pin.color === name && <Icon name="check" size={14} />}
        </button>)}
      </div>
    </div>
    <div>
      <span className="label">Tags</span>
      <div className="tags flex flex-wrap">
        {[...new Set([...tags, ...pin.tags])].map(tag => {
          const active = pin.tags.includes(tag)
          return <button key={tag} aria-pressed={active} title={'#' + tag}
            onClick={() => edit({ tags: active ? pin.tags.filter(v => v !== tag) : [...pin.tags, tag] })}>
            <span className="truncate">#{tag}</span>
          </button>
        })}
      </div>
    </div>
    <label className="control">Comment
      <textarea aria-label="Comment" rows={3} value={pin.comment} placeholder="Describe the change…"
        onChange={e => edit({ comment: e.target.value })} />
    </label>
  </>
}
