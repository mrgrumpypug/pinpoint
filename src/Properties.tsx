import { useRef, useState, type CSSProperties } from 'react'
import { cameraBookmark, elementType, restoreCamera, type Hit, type ThreeHit } from '@pinpoint/bridge'
import type { Asset, PinRecord, PropertyDiff, Vec3 } from '@pinpoint/shared'
import { stage } from './connection'
import { Icon } from './icons'
import { clamp, updateAxis } from './model'
import { registerFont, type MeshMaterial } from './preview'

type Setter<T> = (value: T) => void
type Field<T> = { label: string, value: T, change: Setter<T> }

function numeric(value: string, fallback = 0) {
  const number = parseFloat(value)
  return Number.isFinite(number) ? number : fallback
}

function hex(rgb: string) {
  const channels = rgb.match(/\d+/g)
  return channels ? '#' + channels.slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join('') : '#000000'
}

function Scalar({ label, value, change, step = 1, unit, min = 0, max = 100000, axis }: Field<number> & {
  step?: number, unit?: string, min?: number | null, max?: number | null, axis?: string,
}) {
  const [typing, setTyping] = useState<string>()
  const display = Math.abs(value) < .001 ? value.toPrecision(3) : value.toFixed(3)
  return <label className="control">{!axis && label}
    <span className="number">
      {axis && <span className="axis">{axis}</span>}
      <input type="number" aria-label={label} step={step} min={min ?? undefined} max={max ?? undefined}
        value={typing ?? Number(display)} title={String(value) + (unit || '')}
        onBlur={() => setTyping(undefined)}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        onChange={e => {
          setTyping(e.target.value)
          if (Number.isFinite(e.target.valueAsNumber)) change(clamp(e.target.valueAsNumber, min ?? -Infinity, max ?? Infinity))
        }} />
      {unit && <span>{unit}</span>}
    </span>
  </label>
}

function Slider({ label, value, change, min = 0, max = 100 }: Field<number> & {min?: number, max?: number}) {
  return <label className="slider">
    <span>{label}</span>
    <input type="range" min={min} max={max} value={value} aria-label={label} aria-valuetext={Math.round(value) + '%'}
      style={{ '--progress': (value - min) * 100 / (max - min) + '%' } as CSSProperties}
      onChange={e => change(e.target.valueAsNumber)} />
    <output>{Math.round(value)}%</output>
  </label>
}

function ColorInput({ label, value, change }: Field<string>) {
  return <label className="color-control flex items-center justify-between">
    {label}
    <span className="flex items-center mono">
      {value.toUpperCase()}
      <input type="color" aria-label={label} value={value} onChange={e => change(e.target.value)} />
    </span>
  </label>
}

function Upload({ font, name, apply }: { font?: boolean, name?: string, apply: (asset: Asset, family?: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [active, setActive] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const label = font ? 'Upload font' : 'Replace image'
  const accept = font ? '.woff2,.ttf,.otf' : '.png,.jpg,.jpeg,.gif,.webp,.avif,.bmp'

  async function upload(file?: File) {
    if (!file || pending) return
    setError('')
    if (!accept.split(',').some(ext => file.name.toLowerCase().endsWith(ext))) {
      setError('Accepted formats: ' + accept.replaceAll(',', ', '))
      return
    }
    setPending(true)
    try {
      const asset = await stage(file)
      const family = font ? await registerFont(asset, await file.arrayBuffer()) : undefined
      apply(asset, family)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Upload failed.')
    } finally { setPending(false) }
  }
  return <div>
    <input hidden ref={input} type="file" aria-label={label} accept={accept}
      onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }} />
    <button className="upload w-full" data-active={active} disabled={pending} aria-label={label}
      onClick={() => input.current?.click()}
      onDragOver={e => { e.preventDefault(); setActive(true) }}
      onDragLeave={() => setActive(false)}
      onDrop={e => { e.preventDefault(); setActive(false); void upload(e.dataTransfer.files[0]) }}>
      <Icon name="upload" />
      {pending ? 'Staging…' : label}
      <small className="truncate">{name || 'or drop here'}</small>
    </button>
    {error && <p className="warning" role="alert">{error}</p>}
  </div>
}

