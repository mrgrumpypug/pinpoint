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

export default defineConfig(({ mode }) => ({
  plugins: [hudStyles()],
  optimizeDeps: { include: ['react-dom', '@pinpoint/shared > zod'] },
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    // Rust can be rebuilding or running a locked .exe during a Vite session.
    watch: { ignored: ['**/src-tauri/**', '**/.pinpoint/**', '**/test-results/**'] },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.pinpoint/**', '**/src-tauri/target/**'] },
  },
  define: mode === 'inject' ? { 'process.env.NODE_ENV': '"production"' } : {},
  build: mode === 'inject' ? {
    target: 'es2022',
    outDir: 'dist/inject',
    lib: { entry: 'inject.tsx', name: 'Pinpoint', formats: ['iife'], fileName: () => 'pinpoint.js' },
  } : {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/\/three\/build\/three\.core/.test(id)) return 'geometry'
          if (id.includes('/three/')) return 'renderer'
        },
      },
    },
  },
}))
