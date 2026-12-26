import { z } from 'zod'

export const DAEMON_URL = 'http://127.0.0.1:47821'
export const WS_URL = 'ws://127.0.0.1:47821/ws'
export const COLORS = {
  vermilion: '#D94E2A', cobalt: '#2563EB', ochre: '#C88A1E',
  sage: '#2E7D5B', slate: '#525866',
} as const
export const Color = z.enum(['vermilion', 'cobalt', 'ochre', 'sage', 'slate'])
export const Status = z.enum(['open', 'resolved'])
export const Slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const label = z.string().min(1)
const num = z.number()
export const Vec3 = z.tuple([num, num, num])
export const CameraBookmark = z.strictObject({ position: Vec3, target: Vec3, zoom: num.positive() })
export const Rect = z.strictObject({ x: num, y: num, width: num, height: num })
export const Viewport = z.strictObject({ width: num, height: num, scrollX: num, scrollY: num })
const fontPath = z.string().regex(/^[a-f0-9]{64}\.(woff2|ttf|otf)$/i)
const imagePath = z.string().regex(/^[a-f0-9]{64}\.(png|jpe?g|gif|webp|avif|bmp)$/i)
export const Asset = z.strictObject({ name: label, path: z.union([fontPath, imagePath]) })
export const Geometry = z.strictObject({
  before: Rect, after: Rect, delta: Rect, handlesUsed: z.array(label), viewport: Viewport,
})
export const DomTarget = z.strictObject({
  kind: z.literal('web-dom'), selector: label, tagName: label,
  sourceHint: label.optional(), url: label.optional(),
})
export const ThreeTarget = z.strictObject({
  kind: z.literal('threejs-3d'), meshName: label, nodePath: label,
  worldPoint: Vec3, localPoint: Vec3, normal: Vec3, cameraBookmark: CameraBookmark,
})
const required = label.refine(value => value.trim().length > 0)
const uint32 = z.number().int().min(0).max(0xffffffff)
const int32 = z.number().int().min(-0x80000000).max(0x7fffffff)
const physicalRect = Rect.extend({ width: num.positive(), height: num.positive() })
export const UiaNode = z.strictObject({
  automationId: z.string(), className: z.string(), controlType: int32.positive(),
  name: z.string(), index: uint32,
})
export const WindowsUiaTarget = z.strictObject({
  kind: z.literal('windows-uia'), version: z.literal(1),
  processId: uint32.positive(), executable: required.regex(/^[^/\\]+$/),
  windowClass: required, windowHandle: z.string().regex(/^(?:0x)?(?!0+$)[\da-fA-F]{1,16}$/),
  runtimeId: z.array(int32), path: z.array(UiaNode).min(1), dpi: uint32.positive(),
  physicalBounds: physicalRect,
})
export const UiaCapture = z.union([
  z.strictObject({ target: WindowsUiaTarget, geometry: Geometry }),
  z.strictObject({ error: label }),
])
export const UiaLocation = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('attached'), bounds: physicalRect, dpi: uint32.positive(), reason: label.optional() }),
  z.strictObject({ state: z.literal('detached'), reason: label.optional() }),
])
export const ViewBookmark = z.strictObject({
  location: Vec3, rotation: z.tuple([num,num,num,num]).refine(q => q.some(n => n !== 0)),
  distance: num.nonnegative(), lens: num.positive(), perspective: z.enum(['PERSP','ORTHO','CAMERA']),
})
export const ObjectTransform = z.strictObject({ scale: Vec3, rotation: Vec3 })
export const BlenderTarget = z.strictObject({
  kind: z.literal('blender-3d'), version: z.literal(1),
  sceneName: required, sceneId: required, objectName: required, objectId: required,
  objectPath: required, meshName: required, faceIndex: int32.nonnegative(),
  worldPoint: Vec3, localPoint: Vec3, normal: Vec3.refine(v => v.some(n => n !== 0)),
  viewBookmark: ViewBookmark, objectTransform: ObjectTransform.optional(),
})
export const Target = z.discriminatedUnion('kind', [
  DomTarget, ThreeTarget, WindowsUiaTarget, BlenderTarget,
])
export const TargetKind = z.enum(['web-dom', 'threejs-3d', 'windows-uia', 'blender-3d'])
const color = z.string().regex(/^#[0-9a-f]{6}$/i)
export const Typography = z.strictObject({
  fontFamily: label, uploadedFont: Asset.extend({ path: fontPath }), fontSize: num, fontWeight: num,
  fontStyle: z.enum(['normal', 'italic']), textTransform: z.enum(['none', 'uppercase']),
  letterSpacing: num, lineHeight: num, color,
}).partial()
export const Media = z.strictObject({
  src: z.string(), replacedSrc: Asset.extend({ path: imagePath }), zoom: num.positive(), objectPosition: z.tuple([num,num]),
  objectFit: z.enum(['cover', 'contain']), borderRadius: num, opacity: num.min(0).max(1),
}).partial()
export const Layout = z.strictObject({
  display: z.literal('inline-block'), padding: num, margin: num, gap: num, backgroundColor: color, borderRadius: num,
}).partial()
export const Transform3d = z.strictObject({
  scale: Vec3, rotation: Vec3, color, wireframe: z.boolean(),
}).partial()
export const PropertyDiff = z.strictObject({
  typography: Typography, media: Media, layout: Layout, transform3d: Transform3d,
}).partial()
export const PinRecord = z.strictObject({
  id: label, slug: Slug, status: Status, color: Color, tags: z.array(Slug), comment: z.string(),
  target: Target, geometry: Geometry, propertyDiff: PropertyDiff,
}).refine(({ target, propertyDiff: diff }) => {
  if (target.kind === 'windows-uia') return Object.keys(diff).length === 0
  if (target.kind === 'web-dom') return diff.transform3d === undefined
  if (target.kind === 'blender-3d' && diff.transform3d) {
    if (!target.objectTransform || diff.transform3d.color !== undefined || diff.transform3d.wireframe !== undefined) return false
  }
  return !diff.typography && !diff.layout && !diff.media
}, 'Property diff must match the target kind')
export const Pins = z.array(PinRecord)
export const DaemonMessage = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('pins'), pins: Pins }),
  z.strictObject({ type: z.literal('toggle') }),
])

