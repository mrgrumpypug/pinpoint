import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { blenderArgs, sameWorkspace } from './blender.mjs'

test('Blender reuses only a matching local workspace', () => {
  const workspace = resolve('a project')
  assert.ok(sameWorkspace({ ok: true, workspace }, workspace))
  assert.ok(!sameWorkspace({ ok: true, workspace: resolve('another project') }, workspace))
  assert.ok(!sameWorkspace({ ok: false, workspace }, workspace))
  assert.ok(!sameWorkspace({ ok: true, workspace: 'a project' }, workspace))
  assert.ok(!sameWorkspace(null, workspace))
})

test('normal launch preserves Blender preferences and tests isolate the scene', () => {
  const workspace = resolve('a project')
  const normal = blenderArgs({}, workspace)
  assert.ok(!normal.includes('--online-mode'))
  assert.ok(!normal.includes('--factory-startup'))
  assert.ok(!normal.includes('--python-exit-code'))
  assert.match(normal.at(-1), /pinpoint_bridge\.py$/)
  assert.ok(blenderArgs({ online: true }, workspace).includes('--online-mode'))
  const check = blenderArgs({ test: true }, workspace)
  for (const flag of ['--factory-startup','--background','--python-exit-code','--live']) assert.ok(check.includes(flag))
  assert.equal(check.at(-1), workspace)
})

test('only an external, explicitly selected companion supplies Python code', () => {
  const root = resolve('a project')
  const bridge = resolve('my tools', 'pinpoint_bridge.py')
  assert.equal(blenderArgs({ bridge }, root).at(-1), bridge)
  assert.ok(blenderArgs({ bridge, test: true }, root).includes(resolve('my tools', 'test_bridge.py')))
  assert.throws(() => blenderArgs({ bridge: './untrusted.py' }, root), /absolute path/)
  assert.match(blenderArgs({}, root).at(-1), /[\\/]pinpoint-blender[\\/]pinpoint_bridge\.py$/)
})
