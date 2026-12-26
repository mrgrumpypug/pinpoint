import { useEffect, useRef, useState } from 'react'
import { Asset, DAEMON_URL, DaemonMessage, PinRecord, Pins, WS_URL } from '@pinpoint/shared'

async function request(path: string, init?: RequestInit) {
  let response
  try {
    response = await fetch(DAEMON_URL + path, { signal: AbortSignal.timeout(15000), ...init })
  } catch {
    throw new Error('Cannot reach the local daemon. Start Pinpoint and retry.')
  }
  if (!response.ok) {
    const text = await response.text()
    throw new Error(text.slice(0, 180) || 'Local request failed (' + response.status + ').')
  }
  return response.json()
}

export async function stage(file: File) {
  return Asset.parse(await request('/assets/' + encodeURIComponent(file.name), {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
  }))
}

export async function writeback(slug: string): Promise<string> {
  const result = await request('/pins/' + encodeURIComponent(slug) + '/writeback', { method: 'POST' })
  return result.path
}

export async function persist(pin: PinRecord) {
  return PinRecord.parse(await request('/pins', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(PinRecord.parse(pin)),
  }))
}

export function useConnection(toggle: () => void) {
  const [pins, setPins] = useState<PinRecord[]>([])
  const [online, setOnline] = useState(false)
  const latest = useRef(toggle)
  latest.current = toggle

  useEffect(() => {
    let closed = false
    let retry: number
    let socket: WebSocket
    function connect() {
      const ws = new WebSocket(WS_URL)
      socket = ws
      let received = false
      ws.onopen = async () => {
        try {
          const snapshot = Pins.parse(await request('/pins'))
          if (closed || ws.readyState !== WebSocket.OPEN) return
          if (!received) setPins(snapshot)
          setOnline(true)
        } catch { ws.close() }
      }
      ws.onmessage = event => {
        if (closed) return
        try {
          const message = DaemonMessage.parse(JSON.parse(event.data))
          if (message.type === 'toggle') latest.current()
          else {
            received = true
            setPins(message.pins)
          }
        } catch { ws.close() }
      }
      ws.onclose = () => {
        if (closed) return
        setOnline(false)
        retry = window.setTimeout(connect, 2000)
      }
    }
    connect()
    return () => {
      closed = true
      clearTimeout(retry)
      socket.close()
    }
  }, [])

  function upsert(pin: PinRecord) {
    setPins(existing => existing.some(p => p.id === pin.id)
      ? existing.map(p => p.id === pin.id ? pin : p) : [...existing, pin])
  }
  return { pins, online, upsert }
}
