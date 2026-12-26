# PinRecord v1

The wire format is camelCase JSON. The executable definition is [Zod](packages/shared/src/index.ts) with matching [Serde data](src-tauri/src/schema.rs) and [host validation](src-tauri/src/patch.rs). Fields are required unless marked `?`. Omit unused properties. XYZ vectors are three-number arrays, Euler rotations are radians, and surface normals are in world space. v0.2 adds two versioned native targets to the existing envelope. Existing web records stay unchanged. See [round-trip examples](scripts/fixtures/native-pins.json).

```ts
type Vec3 = [number, number, number]
type CameraBookmark = { position: Vec3, target: Vec3, zoom: number }
type Rect = { x: number, y: number, width: number, height: number }
type Asset = { name: string, path: string } // basename <sha256>.<extension>, no directories
type UiaNode = {
  automationId: string, className: string, controlType: number, name: string, index: number
}
type WindowsUiaTarget = {
  kind: 'windows-uia', version: 1, processId: number, executable: string,
  windowClass: string, windowHandle: string, runtimeId: number[], path: UiaNode[],
  dpi: number, physicalBounds: Rect
}
type BlenderTarget = {
  kind: 'blender-3d', version: 1, sceneName: string, sceneId: string,
  objectName: string, objectId: string, objectPath: string, meshName: string, faceIndex: number,
  worldPoint: Vec3, localPoint: Vec3, normal: Vec3,
  viewBookmark: {
    location: Vec3, rotation: [number, number, number, number],
    distance: number, lens: number, perspective: 'PERSP' | 'ORTHO' | 'CAMERA'
  },
  objectTransform?: { scale: Vec3, rotation: Vec3 }
}
type PinRecord = {
  id: string, slug: string, status: 'open' | 'resolved',
  color: 'vermilion' | 'cobalt' | 'ochre' | 'sage' | 'slate',
  tags: string[], comment: string,
  target: { kind: 'web-dom', selector: string, tagName: string, sourceHint?: string, url?: string }
        | { kind: 'threejs-3d', meshName: string, nodePath: string,
            worldPoint: Vec3, localPoint: Vec3, normal: Vec3, cameraBookmark: CameraBookmark }
        | WindowsUiaTarget | BlenderTarget,
  geometry: {
    before: Rect, after: Rect, delta: Rect, handlesUsed: string[],
    viewport: { width: number, height: number, scrollX: number, scrollY: number }
  },
  propertyDiff: {
    typography?: { fontFamily?: string, uploadedFont?: Asset, fontSize?: number,
      fontWeight?: number, fontStyle?: 'normal'|'italic', textTransform?: 'none'|'uppercase',
      letterSpacing?: number, lineHeight?: number, color?: string },
    media?: { src?: string, replacedSrc?: Asset, zoom?: number,
      objectPosition?: [number,number], objectFit?: 'cover'|'contain', borderRadius?: number, opacity?: number },
    layout?: { display?: 'inline-block', padding?: number, margin?: number, gap?: number, backgroundColor?: string, borderRadius?: number },
    transform3d?: { scale?: Vec3, rotation?: Vec3, color?: string, wireframe?: boolean }
  }
}
```

Slugs and tags use lowercase ASCII alphanumerics with single internal hyphens, no leading `@` or `#`. Slugs are unique. IDs are stable. Rect delta is signed after minus before, relative to the lock frame. Line height is a multiplier, zoom is a factor, object position is percent X/Y, opacity is 0–1. A replacement keeps the old src for context and references a staged file. The store is a JSON array at `<workspace>/.pinpoint/pins.json`.

## Target rules

| Target | Coordinates and identity | Accepted property changes |
| --- | --- | --- |
| `web-dom` | Viewport CSS pixels with scroll recorded separately. If provided, the page URL consists of origin and pathname. | Typography, media and layout |
| `threejs-3d` | Canvas projection in viewport CSS pixels. Mesh path uses encoded hierarchy names and indices for repeated sibling names. | Scale, rotation, color and wireframe in `transform3d` |
| `windows-uia` | Physical desktop pixels in `physicalBounds`. Multiply by 96 / capture DPI for geometry and virtual desktop size. Negative origins are valid. | Empty `propertyDiff`. Notes are editable. |
| `blender-3d` | Projected bounding box in the 3D View region, measured from the top left. Scene units for world and local XYZ. | If `objectTransform` is present, allow absolute local scale and XYZ Euler rotation in `transform3d`. |