export type Color = z.infer<typeof Color>
export type Status = z.infer<typeof Status>
export type Vec3 = z.infer<typeof Vec3>
export type CameraBookmark = z.infer<typeof CameraBookmark>
export type Rect = z.infer<typeof Rect>
export type Viewport = z.infer<typeof Viewport>
export type Asset = z.infer<typeof Asset>
export type Geometry = z.infer<typeof Geometry>
export type DomTarget = z.infer<typeof DomTarget>
export type ThreeTarget = z.infer<typeof ThreeTarget>
export type UiaNode = z.infer<typeof UiaNode>
export type WindowsUiaTarget = z.infer<typeof WindowsUiaTarget>
export type UiaCapture = z.infer<typeof UiaCapture>
export type UiaLocation = z.infer<typeof UiaLocation>
export type ViewBookmark = z.infer<typeof ViewBookmark>
export type ObjectTransform = z.infer<typeof ObjectTransform>
export type BlenderTarget = z.infer<typeof BlenderTarget>
export type Target = z.infer<typeof Target>
export type TargetKind = z.infer<typeof TargetKind>
export type Typography = z.infer<typeof Typography>
export type Media = z.infer<typeof Media>
export type Layout = z.infer<typeof Layout>
export type Transform3d = z.infer<typeof Transform3d>
export type PropertyDiff = z.infer<typeof PropertyDiff>
export type PinRecord = z.infer<typeof PinRecord>
export type DaemonMessage = z.infer<typeof DaemonMessage>

export type AdapterMessage =
  | { type: 'hover' | 'lock', target: Target, rect: Rect }
  | { type: 'geometry', geometry: Geometry }
  | { type: 'clear' }
export interface OverlayLayer {
  receive(message: AdapterMessage): void
  dispose(): void
}
