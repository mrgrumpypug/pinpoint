import assert from 'node:assert/strict'
import test from 'node:test'
import { selectorFor, sourceHintFor } from './dom'

function node(localName: string, id = '', parentElement?: Element, previousElementSibling?: Element) {
  return { localName, id, parentElement, previousElementSibling,
    ownerDocument: { querySelectorAll: (selector: string) => selector === '#root' ? [1] : [1, 2] },
  } as unknown as Element
}

test('selectors use unique ancestors and count only same-tag siblings', () => {
  const parent = node('article', 'root')
  const first = node('p', 'duplicate', parent)
  const second = node('span', '', parent, first)
  const third = node('p', 'duplicate', parent, second)
  assert.equal(selectorFor(parent), '#root')
  assert.equal(selectorFor(third), '#root > p:nth-of-type(2)')
  assert.equal(selectorFor(node('div', 'invalid { id', third)), '#root > p:nth-of-type(2) > div:nth-of-type(1)')
})

test('source hints read explicit markup and never infer a filename', () => {
  const element = { closest: () => ({ getAttribute: (name: string) => name === 'data-source' ? 'src/Card.tsx:17' : null }) }
  assert.equal(sourceHintFor(element as unknown as Element), 'src/Card.tsx:17')
  assert.equal(sourceHintFor({ closest: () => null } as unknown as Element), undefined)
})
