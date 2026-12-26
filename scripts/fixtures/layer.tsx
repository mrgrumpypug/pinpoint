import { createRoot } from 'react-dom/client'
import type { AdapterMessage, OverlayLayer } from '@pinpoint/shared'
import { PinpointHUD } from '../../src'

// A disposable observer proves the public seam without loading a second UI.
const messages: AdapterMessage[] = []
let disposed = false
const layer: OverlayLayer = {
  receive(message) { messages.push(structuredClone(message)) },
  dispose() { disposed = true },
}

const root = createRoot(document.querySelector('#mount')!)
root.render(<PinpointHUD layer={layer} />)
Object.assign(window, {
  observer: { messages, isDisposed: () => disposed, stop: () => root.unmount() },
})
