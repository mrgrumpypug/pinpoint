import { lstat, readFile, realpath } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { DAEMON_URL, PinRecord, Pins, Slug } from '@pinpoint/shared'

/** Only unavailability permits disk fallback. Never ignore invalid, live JSON. */
class OfflineError extends Error {
  constructor() {
    super('Pinpoint daemon unavailable. Offline pins are read-only.')
  }
}

export class Store {
  readonly workspace = resolve(process.env.PINPOINT_WORKSPACE || process.cwd())
  readonly file = join(this.workspace, '.pinpoint', 'pins.json')

  constructor(private readonly daemon = DAEMON_URL) {}

  private async request(path: string, method = 'GET'): Promise<unknown> {
    let response: Response
    try {
      response = await fetch(this.daemon + path, {
        method, signal: AbortSignal.timeout(2000), redirect: 'error',
      })
    } catch {
      throw new OfflineError()
    }
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`Pinpoint returned HTTP ${response.status} for ${path}.`)
    }
    return response.json()
  }

  private async matchesWorkspace() {
    const health = await this.request('/health') as { ok?: boolean, workspace?: string }
    if (!health?.ok || typeof health.workspace !== 'string' || !isAbsolute(health.workspace)) {
      throw new Error('Unrecognized Pinpoint daemon.')
    }
    // Rust returns the canonical path. Resolve only our local checkout.
    return relative(health.workspace, await realpath(this.workspace)) === ''
  }

  private async offlinePins() {
    try {
      if (!(await lstat(dirname(this.file))).isDirectory() || !(await lstat(this.file)).isFile()) {
        throw new Error('Expected a regular workspace file.')
      }
      const pins = Pins.parse(JSON.parse(await readFile(this.file, 'utf8')))
      for (const key of ['slug', 'id'] as const) {
        if (new Set(pins.map(pin => pin[key])).size !== pins.length) throw new Error('Duplicate pin ' + key)
      }
      return pins
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw new Error('Unable to read valid Pinpoint records from .pinpoint/pins.json.', { cause: error })
    }
  }

  async list() {
    try {
      if (await this.matchesWorkspace()) return Pins.parse(await this.request('/pins'))
    } catch (error) {
      if (!(error instanceof OfflineError)) throw error
    }
    return this.offlinePins()
  }

  async get(slug: string) {
    const pin = (await this.list()).find(pin => pin.slug === slug)
    if (!pin) throw new Error(`No pin named @${slug} in this workspace.`)
    return pin
  }

  async resolve(slug: string) {
    Slug.parse(slug)
    if (!await this.matchesWorkspace()) throw new Error('Start Pinpoint in this workspace to resolve pins.')
    const pin = PinRecord.parse(await this.request(`/pins/${slug}/resolve`, 'POST'))
    if (pin.slug !== slug || pin.status !== 'resolved' || pin.color !== 'sage') {
      throw new Error('The daemon did not confirm resolution.')
    }
    return pin
  }
}
