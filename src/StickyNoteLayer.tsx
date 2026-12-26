import { useEffect, useRef } from 'react'
import { anchor, resolveHit } from '@pinpoint/bridge'
import { COLORS, type PinRecord } from '@pinpoint/shared'
import { Icon } from './icons'
import { slugError } from './model'

type PinsProps = { pins: PinRecord[], open(pin: PinRecord): void }

export function StickyNoteLayer({ pins, open }: PinsProps) {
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
    onClick={() => open(pin)}>
    {pin.status === 'resolved' ? <Icon name="check" size={14} /> : index + 1}
  </button>)}</>
}

export function PinList({ pins, open }: PinsProps) {
  return <section className="panel list" aria-label="Workspace pins">
    <strong>Workspace pins</strong>
    {!pins.length && <p>Right-click an element or a mesh to create your first note.</p>}
    {pins.map(pin => <button className="row" key={pin.id} onClick={() => open(pin)}>
      <span className="dot" style={{ background: COLORS[pin.color] }} />
      <span className="truncate mono">@{pin.slug}</span>
      <small>{pin.status}</small>
    </button>)}
  </section>
}

const TAGS = ['typography', 'layout', 'asset-swap', 'bug', '3d']
export function NoteEditor({ pin, pins, edit, notify }: {
  pin: PinRecord, pins: PinRecord[], edit(change: Partial<PinRecord>): void, notify(message: string): void,
}) {
  const invalid = slugError(pin, pins)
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
          aria-label={name} title={name} aria-pressed={pin.color === name} style={{ background: value }}
          onClick={() => edit({ color: name as PinRecord['color'] })}>
          {pin.color === name && <Icon name="check" size={14} />}
        </button>)}
      </div>
    </div>
    <div>
      <span className="label">Tags</span>
      <div className="tags flex flex-wrap">
        {[...new Set([...TAGS, ...pin.tags])].map(tag => {
          const active = pin.tags.includes(tag)
          return <button key={tag} aria-pressed={active}
            onClick={() => edit({ tags: active ? pin.tags.filter(v => v !== tag) : [...pin.tags, tag] })}>#{tag}</button>
        })}
      </div>
    </div>
    <label className="control">Comment
      <textarea rows={3} value={pin.comment} placeholder="Describe the change…"
        onChange={e => edit({ comment: e.target.value })} />
    </label>
  </>
}
