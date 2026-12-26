import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { PinRecord } from '@pinpoint/shared'
import { PinpointHUD } from '../src'
import { buildLens } from './lens'
import plate from './plate.svg'
import './paper.css'

function LensView() {
  const ref = useRef<HTMLCanvasElement>(null)
  const model = useRef<ReturnType<typeof buildLens> | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    try {
      model.current = buildLens(ref.current!)
    } catch (error) {
      console.error('Unable to render the interactive lens', error)
      setUnavailable(true)
    }
    return () => model.current?.dispose()
  }, [])
  return <section className="viewer" data-source="playground/lens.ts" aria-label="Interactive lens">
    <canvas id="lens" ref={ref} aria-label="Helix 50 lens assembly" />
    {unavailable && <p className="no-gl">Enable WebGL 2 to inspect the 3D assembly.</p>}
    <div className="view-caption mono" data-pinpoint-ignore="">
      <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none">
        <path d="m8 1 6 3.5v7L8 15l-6-3.5v-7zM2 4.5 8 8l6-3.5M8 8v7"/>
      </svg> 3D Assembly
    </div>
    <div className="viewer-bottom" data-pinpoint-ignore="">
      <span className="drag-hint">
        <svg width="22" height="18" viewBox="0 0 22 18" fill="none" stroke="currentColor" strokeWidth="1.25">
          <path d="M7 4C-1 5 0 13 11 13S25 5 14 4M14 1l-3 3 3 3"/><circle cx="11" cy="8" r="1" />
        </svg> Drag to orbit
      </span>
      <div className="camera-controls">
        <button aria-label="Zoom out" onClick={()=>model.current?.zoom(1.13)}>−</button>
        <button aria-label="Zoom in" onClick={()=>model.current?.zoom(1/1.13)}>+</button>
        <button aria-label="Reset camera" title="Reset camera" onClick={()=>model.current?.reset()}>
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none" strokeWidth="1.4">
            <path d="M3 6a5.5 5.5 0 1 1 0 5M3 2v4h4"/>
          </svg>
        </button>
      </div>
    </div>
  </section>
}

function Specimen() {
  return <article id="specimen" data-source="playground/main.tsx">
    <section className="description">
      <div className="eyebrow mono"><i/> Optical series &nbsp; / &nbsp; 01</div>
      <h1 id="hero-title">Helix 50</h1>
      <p id="hero-copy">A manual-focus prime lens with a machined aluminium body, a knurled focus ring and a nine-blade aperture.</p>
      <dl id="specs">
        <div><dt>Focal length</dt><dd>50 mm</dd></div>
        <div><dt>Max. aperture</dt><dd>ƒ / 1.8</dd></div>
        <div><dt>Filter thread</dt><dd>Ø 67 mm</dd></div>
      </dl>
    </section>
    <LensView />
  </article>
}

function Preview({ selection, pins }: { selection: PinRecord | null, pins: PinRecord[] }) {
  const [chosen, setChosen] = useState('')
  const [copy, setCopy] = useState('Copy JSON')
  const record = selection ?? pins.find(p=>p.id === chosen) ?? pins.at(-1)
  const text = JSON.stringify(record ?? [], null, 2)
  async function copyRecord() {
    try {
      await navigator.clipboard.writeText(text)
      setCopy('Copied')
    } catch { setCopy('Copy failed') }
    setTimeout(()=>setCopy('Copy JSON'), 1600)
  }
  return <section className="output" data-pinpoint-ignore="">
    <div className="section-title">
      <h2>MCP preview</h2>
      <button onClick={copyRecord} disabled={!record}>{copy}</button>
    </div>
    <div className="terminal">
      <div className="resource">
        <span className="mono">{selection ? 'Selection' : 'pinpoint://pins'}</span>
        {selection || !pins.length
          ? <span className="mono">{selection ? '@'+selection.slug : '0 records'}</span>
          : <select aria-label="Preview saved pin" value={record?.id} onChange={e=>setChosen(e.target.value)}>
            {pins.map(pin => <option key={pin.id} value={pin.id}>@{pin.slug}</option>)}
          </select>}
      </div>
      <pre id="record-json" tabIndex={0}>{text}</pre>
      {!record && <div className="empty">Select a heading, image or mesh to see its live record here.</div>}
    </div>
  </section>
}

function Playground() {
  const [pins, setPins] = useState<PinRecord[]>([])
  const [selection, setSelection] = useState<PinRecord | null>(null)
  return <>
    <PinpointHUD onPinsChange={setPins} onSelectionChange={setSelection}/>
    <main className="paper">
      <header className="masthead" data-pinpoint-ignore="">
        <div>Playground <span className="mono">v0.1</span></div>
        <p>Choose <strong>Inspect</strong> to edit a part. Right-click to leave a pin.</p>
      </header>
      <Specimen />
      <div className="samples">
        <section className="media" data-source="playground/main.tsx">
          <div className="section-title"><h2>Optical study</h2><span className="mono">Plate 01 / Image</span></div>
          <div className="image-window"><img id="plate" alt="Nine-blade aperture, technical print" src={plate} /></div>
        </section>
        <Preview pins={pins} selection={selection} />
      </div>
      <footer data-pinpoint-ignore="">
        <span>Pinpoint · Local workspace</span>
        <span>Apply Direct Writeback saves a patch in <code>.pinpoint/patches/</code></span>
      </footer>
    </main>
  </>
}
createRoot(document.getElementById('root')!).render(<Playground />)
