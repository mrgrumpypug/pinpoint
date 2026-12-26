import { createRoot } from 'react-dom/client'
import { PinpointHUD } from './src'

let stop: (() => void) | undefined

/** A classic local script has no dependencies on the target app's framework. */
export function mount() {
  if (stop || document.querySelector('[data-pinpoint-hud]')) return
  const container = document.createElement('div')
  container.dataset.pinpointIgnore = ''
  document.body.append(container)
  const root = createRoot(container)
  root.render(<PinpointHUD />)
  stop = () => {
    root.unmount()
    container.remove()
  }
}

export function unmount() {
  document.removeEventListener('DOMContentLoaded', mount)
  stop?.()
  stop = undefined
}

if (document.body) mount()
else document.addEventListener('DOMContentLoaded', mount, { once: true })
