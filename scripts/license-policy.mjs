const allowed = new Set(['MIT','Apache-2.0','ISC','BSD-2-Clause','BSD-3-Clause'])
const tauriOnly = new Map()
function register(license, names) {
  for (const name of names.split(/\s+/)) tauriOnly.set(name, license)
}
register('MPL-2.0', 'cssparser@0.38.0 cssparser-macros@0.7.1 dtoa-short@0.3.5 option-ext@0.2.0 selectors@0.41.0')
register('Zlib', 'foldhash@0.2.0 zlib-rs@0.6.10')
register('Apache-2.0 WITH LLVM-exception', 'target-lexicon@0.13.5')
register('Unicode-3.0', [
  'icu_collections@2.4.0 icu_locale_core@2.4.0 icu_normalizer@2.4.0 icu_normalizer_data@2.4.0',
  'icu_properties@2.4.0 icu_properties_data@2.4.0 icu_provider@2.4.0 litemap@0.8.3',
  'potential_utf@0.1.6 tinystr@0.8.5 unicode-ident@1.0.27 writeable@0.6.4 yoke@0.8.4',
  'yoke-derive@0.8.4 zerofrom@0.1.8 zerofrom-derive@0.1.8 zerotrie@0.2.5 zerovec@0.11.9 zerovec-derive@0.11.7',
].join(' '))

// SPDX OR permits choosing a license. AND requires every conjunct. Older
// Cargo manifests also use a slash for a choice. Fail closed on unknown syntax.
export function approved(license, tauriCrate) {
  if (typeof license !== 'string') return false
  const tokens = license.replaceAll('/', ' OR ').replace(/([()])/g,' $1 ').trim().split(/\s+/)
  let i = 0
  function atom() {
    let name = tokens[i++]
    if (name === '(') {
      const result = disjunction()
      if (tokens[i++] !== ')') throw Error('Missing closing parenthesis')
      return result
    }
    if (!name || ['OR','AND','WITH',')'].includes(name)) throw Error('Expected identifier')
    if (tokens[i] === 'WITH') {
      i++
      if (!tokens[i]) throw Error('Missing exception')
      name += ' WITH ' + tokens[i++]
    }
    return allowed.has(name) || tauriOnly.get(tauriCrate) === name
  }
  function conjunction() {
    let result = atom()
    while (tokens[i] === 'AND') { i++; result = atom() && result }
    return result
  }
  function disjunction() {
    let result = conjunction()
    while (tokens[i] === 'OR') { i++; result = conjunction() || result }
    return result
  }
  try { return disjunction() && i === tokens.length } catch { return false }
}
