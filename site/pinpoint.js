// Self-contained example. No host discovery, file access or persistence.
const one = selector => document.querySelector(selector)
const swatches = [...document.querySelectorAll('.colors button')]
const sample = one('#sample')
const handle = one('.handle')
const image = one('#pushpin')
let color = 'vermilion', percent = 100
let start, origin
const round = value => Math.round(value * 100) / 100
function rect() {
  const box = image.getBoundingClientRect()
  return { x: round(box.left + scrollX), y: round(box.top + scrollY), width: box.width, height: box.height }
}
function resize(next) {
  percent = Math.max(70, Math.min(115, Math.round(next)))
  sample.style.width = Math.round(origin.width * percent / 100) + 'px'
  const { width, height } = rect()
  one('#dimensions').textContent = width + ' × ' + height
  one('#zoom').textContent = percent + '%'
  one('#smaller').disabled = percent <= 70
  one('#bigger').disabled = percent >= 115
}
function measure() {
  sample.style.removeProperty('width')
  origin = rect()
  resize(percent)
}
measure()
new ResizeObserver(measure).observe(one('#field'))

function pick(button) {
  for (const swatch of swatches) swatch.setAttribute('aria-pressed', String(swatch === button))
  const label = button.getAttribute('aria-label')
  color = label.toLowerCase()
  image.src = './art/' + color + '.png'
  image.alt = label + ' pushpin with a raised reticle'
}
for (const swatch of swatches) swatch.addEventListener('click', () => pick(swatch))
one('#smaller').addEventListener('click', () => resize(percent - 5))
one('#bigger').addEventListener('click', () => resize(percent + 5))
one('#reset').addEventListener('click', () => { pick(swatches[0]); resize(100) })

handle.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return
  const box = handle.getBoundingClientRect()
  const x = event.clientX - box.left - box.width / 2
  const y = event.clientY - box.top - box.height / 2
  const dx = Math.abs(x) > box.width / 4 ? Math.sign(x) : 0
  const dy = Math.abs(y) > box.height / 4 ? Math.sign(y) : 0
  start = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: dx || (dy ? 0 : 1), dy, percent }
  handle.setPointerCapture(event.pointerId)
})
handle.addEventListener('pointermove', event => {
  if (!start || event.pointerId !== start.id) return
  const x = (event.clientX - start.x) * start.dx
  const y = (event.clientY - start.y) * start.dy
  resize(start.percent + (Math.abs(x) > Math.abs(y) ? x : y) * 200 / origin.width)
})
handle.addEventListener('lostpointercapture', () => { start = undefined })
handle.addEventListener('keydown', event => {
  const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]
  if (!step) return
  event.preventDefault()
  resize(percent + step * (event.shiftKey ? 5 : 1))
})
handle.addEventListener('click', event => {
  if (event.detail === 0) resize(percent === 115 ? 100 : percent + 5)
})

const dialog = one('dialog')
function showRecord() {
  const viewportRect = box => ({ ...box, x: round(box.x - scrollX), y: round(box.y - scrollY) })
  const before = viewportRect(origin)
  const after = viewportRect(rect())
  const delta = Object.fromEntries(Object.keys(after).map(key => [key, round(after[key] - before[key])]))
  const pin = {
    slug: 'pushpin', color, id: 'landing-sample', status: 'open', tags: ['demo'],
    comment: 'Try a different size or pin color.',
    target: { kind: 'web-dom', selector: '#pushpin', tagName: 'IMG' },
    geometry: {
      before, after, delta, handlesUsed: delta.width ? ['resize'] : [],
      viewport: { width: innerWidth, height: innerHeight, scrollX, scrollY },
    },
    propertyDiff: { media: { src: image.getAttribute('src') } },
  }
  one('#record').textContent = JSON.stringify(pin, null, 2)
  dialog.showModal()
  one('dialog pre').scrollTop = 0
}
one('.slug').addEventListener('click', showRecord)
one('#hint button').addEventListener('click', showRecord)
one('#close').addEventListener('click', () => dialog.close())

function reveal() {
  const target = document.getElementById(location.hash.slice(1))
  if (target instanceof HTMLDetailsElement) target.open = true
}
window.addEventListener('hashchange', reveal)
document.querySelectorAll('.targets a[href^="#"]').forEach(link => link.addEventListener('click', () => {
  document.getElementById(link.hash.slice(1)).open = true
}))
reveal()
const command = one('#command')
const windows = command.textContent
const unix = windows.slice(0, windows.lastIndexOf('\n') + 1) + 'bash scripts/install.sh'
const systems = [...document.querySelectorAll('[data-os]')]
function platform(button) {
  for (const other of systems) other.setAttribute('aria-pressed', String(button === other))
  command.textContent = button.dataset.os === 'windows' ? windows : unix
  one('#copy').textContent = 'Copy commands'
}
for (const system of systems) system.addEventListener('click', () => platform(system))
if (/Mac|Linux/.test(navigator.platform)) platform(systems[1])

function copyFrom(button, source) {
  const initial = button.textContent
  let timer
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(source.textContent)
      button.textContent = 'Copied'
    } catch {
      const selection = getSelection()
      selection.removeAllRanges()
      selection.selectAllChildren(source)
      button.textContent = 'Selected for manual copy'
    }
    clearTimeout(timer)
    timer = setTimeout(() => { button.textContent = initial }, 2000)
  })
}
copyFrom(one('#copy'), command)
copyFrom(one('#copy-record'), one('#record'))