export function TransformFields({ scale, rotation, change, adapter }: {
  scale: Vec3, rotation: Vec3, change: Setter<PropertyDiff>, adapter: 'threejs-3d' | 'blender-3d',
}) {
  const blender = adapter === 'blender-3d'
  function vector(kind: 'scale'|'rotation', values: Vec3) {
    const degrees = kind === 'rotation'
    const title = degrees ? 'Rotation' : 'Scale'
    return <div>
      <span className="label">{title}{degrees && ' (°)'}</span>
      <div className="fields triple">
        {values.map((v, i) => <Scalar key={i} label={title + ' ' + 'XYZ'[i]} axis={'XYZ'[i]}
          min={blender ? null : degrees ? -3600 : 0.001} max={blender ? null : 100000}
          step={degrees ? 1 : 0.05} value={degrees ? v * (180 / Math.PI) : v}
          change={n => change({ transform3d: { [kind]: updateAxis(kind, values, i, n) } })} />)}
      </div>
    </div>
  }
  return <>{vector('scale', scale)}{vector('rotation', rotation)}</>
}

function MeshControls({ hit, pin, edit, change }: {
  hit: ThreeHit, pin: PinRecord, edit: Setter<Partial<PinRecord>>, change: Setter<PropertyDiff>,
}) {
  const { mesh, context } = hit
  const mat: MeshMaterial = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  const diff = pin.propertyDiff.transform3d ?? {}
  const [captured, setCaptured] = useState(false)
  return <>
    <TransformFields adapter="threejs-3d" change={change} scale={diff.scale ?? mesh.scale.toArray()}
      rotation={diff.rotation ?? [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z]} />
    {mat.color && <ColorInput label="Material color" value={diff.color ?? '#' + mat.color.getHexString()}
      change={color => change({ transform3d: { color } })} />}
    {'wireframe' in mat && <label className="flex items-center justify-between">Wireframe
      <input type="checkbox" checked={diff.wireframe ?? mat.wireframe}
        onChange={e => change({ transform3d: { wireframe: e.target.checked } })} />
    </label>}
    <div className="fields">
      <button aria-label="Bookmark camera" onClick={() => {
        if (pin.target.kind === 'threejs-3d') edit({ target: { ...pin.target, cameraBookmark: cameraBookmark(context) } })
        setCaptured(true)
      }}><Icon name={captured ? 'check' : 'camera'} />{captured ? 'Captured' : 'Bookmark'}</button>
      <button onClick={() => {
        if (pin.target.kind === 'threejs-3d') restoreCamera(context, pin.target.cameraBookmark)
      }}>Restore view</button>
    </div>
    <small className="mono">XYZ {hit.target.worldPoint.map(v => v.toFixed(3)).join('  ')}</small>
  </>
}

