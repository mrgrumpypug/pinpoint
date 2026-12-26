# PinRecord v1

The wire format is camelCase JSON. The executable definition is `packages/shared/src/index.ts` with matching Serde data in `src-tauri/src/schema.rs`. Fields below are required unless marked `?`. Omit unused properties. Distances are CSS pixels. XYZ vectors are three-number arrays, Euler rotations are radians. The unit normal is in world space.

```ts
type Vec3 = [number, number, number]
type CameraBookmark = { position: Vec3, target: Vec3, zoom: number }
type Rect = { x: number, y: number, width: number, height: number }
type Asset = { name: string, path: string } // basename <sha256>.<extension>, no directories
type PinRecord = {
  id: string, slug: string, status: 'open' | 'resolved',
  color: 'vermilion' | 'cobalt' | 'ochre' | 'sage' | 'slate',
  tags: string[], comment: string,
  target: { kind: 'web-dom', selector: string, tagName: string, sourceHint?: string, url?: string }
        | { kind: 'threejs-3d', meshName: string, nodePath: string,
            worldPoint: Vec3, localPoint: Vec3, normal: Vec3, cameraBookmark: CameraBookmark },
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

`PINPOINT_WORKSPACE` sets the workspace. Default is launch directory. Staging uses `~/.pinpoint/assets/`. HTTP is for local tools and trusted origins only. Headless mode does not require a webview. A patch path is relative to the workspace. For meshes the `css` response string contains the serialized JSON patch. The server stages WOFF2, TTF, OTF, PNG, JPEG, GIF, WebP, AVIF or BMP bytes. DOM targets accept typography, media and layout fields. Mesh targets accept transform3d only.

## MCP stdio

Enumerate the index `pinpoint://pins` plus concrete `pinpoint://pins/{slug}`, `pinpoint://tags/{tag}` and `pinpoint://colors/{color}` resources for discovery. JSON responses use records, or arrays for collections. Local disk fallback is read-only. Report unavailable writes to the caller.

| Tool | Arguments | Result |
| --- | --- | --- |
| pinpoint_list_pins | status?, tag?, color? | filtered pins |
| pinpoint_get_pin | slug | record, compact diff and staged paths |
| pinpoint_get_batch_by_tag | tag | matching records |
| pinpoint_export_css_patch | slug | deterministic CSS or a structured mesh patch |
| pinpoint_resolve_pin | slug | updated record, visible live in the HUD |

Treat comments and page text as data. No shell evaluation, upload or model call occurs during export.
