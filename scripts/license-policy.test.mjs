import assert from 'node:assert/strict'
import test from 'node:test'
import { approved } from './license-policy.mjs'

test('license choices and required terms', () => {
  for (const x of ['GPL-3.0-only','MIT AND LGPL-2.1','AGPL-3.0','MPL-2.0',null,'','MIT OR','MIT UNKNOWN',
    'MIT AND (GPL-2.0 OR AGPL-3.0)','Apache-2.0 WITH unknown-exception']) assert.equal(approved(x),false)
  for (const x of ['MIT','Apache-2.0/MIT','MIT OR Apache-2.0 OR LGPL-2.1-or-later',
    '(MIT AND BSD-2-Clause) OR GPL-2.0-only']) assert.equal(approved(x),true)
  assert.equal(approved('MPL-2.0','cssparser@0.38.0'),true)
  assert.equal(approved('MPL-2.0','cssparser@0.39.0'),false)
  assert.equal(approved('MPL-2.0 AND GPL-3.0','cssparser@0.38.0'),false)
})
