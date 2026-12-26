import { readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { compile } from 'tailwindcss'
import { defineConfig, type Plugin } from 'vite'

// Keep utilities inside the inspected page's shadow root. Scan only our HUD.
function hudStyles(): Plugin {
  const require = createRequire(import.meta.url)
  return {
    name: 'pinpoint-hud-styles',
    enforce: 'pre',
    async transform(css, id) {
      if (!id.split('?')[0].endsWith('/src/hud.css')) return
      const root = resolve('src')
      const candidates = new Set<string>()
      for (const file of await readdir(root, { recursive: true })) {
        if (!/\.tsx?$/.test(file)) continue
        const path = resolve(root, file)
        this.addWatchFile(path)
        for (const token of (await readFile(path, 'utf8')).split(/[\s"'`{}<>]+/)) candidates.add(token)
      }
      const theme = await readFile(require.resolve('tailwindcss/theme.css'), 'utf8')
      const compiler = await compile(theme + '\n' + css)
      return { code: compiler.build([...candidates]), map: null }
    },
  }
}

export default defineConfig({
  plugins: [hudStyles()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: { target: 'es2022' },
})
