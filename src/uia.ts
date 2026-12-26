import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { UiaCapture, UiaLocation } from '@pinpoint/shared'

// An injected script may be running inside a different Tauri application.
// Only the Pinpoint desktop frontend should talk to the native UIA adapter.
export function hasWindowsAdapter() {
  return import.meta.env?.MODE !== 'inject' && isTauri() && /Windows/i.test(navigator.userAgent)
}

export function subscribeToUia(receive: (capture: UiaCapture) => void) {
  if (!hasWindowsAdapter()) return
  let active = true
  const ready = listen('pinpoint-uia', event => {
    if (!active) return
    const result = UiaCapture.safeParse(event.payload)
    receive(result.success ? result.data : { error: 'Invalid control data. Try capturing the control again.' })
  }).catch(() => {
    if (active) receive({ error: 'Windows capture is unavailable. Restart Pinpoint desktop to reconnect.' })
  })
  return () => {
    active = false
    // The effect can unmount while registration is still in flight.
    void ready.then(stop => stop?.()).catch(() => { /* The native window has closed. */ })
  }
}

export async function locateControl(slug: string): Promise<UiaLocation> {
  if (!hasWindowsAdapter()) throw new Error('Open Pinpoint desktop on Windows to locate this control.')
  return UiaLocation.parse(await invoke('locate_uia', { slug }))
}
