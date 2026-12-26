import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { approved } from './license-policy.mjs'

const options = { cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8',
  windowsHide: true, maxBuffer: 64 * 1024 * 1024 }
const pnpm = process.platform === 'win32'
  ? execFileSync('cmd.exe', ['/d','/c','pnpm.cmd licenses list --json'], options)
  : execFileSync('pnpm', ['licenses','list','--json'], options)
const npm = Object.values(JSON.parse(pnpm)).flat()
const cargo = JSON.parse(execFileSync('cargo', [
  'metadata','--locked','--format-version','1','--manifest-path','src-tauri/Cargo.toml',
], options))
const graph = new Map(cargo.resolve.nodes.map(n => [n.id, n.dependencies]))
const tauri = new Set()
function visit(id) {
  if (tauri.has(id)) return
  tauri.add(id)
  for (const child of graph.get(id)) visit(child)
}
const root = new Set(graph.get(cargo.resolve.root))
for (const p of cargo.packages) {
  if (root.has(p.id) && ['tauri','tauri-build','tauri-plugin-global-shortcut'].includes(p.name)) visit(p.id)
}

const crates = cargo.packages.filter(p => p.id !== cargo.resolve.root)
if (!npm.length || !crates.length) throw Error('Empty dependency inventory. Install workspace packages first.')
const exceptions = []
const failures = []
for (const dep of [...npm, ...crates]) {
  const name = dep.name + '@' + (dep.version ?? dep.versions.join(','))
  if (approved(dep.license)) continue
  if (tauri.has(dep.id) && !root.has(dep.id) && approved(dep.license, name)) {
    exceptions.push(name)
  } else failures.push(name + ' — ' + (dep.license || 'missing license'))
}
console.log('Inspected ' + npm.length + ' installed npm entries and ' + crates.length + ' locked Cargo dependencies.')
console.log('Approved Tauri transitives (' + exceptions.length + '): ' + exceptions.join(', '))
if (failures.length) {
  console.error('Rejected licenses:\n' + failures.join('\n'))
  process.exitCode = 1
} else console.log('No GPL, AGPL or LGPL required. Permissive alternatives selected where available.')
