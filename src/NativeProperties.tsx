import { useState } from 'react'
import type { BlenderTarget, Rect, Transform3d, UiaLocation, WindowsUiaTarget } from '@pinpoint/shared'
import { Icon } from './icons'
import { display } from './model'
import { TransformFields } from './Properties'
import { hasWindowsAdapter, locateControl } from './uia'

type Props = {
  target: WindowsUiaTarget | BlenderTarget
  savedSlug?: string
  transform?: Transform3d
  propose(transform?: Transform3d): void
}

function coordinates(position: number[]) {
  return position.map(n => Number(n.toFixed(4))).join(', ')
}

function bounds(rect: Rect) {
  return [rect.x, rect.y].map(display).join(', ') + ' · ' + [rect.width, rect.height].map(display).join(' × ')
}

function LocateControl({ savedSlug }: { savedSlug?: string }) {
  const [result, setResult] = useState<UiaLocation>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function locate() {
    if (!savedSlug || pending) return
    setPending(true)
    setError('')
    setResult(undefined)
    try {
      setResult(await locateControl(savedSlug))
    } catch (reason) {
      setError(typeof reason === 'string' ? reason : 'Could not check the control. Try again.')
    } finally { setPending(false) }
  }
  if (!hasWindowsAdapter()) return <p>Use Pinpoint desktop on Windows to locate this control.</p>
  if (!savedSlug) return <p>Save the pin to locate this control later.</p>
  return <>
    <button onClick={locate} disabled={pending}>
      <Icon name="inspect" />{pending ? 'Locating…' : 'Locate control'}
    </button>
    {error && <p className="warning" role="alert">{error}</p>}
    {result && <p className="location" role="status" data-location={result.state}>
      {result.state === 'detached' ? <>
        <strong>Detached</strong> {result.reason || 'The original control is unavailable.'}
      </> : <>
        <strong>Attached</strong> {result.dpi} DPI
        <span className="mono">{bounds(result.bounds)} px</span>
      </>}
    </p>}
  </>
}

function WindowsProperties({ target, savedSlug }: { target: WindowsUiaTarget, savedSlug?: string }) {
  const leaf = target.path[target.path.length - 1]
  return <>
    <LocateControl key={savedSlug} savedSlug={savedSlug} />
    <dl className="metadata">
      <dt>Application</dt><dd>{target.executable}</dd>
      <dt>Name</dt><dd>{leaf.name || '—'}</dd>
      <dt>Automation ID</dt><dd>{leaf.automationId || '—'}</dd>
      <dt>Class</dt><dd>{leaf.className || '—'}</dd>
      <dt>Control type</dt><dd>{leaf.controlType}</dd>
      <dt>Screen px</dt><dd>{bounds(target.physicalBounds)}</dd>
      <dt>Capture DPI</dt><dd>{target.dpi}</dd>
    </dl>
    <details className="native-details">
      <summary>Control path · {target.path.length} {target.path.length === 1 ? 'node' : 'nodes'}</summary>
      <ol className="mono">
        {target.path.map((node, index) => <li key={index}>
          {node.automationId || node.name || node.className || node.controlType} [{node.index}]
        </li>)}
      </ol>
      <dl className="metadata">
        <dt>Process ID</dt><dd>{target.processId}</dd>
        <dt>Window</dt><dd>{target.windowClass} · {target.windowHandle}</dd>
        <dt>Runtime ID</dt><dd>{target.runtimeId.join(', ') || '—'}</dd>
      </dl>
    </details>
  </>
}

function BlenderProperties({ target, transform, propose }: Props & { target: BlenderTarget }) {
  const { viewBookmark: view, objectTransform: original } = target
  return <>
    {original && <>
      <div className="proposal flex items-center justify-between">
        <strong>Proposed transform</strong>
        {(transform?.scale || transform?.rotation) &&
          <button onClick={() => propose()} title="Restore the captured values">Clear proposal</button>}
      </div>
      <TransformFields adapter="blender-3d" scale={transform?.scale ?? original.scale}
        rotation={transform?.rotation ?? original.rotation}
        change={({ transform3d }) => propose({ ...transform, ...transform3d })} />
      <p className="instructions">Save the pin. In Blender, choose <strong>Refresh</strong> to review it,
        then <strong>Apply transform</strong> to update the object.</p>
    </>}
    <dl className="metadata">
      <dt>Scene</dt><dd>{target.sceneName}</dd>
      <dt>Object</dt><dd>{target.objectPath}</dd>
      <dt>Mesh</dt><dd>{target.meshName}</dd>
      <dt>Face</dt><dd>{target.faceIndex}</dd>
      <dt>World XYZ</dt><dd title={target.worldPoint.join(', ')}>{coordinates(target.worldPoint)}</dd>
      <dt>Local XYZ</dt><dd title={target.localPoint.join(', ')}>{coordinates(target.localPoint)}</dd>
      <dt>Normal</dt><dd title={target.normal.join(', ')}>{coordinates(target.normal)}</dd>
    </dl>
    <details className="native-details">
      <summary>View bookmark · {view.perspective}</summary>
      <dl className="metadata">
        <dt>Location</dt><dd>{coordinates(view.location)}</dd>
        <dt>Rotation WXYZ</dt><dd>{coordinates(view.rotation)}</dd>
        <dt>Distance</dt><dd>{view.distance}</dd>
        <dt>Lens</dt><dd>{view.lens} mm</dd>
        <dt>Scene ID</dt><dd>{target.sceneId}</dd>
        <dt>Object ID</dt><dd>{target.objectId}</dd>
      </dl>
    </details>
    {!original && <p>Read-only snapshot. Open the Pinpoint panel in Blender to restore this view.</p>}
  </>
}

export function NativeProperties({ target, savedSlug, transform, propose }: Props) {
  return target.kind === 'windows-uia'
    ? <WindowsProperties target={target} savedSlug={savedSlug} />
    : <BlenderProperties target={target} transform={transform} propose={propose} />
}
