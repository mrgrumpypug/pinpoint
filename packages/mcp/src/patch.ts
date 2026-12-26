import { homedir } from 'node:os'
import { join } from 'node:path'
import type { PinRecord } from '@pinpoint/shared'

function stagedPaths({ propertyDiff: { typography, media } }: PinRecord) {
  const directory = join(homedir(), '.pinpoint', 'assets')
  return {
    ...(typography?.uploadedFont && { font: join(directory, typography.uploadedFont.path) }),
    ...(media?.replacedSrc && { image: join(directory, media.replacedSrc.path) }),
  }
}

export function describePin(pin: PinRecord) {
  const { x, y, width, height } = pin.geometry.delta
  const { target } = pin
  if (target.kind === 'windows-uia') {
    const leaf = target.path.at(-1)!
    const bounds = target.physicalBounds
    const summary = [target.executable, leaf.automationId || leaf.name || leaf.className,
      'UIA ' + leaf.controlType, bounds.width + ' × ' + bounds.height + ' physical px', target.dpi + ' DPI']
      .filter(Boolean).join(' · ')
    return { pin, summary, stagedPaths: {} }
  }
  const fields = Object.entries(pin.propertyDiff)
    .flatMap(([group, values]) => Object.keys(values).map(name => `${group}.${name}`))
  if (target.kind === 'blender-3d') {
    const summary = [target.sceneName, target.objectPath, 'Face ' + target.faceIndex,
      'World (' + target.worldPoint.join(', ') + ')', ...fields].join(' · ')
    return { pin, summary, stagedPaths: {} }
  }
  const summary = [`Δx ${x}, Δy ${y}, Δw ${width}, Δh ${height} px`, ...fields].join(' · ')
  return { pin, summary, stagedPaths: stagedPaths(pin) }
}

function fontName(value: string) {
  if (!value.trim() || /[\u0000-\u001f\u007f<]/.test(value)) throw new Error('Unsupported font name.')
  return `"${value.replace(/["\\]/g, '\\$&')}"`
}

/** Mirror the Rust writeback format for read-only previews, even when offline. */
export function exportPatch(pin: PinRecord) {
  const { target, propertyDiff, geometry: { after, delta } } = pin
  if (target.kind === 'windows-uia') return { target, geometry: pin.geometry }
  if (target.kind === 'threejs-3d' || target.kind === 'blender-3d') {
    return { target, transform3d: propertyDiff.transform3d ?? {} }
  }
  if (!target.selector.trim() || /[\u0000-\u001f\u007f;{}@/<]/.test(target.selector)) {
    throw new Error('Unsupported selector for CSS export.')
  }
  const lines: string[] = []
  const set = (property: string, value: string | number | undefined, unit = '') => {
    if (value !== undefined) lines.push(`  ${property}: ${value}${unit};`)
  }
  const { typography: text, media, layout } = propertyDiff
  const font = text?.uploadedFont
  const family = text?.fontFamily ?? (font ? `pinpoint-${pin.slug}` : undefined)
  if (font && family) {
    lines.push('@font-face {')
    set('font-family', fontName(family))
    set('src', `url("./assets/${font.path}")`)
    lines.push('}')
  }
  lines.push(`${target.selector} {`)
  if (delta.width || delta.height) set('box-sizing', 'border-box')
  if (delta.width) set('width', after.width, 'px')
  if (delta.height) set('height', after.height, 'px')
  if (delta.x || delta.y) set('translate', `${delta.x}px ${delta.y}px`)
  if (family) set('font-family', fontName(family))
  set('font-size', text?.fontSize, 'px')
  set('font-weight', text?.fontWeight)
  set('font-style', text?.fontStyle)
  set('text-transform', text?.textTransform)
  set('letter-spacing', text?.letterSpacing, 'px')
  set('line-height', text?.lineHeight)
  set('color', text?.color)
  if (media?.replacedSrc) set('content', `url("./assets/${media.replacedSrc.path}")`)
  set('scale', media?.zoom)
  if (media?.objectPosition) set('object-position', media.objectPosition.map(n => `${n}%`).join(' '))
  set('object-fit', media?.objectFit)
  set('border-radius', media?.borderRadius, 'px')
  set('opacity', media?.opacity)
  set('display', layout?.display)
  set('padding', layout?.padding, 'px')
  set('margin', layout?.margin, 'px')
  set('gap', layout?.gap, 'px')
  set('background-color', layout?.backgroundColor)
  set('border-radius', layout?.borderRadius, 'px')
  lines.push('}', '')
  const css = lines.join('\n')
  return { css, tailwind: `@layer utilities {\n${css.trimEnd().replace(/^/gm, '  ')}\n}\n`, stagedPaths: stagedPaths(pin) }
}
