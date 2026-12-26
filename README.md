[![Pinpoint v0.2 — Pin it. Pass it on. Web DOM, Three.js, Windows UIA, Blender and MCP](docs/cover.png)](https://mrgrumpypug.github.io/pinpoint/)

<p align="center">
  <a href="https://mrgrumpypug.github.io/pinpoint/"><strong>Try the interactive sample</strong></a> &nbsp;·&nbsp;
  <a href="#open-the-playground">Install</a> &nbsp;·&nbsp;
  <a href="#windows-controls">Windows</a> &nbsp;·&nbsp;
  <a href="#blender-workflow">Blender</a> &nbsp;·&nbsp;
  <a href="#connect-antigravity">MCP</a> &nbsp;·&nbsp;
  <a href="https://github.com/mrgrumpypug/pinpoint/actions/workflows/ci.yml">Builds</a>
</p>

# <img src="docs/reticle.svg" width="26" alt=""> Pinpoint

**A local visual inspector for developers, designers and 3D artists.** Give a headline 24 more pixels, save it as `@hero-title` and hand over the selector, measurements and patch. Pin an actual control or the spot on a mesh where a part should fit. Pinpoint uses the page, accessibility tree and scene directly. No OCR, screenshots, account or model required.

![Pinpoint Playground with the Helix 50 heading widened by 24 pixels and a note ready for handoff](site/art/playground.png)

## What you can do

| Target | Capture | Edit or revisit |
| --- | --- | --- |
| **Web DOM** | Selector, tag, page path, optional source hint, before/after bounds, signed deltas and handles | Move and resize with eight handles. Change type, upload a font, replace an image, pan its focal point, set fit, scale, opacity and corners, or adjust padding, margin, gap and background. |
| **Three.js** | Mesh hierarchy, local and world hit, normal and camera | Orbit with anchored notes. Change scale, rotation, color and wireframe. Restore the camera. |
| **Windows UI Automation** · new in v0.2 | A supported control under the pointer, application, accessibility path, physical bounds and DPI | Review the draft, annotate it, then locate the control in its original window. Read-only. |
| **Blender** · new in v0.2 | A mesh face, object and scene IDs, local and world hit, normal and view | Use the [separate panel](https://github.com/mrgrumpypug/pinpoint-blender) to focus or restore a view and approve proposed scale or rotation in Blender. |

- **Spatial notes** follow page scrolling, resizing and mesh orbit. Keep five colors, tags, comments and copyable `@mentions` in one workspace. At six pins, search by name, tag, adapter, status or note text. Use arrows and Enter to open a result.
- **Direct Writeback** saves CSS and staged assets locally. JSON exports retain native identities and 3D changes. Preview records live and revisit detached notes.
- **Optional MCP** exposes four resource families and five tools, including filtering by target, offline reads, CSS and Tailwind previews and live resolution. Connect an editor only when you want to share a workspace.

Pinpoint is [source-available](LICENSE.md) with an explicit entity exclusion. Commercial use requires a separate written agreement. The optional Blender panel has [its own GPL terms](https://github.com/mrgrumpypug/pinpoint-blender/blob/main/LICENSE).

## Open the Playground

Clone [this repository](https://github.com/mrgrumpypug/pinpoint) and run the command for your platform from its root. Use Node.js 24 and stable Rust with Cargo and a native linker. The installer uses pnpm 11 or runs the pinned version through npx. The first run downloads packages and builds the headless Rust daemon. Build time depends on the toolchain and cache. Subsequent runs reuse the build.

**Windows PowerShell**

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

**macOS or Linux**

```sh
bash scripts/install.sh
```

Already installed? Run **`pnpm playground`** to open [the local page](http://127.0.0.1:5173). Leave the terminal running. Stop with Ctrl+C before starting another instance. For setup only, pass `-NoLaunch` on Windows or `--no-launch` on Unix. `pnpm playground --no-open` runs both services without opening a browser.

Use `pnpm desktop` for the Tauri v2 window and global **Alt+Shift+P** shortcut. The browser also handles this shortcut while focused. Desktop builds need the system webview and development libraries. On Windows use the MSVC Rust toolchain, Visual Studio C++ Build Tools, Windows SDK and WebView2. On macOS install Xcode Command Line Tools. The [CI recipe](.github/workflows/ci.yml) lists Ubuntu dependencies.

## Make your first pin

1. Choose **Inspect** and click **Helix 50**. Drag the outline or one of its eight handles. Change the size, choose a family or drop a local WOFF2, TTF or OTF font.
2. Open **Note**. Name the pin `hero-title`, choose a color and tag, and add a comment. Copy `@hero-title`. **Save pin** persists it. **Apply Direct Writeback** also saves a local patch.
3. Press **Esc**. Right-click the orange optical study to try replacement, zoom, fit and focal controls. Inspect the space around the specifications to change layout.
4. Drag the lens to orbit. Right-click a part, open **Properties** and try material, wireframe, scale, rotation or a camera bookmark. A saved marker follows its local point.
5. The **MCP preview** shows the draft or a saved record. **Pins** reopens notes, including detached ones. A resolved note has a sage check.

### Keyboard and precision

Use **Alt+Shift+P** to toggle inspection. With the DOM frame focused, use arrows to move, **Ctrl** with arrows to resize and **Shift** to step by 10 px. Collapse the panel to expose a handle. **Esc** clears a search or dismisses the editor. Closing discards unsaved previews.

## Windows controls

1. On Windows, run `pnpm desktop`. Hover a visible accessible control in an app you have permission to inspect. Press **Alt+Shift+U**.
2. Review the draft in Pinpoint before choosing **Save pin**. Password controls are rejected. The adapter omits window titles, editable values and generic text names. Action labels and automation IDs can still contain private information.
3. Choose **Pins → @your-pin → Properties → Locate control**. A matching live control gets a brief outline. A changed, hidden or closed window can report **Detached**. After restarting the target app, capture a new pin.

Windows UIA support varies by provider and privilege level. Only the Windows desktop app can capture or locate. Browser sessions can review saved snapshots. No clicks, typing or value changes are sent to the target.

## Blender workflow

Install Blender separately. From this checkout, clone the companion next to Pinpoint, review the script and launch it with your own Blender installation. Tested on Windows with Blender 5.3.

```sh
git clone https://github.com/mrgrumpypug/pinpoint-blender.git ../pinpoint-blender
pnpm blender --online-mode
```

The flag permits networking for that Blender session. With access already enabled, `pnpm blender` preserves the current preference. The panel only contacts the loopback host. The launcher starts a Playground or reuses a host with a matching workspace. For other locations, set `BLENDER_BIN` to the executable or `PINPOINT_BLENDER_BRIDGE` to the absolute path of a trusted `pinpoint_bridge.py`.

1. In the 3D Viewport press **N → Pinpoint**. Enter a slug, choose **Pick surface** and click a visible local mesh. The panel saves the pin and assigns `pinpoint_uuid` custom properties to the scene and object. Save the scene in Blender to retain them.
2. In Pinpoint choose **Pins → @your-pin → Properties**. On a local Object Mode mesh captured with XYZ Euler, edit scale or rotation and save. Other snapshots remain read-only.
3. In Blender choose **Refresh**. Check the proposal and click **Apply transform**. Undo works in Blender. No automatic application or file save. Locked, stale or ambiguous targets block changes. See the [companion guide](https://github.com/mrgrumpypug/pinpoint-blender#readme) for attachment limits.

## Local files

The workspace defaults to the checkout when launched with pnpm. Set `PINPOINT_WORKSPACE` to an existing absolute project directory to change it. Use the same directory for the MCP process.

| Location | Contents |
| --- | --- |
| `<workspace>/.pinpoint/pins.json` | Semantic pins, geometry, property diffs and comments |
| `~/.pinpoint/assets/` | Local font and image bytes named by SHA-256 and extension |
| `<workspace>/.pinpoint/patches/<slug>.css` | CSS overrides and relative references to copied `assets/` |
| `<workspace>/.pinpoint/patches/<slug>.json` | 3D anchor and transform proposal, or a read-only Windows target and geometry |

Writeback creates or replaces the generated patch for that slug. It leaves application sources untouched. Import the CSS after the application's styles or read the mesh JSON in the owning scene. Use fonts and images you have permission to reuse. The local store and build outputs are ignored by Git.

v0.2 reads existing v0.1 pins without migration. Back up `.pinpoint` before switching versions. Once native targets have been saved, older clients cannot parse the mixed file. Treat pin data as project content, especially page paths, app and object names, labels, IDs and comments. Only connect trusted clients. Their own data policies apply.

## Connect Antigravity

The installer builds the stdio entry point. From the checkout, run this command in PowerShell or Bash to register the absolute paths for an editor that may start elsewhere.

```sh
agy mcp add --env "PINPOINT_WORKSPACE=$PWD" pinpoint node "$PWD/packages/mcp/dist/index.js"
```

On Windows, `.\scripts\register-agy-mcp.ps1` also resolves the Node executable and accepts `-Workspace`. For a client launched from the checkout, see [`.agents/mcp_config.json`](.agents/mcp_config.json). Verify a registration with `agy mcp list`. The installer does not change global editor settings.

The server advertises `pinpoint://pins`, named resources such as `pinpoint://pins/hero-title`, `pinpoint://tags/typography` and `pinpoint://colors/cobalt`. Choose the resource in clients with native mention support, or call `pinpoint_get_pin` with `{"slug":"hero-title"}`. Completion and the rendering of `@slug` depend on the client. Comments and page values are untrusted data.

Cursor can use the same `mcpServers` entry. For Codex use an equivalent stdio entry in your MCP configuration, for example on Windows with the paths adjusted to your checkout.

```toml
[mcp_servers.pinpoint]
command = "node"
args = ["C:/work/pinpoint/packages/mcp/dist/index.js"]
env = { PINPOINT_WORKSPACE = "C:/work/pinpoint" }
```

Offline reads and patch previews use the workspace file. Resolution requires a matching live daemon. Optional Streamable HTTP runs with `node packages/mcp/dist/index.js --http` at `http://127.0.0.1:47822/mcp`. The [protocol reference](schema-and-mcp.md) lists the tools.

## Inspect your own page

Run `pnpm build:hud`. Serve `dist/inject/pinpoint.js` locally as a development-only asset of the target app. Include `<script defer src="/pinpoint.js"></script>` once. The HUD uses an isolated shadow root. `Pinpoint.unmount()` removes it and `Pinpoint.mount()` restores it. Reserve 52 px at the top if your app has a fixed header.

For a page at `http://127.0.0.1:3000`, launch the headless host from the checkout as follows. In PowerShell, set the two variables with `$env:NAME = 'value'` before running Cargo.

```sh
PINPOINT_ALLOWED_ORIGIN=http://127.0.0.1:3000 PINPOINT_WORKSPACE=/path/to/project cargo run --locked --no-default-features --manifest-path src-tauri/Cargo.toml
```

Only authorize a trusted development origin. It can read pins and request writes. The daemon accepts loopback clients and the Playground origin by default. Allow the local HTTP and WS addresses in the page's development content security policy, including HTTP for images and fonts. There is no browser extension or access to arbitrary tabs.

Add stable element IDs and optional `data-source="src/Header.tsx:42"` hints. Mark tools with `data-pinpoint-ignore`. For Three.js, give each mesh a persistent name and expose the live scene after initialization.

```js
window.__PINPOINT_THREE__ = {
  scene, camera, canvas: renderer.domElement, controls,
  invalidate: () => renderer.render(scene, camera)
}
```

`controls` is optional. Set `mesh.userData.pinpointIgnore = true` for helpers and remove the global on teardown. See [the reference implementation](playground/lens.ts).

## Architecture

```mermaid
flowchart LR
  DOM[DOM / Three.js] --> Bridge[Semantic bridge]
  Bridge --> HUD[React HUD]
  HUD <-->|HTTP / WS| Host[Rust / Tauri]
  Win[Windows UIA] -->|Desktop draft| HUD
  Panel[Separate Blender panel] <-->|Loopback HTTP| Host
  Host --> Local[Pins / assets / patches]
  IDE[IDE] <-->|stdio| MCP[MCP server]
  MCP <-->|HTTP| Host
  MCP -. offline reads .-> Local
```

## Verification

```sh
pnpm typecheck
pnpm test
pnpm build
node scripts/check-licenses.mjs
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
pnpm exec playwright install chromium --only-shell
pnpm smoke
```

Stop existing instances before the smoke test. It uses isolated temporary data, local Chromium and a local test font. Set `PINPOINT_TEST_FONT` if the platform has no standard Arial or DejaVu Sans file.

On an unlocked Windows desktop run `pnpm test:windows` for the disposable dialog and WebView2 test. With Blender and its companion installed, run `pnpm test:blender` for an isolated live pick, save, change and reload. Run one host at a time.

[Scope](goal.md) · [Architecture](architecture.md) · [Protocol](schema-and-mcp.md) · [Dependencies](docs/dependencies.md) · [Terms and privacy](docs/terms-and-privacy.md) · [Verification](tasklog.md) · [SmartUI / MentorHUD handoff](docs/ecosystem-pinpoint-mentorhud.md) · [License](LICENSE.md)
