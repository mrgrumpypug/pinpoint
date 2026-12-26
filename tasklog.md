# Pinpoint v0.1 handoff

**26 December 2026** · [mrgrumpypug/pinpoint](https://github.com/mrgrumpypug/pinpoint) · public · `main`

Implementation through `82969a3` passed all local gates on Windows. The repository is now public at the owner's request. Anonymous requests for the repository page and README both returned HTTP 200. The [source-available license](LICENSE.md) still applies.

## Run and inspect

In this installed checkout use `pnpm playground` for the browser or `pnpm desktop` for Tauri. Stop the running instance before switching. Both use `127.0.0.1:47821` for HTTP and WebSocket IPC. The default development page is `http://127.0.0.1:5173`. See the [README](README.md) for clean installs, standalone injection and MCP registration.

Select **Inspect**, lock the title and drag its edges. Use **Note** to name a pin, or right-click the image or a mesh. **Apply Direct Writeback** saves the pin and writes CSS or JSON plus any referenced assets under `.pinpoint/patches`. The project keeps generated overrides separate from source. Pin storage is local to the workspace and omitted from Git.

## Completed work

| Checkpoint | Contents |
| --- | --- |
| `234a827` | Source-available terms, entity exclusion, MVP scope, UI discipline, ownership, zero-OCR architecture and RAM policy |
| `94628cd` | pnpm workspace, Zod and Serde records, initial Tauri configuration and verified baseline |
| `c936179` | Dependency gate, exact Tauri exceptions and Tailwind utility compiler |
| `5fc27db` | MCP stdio and optional Streamable HTTP, live and offline store access, four resource families, five tools, workspace config and protocol tests |
| `2a41391` | Native shell, global shortcut, origin checks, atomic persistence, staged asset validation, local CSS and mesh writeback |
| `2008e12` | Shared checks for content-addressed asset paths and adapter-specific properties |
| `b44a17f` | Windows and Unix installation, Antigravity registration helper, process lifecycle and browser integration tests |
| `15a0cad` | DOM and Three.js adapters, isolated React HUD, eight DOM handles, text, media, container and mesh editors, semantic notes, live JSON and interactive lens |
| `83a39a3` | Platform matrix, installation and end-user documentation |
| `82969a3` | Standalone injection and cleanup test, compact handle hit areas, inline display preservation and mesh patch verification |

Four subagents covered the core, inspector, MCP and installer/QA workstreams. Three ran concurrently. The orchestrator built the shared foundation, license checks, Playground, standalone entry point and integrated the results. MentorHUD, gamification and learning modes remain deferred.

## Verification on Windows

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Passed with Node 24.19.0 and pnpm 11.24.0 |
| `pnpm typecheck` | Passed |
| `pnpm test` | 17 passed, including live MCP SDK clients, offline behavior, schema, selection geometry, raycasting and material ownership |
| `pnpm build` | Passed for the Playground, standalone injector and MCP. Rollup removed misplaced optimization annotations from Zod dependency comments. |
| `node scripts/check-licenses.mjs` | Passed. 127 installed npm entries and 425 locked Cargo dependencies. 27 owner-approved Tauri transitive exceptions. No GPL, AGPL or LGPL license selected. Both r-efi versions use the offered MIT option. See [dependency decisions](docs/dependencies.md). |
| `cargo check --manifest-path src-tauri/Cargo.toml` | Passed. The additional `--features custom-protocol --locked` check passed with the built frontend. |
| `cargo test --manifest-path src-tauri/Cargo.toml` | 10 passed with desktop enabled and the same 10 passed under `--no-default-features --locked` |
| `cargo fmt --manifest-path src-tauri/Cargo.toml --check` and `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets --locked -- -D warnings` | Passed |
| `pnpm smoke` | 5 passed in 19.8 s with Chromium and isolated local storage |
| Setup and registration | Windows PowerShell setup and Git Bash setup passed without launch. Verified the installed `agy mcp add --help` syntax, registration script with `-WhatIf` and real MCP sessions via the SDK. No global registration or interactive IDE mention test. |

The browser tests cover resizing, movement, a font upload, image replacement and focal changes, layout, scroll tracking, 3D orbit and reload, writeback, copied bytes, CSS and mesh patch parity, live sage resolution, offline MCP, daemon restart, and mounting and removing the standalone script on a plain page. Desktop and narrow browser layouts were visually checked. The application uses semantic data throughout.

The Windows Tauri debug window loaded the Playground, connected to the daemon, moved the heading and selected the lens nameplate. Alt+Shift+P was available before launch, registered while running and released on exit. Keyboard handling and WebSocket toggle delivery were exercised separately. A short script-driven drag sample measured about 138 animation-frame callbacks per second over 120 intervals and a 33,779,712-byte host working set (32.2 MiB). This sample excludes WebView2 subprocesses and does not establish sustained rendering performance on other systems. Cold install time depends on the Rust toolchain and cache.

## Outstanding verification and v0.2

- The [initial private run](https://github.com/mrgrumpypug/pinpoint/actions/runs/51895392678) was blocked by GitHub's billing check. After publication, the [public rerun](https://github.com/mrgrumpypug/pinpoint/actions/runs/51896442756/attempts/2) started executing on hosted runners. Billing settings were unchanged. See [Actions](https://github.com/mrgrumpypug/pinpoint/actions/workflows/ci.yml) for the latest per-platform results.
- Validate native resource discovery and `@slug` completion in a connected Antigravity session. The stdio server works independently of IDE-specific mention support.
- For v0.2, add a versioned Windows UI Automation target with stable element identity, bounds, DPI conversion and explicit detached-state tests. Keep discovery independent of overlay rendering.
- For the Blender bridge, define scene and object identity plus local/world hit coordinates and view state. Exercise orbit, transform and reload against a real Blender scene using the same semantic adapter contract. Preserve zero OCR and local-only operation.
