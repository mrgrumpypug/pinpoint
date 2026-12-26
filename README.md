# <img src="docs/reticle.svg" width="32" alt=""> Pinpoint v0.1

Inspect a real DOM element or a Three.js surface. Move it, measure it and leave a note that a coding agent can read by name. Editing, saving and Direct Writeback run locally, without AI or OCR.

## Open the Playground

Use a checkout with Node.js 24 and stable Rust with Cargo and a native linker. The installer uses pnpm 11 or runs the pinned version through npx. The first run downloads packages and builds the headless Rust daemon. Build time depends on the toolchain and cache. Subsequent runs reuse the build.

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

## Local files

The workspace defaults to the checkout when launched with pnpm. Set `PINPOINT_WORKSPACE` to an existing absolute project directory to change it. Use the same directory for the MCP process.

| Location | Contents |
| --- | --- |
| `<workspace>/.pinpoint/pins.json` | Semantic pins, geometry, property diffs and comments |
| `~/.pinpoint/assets/` | Local font and image bytes named by SHA-256 and extension |
| `<workspace>/.pinpoint/patches/<slug>.css` | CSS overrides and relative references to copied `assets/` |
| `<workspace>/.pinpoint/patches/<slug>.json` | Mesh target, camera bookmark and transform changes |

Writeback creates or replaces the generated patch for that slug. It leaves application sources untouched. Import the CSS after the application's styles or read the mesh JSON in the owning scene. Use fonts and images you have permission to reuse. The local store and build outputs are ignored by Git.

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

[Scope](goal.md) · [Architecture](architecture.md) · [Dependency decisions](docs/dependencies.md) · [Handoff](tasklog.md) · [Source-available license](LICENSE.md)