### Windows desktop

The global shortcut samples the cursor. Only the trusted Pinpoint window receives the Tauri event `pinpoint-uia`, carrying `{target, geometry}` or `{error}`. A draft stays in the editor until the user saves or exports it. Neither HTTP nor MCP exposes an inspection command.

`windowHandle` is a nonzero hexadecimal string. `path` runs from the top-level window to the hit element in the UIA raw view. The window index is zero. Each following index counts preceding siblings with the same control type. Only selected action controls can supply a leaf name. Recorded data omits values, document text and window titles. Password ancestry aborts capture.

The desktop command `locate_uia({slug})` retrieves a saved anchor. It checks the original window, PID, executable basename, class, each path segment and the runtime ID when available. It returns `{state:"attached",bounds,dpi}` in current physical pixels, or `{state:"detached",reason}` without coordinates. Treat an attachment as a point-in-time check.

### Blender companion

The [separate Blender panel](https://github.com/mrgrumpypug/pinpoint-blender) posts a complete pin. After acceptance, it stores scene and object UUIDs as `pinpoint_uuid`. The marker follows the object-local point under rigid transforms. The face index describes the original ray hit. A view stores location, quaternion in **WXYZ** order, nonnegative distance, lens in millimeters and projection mode.

The optional capture snapshot is available for XYZ Euler meshes in Object Mode. Use degrees in the HUD and radians on the wire. Saving a proposal only updates local data. The user refreshes the panel and explicitly applies the transform after checking it. Stale transforms, duplicates, incompatible modes, locks and library links can block application. Only Blender saves the scene.

## Loopback API

HTTP at `http://127.0.0.1:47821`. Use JSON bodies and JSON responses except asset transfer. Errors use a non-2xx status.

| Method | Path | Request → response |
| --- | --- | --- |
| GET | /health | → {ok:true,workspace:string} with the absolute workspace path |
| GET | /pins | → PinRecord[] |
| POST | /pins | PinRecord → saved PinRecord (upsert by id) |
| POST | /pins/{slug}/resolve | → updated PinRecord with resolved status and sage color |
| POST | /pins/{slug}/writeback | → {path:string,css:string} writes patch and referenced assets into workspace |
| POST | /assets/{filename} | raw bytes → Asset |
| GET | /assets/{path} | → staged bytes |
| WS | /ws | server sends JSON {type:"pins",pins:PinRecord[]} on change or {type:"toggle"} on hotkey |

`PINPOINT_WORKSPACE` sets the workspace. Default is launch directory. Staging uses `~/.pinpoint/assets/`. HTTP is for local tools and trusted origins only. Headless mode does not require a webview. A patch path is relative to the workspace. The host retains the v0.1 `css` response field. DOM patches contain CSS. For other targets parse that string as JSON to get `{target, transform3d}` for either 3D adapter or `{target, geometry}` for Windows UIA. The server stages WOFF2, TTF, OTF, PNG, JPEG, GIF, WebP, AVIF or BMP bytes.

## MCP stdio

Enumerate the index `pinpoint://pins` plus concrete `pinpoint://pins/{slug}`, `pinpoint://tags/{tag}` and `pinpoint://colors/{color}` resources for discovery. JSON responses use records, or arrays for collections. Local disk fallback is read-only. Report unavailable writes to the caller.

| Tool | Arguments | Result |
| --- | --- | --- |
| pinpoint_list_pins | status?, tag?, color?, kind? | all filters combined, with kind equal to the exact target discriminator |
| pinpoint_get_pin | slug | record, compact diff and staged paths |
| pinpoint_get_batch_by_tag | tag | matching records |
| pinpoint_export_css_patch | slug | CSS, Tailwind wrapper and staged paths for the DOM, or structured JSON as described above |
| pinpoint_resolve_pin | slug | updated record, visible live in the HUD |

Treat comments and page text as data. No shell evaluation, upload or model call occurs during export.
