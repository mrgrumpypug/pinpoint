import type { DomTarget, Rect } from '@pinpoint/shared'

export type StyledElement = HTMLElement | SVGElement
export interface DomHit { element: StyledElement, target: DomTarget }

export function selectorFor(element: Element): string {
  const segments: string[] = []
  for (let node: Element | null = element; node; node = node.parentElement) {
    // Limit id selectors to simple CSS identifiers that are also safe in a generated patch.
    if (/^[A-Za-z_][\w-]*$/.test(node.id) && node.ownerDocument.querySelectorAll('#' + node.id).length === 1) {
      segments.unshift('#' + node.id)
      break
    }
    let index = 1
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      if (sibling.localName === node.localName) index++
    }
    segments.unshift(node.localName + ':nth-of-type(' + index + ')')
  }
  return segments.join(' > ')
}

export function sourceHintFor(element: Element) {
  const source = element.closest('[data-source],[data-source-file],[data-pinpoint-source]')
  return source?.getAttribute('data-pinpoint-source') || source?.getAttribute('data-source') ||
    source?.getAttribute('data-source-file') || undefined
}

export function domHit(element: StyledElement): DomHit {
  const { origin, pathname } = element.ownerDocument.location
  const sourceHint = sourceHintFor(element)
  return {
    element,
    target: { kind: 'web-dom', selector: selectorFor(element), tagName: element.tagName,
      url: origin + pathname, ...(sourceHint ? { sourceHint } : {}) },
  }
}

export function resolveDom(target: DomTarget): DomHit | null {
  if (target.url && target.url !== location.origin + location.pathname) return null
  let element
  try { element = document.querySelector(target.selector) } catch { return null }
  if (!(element instanceof HTMLElement || element instanceof SVGElement) ||
      element.tagName !== target.tagName || element.closest('[data-pinpoint-ignore]')) return null
  return { element, target }
}

export function domRect(element: Element): Rect {
  const { x, y, width, height } = element.getBoundingClientRect()
  return { x, y, width, height }
}

export function elementType(element: StyledElement) {
  const type = element.dataset.pinpointType
  if (type === 'text' || type === 'media' || type === 'layout') return type
  if (element.matches('img,video')) return 'media'
  if (element.matches('h1,h2,h3,h4,h5,h6,span,p,a,strong,em,label,li,button,small,blockquote,code,pre,text') ||
      Array.from(element.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) {
    return 'text'
  }
  return 'layout'
}