export function Properties({ hit, pin, edit, change }: {
  hit: Hit, pin: PinRecord, edit: Setter<Partial<PinRecord>>, change: Setter<PropertyDiff>,
}) {
  if ('mesh' in hit) return <MeshControls hit={hit} pin={pin} edit={edit} change={change} />
  const el = hit.element
  const style = getComputedStyle(el)
  const type = elementType(el)
  const { typography: t = {}, media: m = {}, layout: l = {} } = pin.propertyDiff

  if (type === 'text') {
    const font = t.fontFamily ?? style.fontFamily.split(',')[0].replace(/["']/g, '').trim()
    const size = t.fontSize ?? numeric(style.fontSize)
    const weight = t.fontWeight ?? numeric(style.fontWeight, 400)
    const families = new Set([font, 'Instrument Sans', 'Inter', 'Arial', 'Georgia', 'Times New Roman', 'JetBrains Mono', 'Courier New'])
    const weights = [...new Set([100,200,300,400,500,600,700,800,900,weight])].sort((a,b) => a-b)
    const italic = (t.fontStyle ?? style.fontStyle) === 'italic'
    const caps = (t.textTransform ?? style.textTransform) === 'uppercase'
    return <>
      <label className="control">Font family
        <select value={font} onChange={e => change({ typography: { fontFamily: e.target.value, uploadedFont: undefined } })}>
          {[...families].map(f => <option key={f} value={f}>{t.uploadedFont && f === font ? t.uploadedFont.name : f}</option>)}
        </select>
      </label>
      <Upload font name={t.uploadedFont?.name} apply={(uploadedFont, fontFamily) => change({ typography: { uploadedFont, fontFamily } })} />
      <div className="fields">
        <Scalar label="Font size" value={size} unit="px" min={1} change={fontSize => change({ typography: { fontSize } })} />
        <label className="control">Weight
          <select value={weight} onChange={e => change({ typography: { fontWeight: +e.target.value } })}>
            {weights.map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        <Scalar label="Letter spacing" unit="px" value={t.letterSpacing ?? numeric(style.letterSpacing)} min={-100} step={0.1}
          change={letterSpacing => change({ typography: { letterSpacing } })} />
        <Scalar label="Line height" value={t.lineHeight ?? numeric(style.lineHeight, size * 1.2) / Math.max(size, 1)}
          min={0.1} step={0.05} change={lineHeight => change({ typography: { lineHeight } })} />
        <button aria-pressed={italic} onClick={() => change({ typography: { fontStyle: italic ? 'normal' : 'italic' } })}><i>Italic</i></button>
        <button aria-pressed={caps} onClick={() => change({ typography: { textTransform: caps ? 'none' : 'uppercase' } })}>Uppercase</button>
      </div>
      <ColorInput label="Text color" value={t.color ?? hex(style.color)} change={color => change({ typography: { color } })} />
    </>
  }

  if (type === 'media') {
    const [x, y] = m.objectPosition ?? style.objectPosition.split(' ').map(value => numeric(value, 50))
    return <>
      <Upload name={m.replacedSrc?.name} apply={replacedSrc => change({ media: { replacedSrc, src: el.getAttribute('src') ?? '' } })} />
      <label className="control">Fit mode
        <select value={m.objectFit ?? style.objectFit} onChange={e => change({ media: { objectFit: e.target.value === 'contain' ? 'contain' : 'cover' } })}>
          {!m.objectFit && !['cover','contain'].includes(style.objectFit) && <option disabled>{style.objectFit}</option>}
          <option value="cover">Cover</option><option value="contain">Contain</option>
        </select>
      </label>
      <Slider label="Zoom" min={10} max={300} value={(m.zoom ?? numeric(style.scale, 1)) * 100} change={v => change({ media: { zoom: v / 100 } })} />
      <Slider label="Focal X" value={x} change={v => change({ media: { objectPosition: [v, y] } })} />
      <Slider label="Focal Y" value={y} change={v => change({ media: { objectPosition: [x, v] } })} />
      <Slider label="Opacity" value={(m.opacity ?? +style.opacity) * 100} change={v => change({ media: { opacity: v / 100 } })} />
      <Scalar label="Border radius" value={m.borderRadius ?? numeric(style.borderRadius)} unit="px"
        change={borderRadius => change({ media: { borderRadius } })} />
    </>
  }

  return <>
    <div className="fields">
      <Scalar label="Padding" unit="px" value={l.padding ?? numeric(style.paddingTop)} change={padding => change({ layout: { padding } })} />
      <Scalar label="Margin" unit="px" min={-10000} value={l.margin ?? numeric(style.marginTop)} change={margin => change({ layout: { margin } })} />
      <Scalar label="Gap" unit="px" value={l.gap ?? numeric(style.gap)} change={gap => change({ layout: { gap } })} />
      <Scalar label="Border radius" unit="px" value={l.borderRadius ?? numeric(style.borderRadius)}
        change={borderRadius => change({ layout: { borderRadius } })} />
    </div>
    <ColorInput label="Background color" value={l.backgroundColor ?? hex(style.backgroundColor)}
      change={backgroundColor => change({ layout: { backgroundColor } })} />
  </>
}
