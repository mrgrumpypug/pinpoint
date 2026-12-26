import { watchFile, unwatchFile } from 'node:fs'
import { parseArgs } from 'node:util'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createPinpointServer } from './server'
import { Store } from './store'

const { values } = parseArgs({ options: { http: { type: 'boolean' } } })
const port = process.env.PINPOINT_DAEMON_PORT
if (port !== undefined && (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535)) {
  throw new Error('Invalid PINPOINT_DAEMON_PORT')
}
const store = new Store(port ? 'http://127.0.0.1:' + port : undefined)
if (values.http) {
  const { httpServer } = await import('./http')
  httpServer(store).listen(47822, '127.0.0.1', () => {
    console.error('Pinpoint MCP listening on http://127.0.0.1:47822/mcp')
  })
} else {
  const server = createPinpointServer(store)
  await server.connect(new StdioServerTransport())
  // Follow atomic replacements and first writes, including edits made while offline.
  watchFile(store.file, { persistent: false, interval: 750 }, (now, before) => {
    if (now.mtimeMs !== before.mtimeMs) server.sendResourceListChanged()
  })
  process.stdin.once('end', () => unwatchFile(store.file))
}
