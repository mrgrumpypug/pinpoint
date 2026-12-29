# Pinpoint v0.2 handoff

**26 December 2026** · [public main](https://github.com/mrgrumpypug/pinpoint) · [website](https://pinpoint.grumpypug.dev/) · [hosted checks](https://github.com/mrgrumpypug/pinpoint/actions)

This checkpoint adds read-only Windows UI Automation, Blender surface notes and reviewed transforms, a more tactile keyboard-accessible HUD, a public sample and a [SmartUI / MentorHUD handoff](docs/ecosystem-pinpoint-mentorhud.md). Keep the core usable offline, with no OCR or required AI connection. The [RAM policy](AGENTS.md) remains in force. Before continuing, read the project instructions and inspect the current diff.

## Custom domain and spacing · 29 December 2026

The [public website](https://pinpoint.grumpypug.dev/) uses the existing [GitHub Pages workflow](.github/workflows/pages.yml). GitHub stores the custom domain in the repository’s Pages settings. Porkbun serves a single `pinpoint` CNAME pointing to `mrgrumpypug.github.io` with a 600-second TTL. Leave the apex, wildcard and other subdomains alone. The README, design guide and canonical link use the new HTTPS address.

[Site styles](site/pinpoint.css) use spacing around the header, supported technologies, zoom and setup controls. Fine separators remain between adjacent expandable rows. The [README cover](docs/cover.png) follows the same treatment. The [site tests](scripts/site.spec.mjs) check the canonical URL. No application or protocol changes.

Local checks passed on Windows with `pnpm typecheck`, `pnpm test` (30), `pnpm build`, `node scripts/check-licenses.mjs`, Cargo check and test with `--manifest-path src-tauri/Cargo.toml` (15 passed, two interactive fixtures skipped) and `pnpm smoke` (13 passed). Verified layouts from 320 to 1440 pixels in light and dark mode and keyboard focus in forced colors. To check a deployment, confirm that both the former Pages URL and plain HTTP redirect to the HTTPS site, then try the sample and its five target links.

## Site polish · 27 December 2026

The [landing page](site/index.html) now uses the GrumpyPug footer credit from Genie3D. The [appearance switch](site/theme.js) follows the system until a visitor chooses light or dark. Browser storage is optional and saves only that preference. See the [design notes](docs/design.md) and [privacy guide](docs/terms-and-privacy.md). No desktop, bridge, protocol or dependency changes.

The owner requested official artwork in place of custom illustrations. The page and [README cover](docs/cover.png) now use the WHATWG DOM, Three.js, Blender and MCP marks and Microsoft’s Fluent Desktop Cursor for UI Automation. Keep the [source credits and notices](site/icons/NOTICES.txt) with the assets. The Blender icon opens blender.org and the text label still reveals local details. The [initial Linux run](https://github.com/mrgrumpypug/pinpoint/actions/runs/52054951539/job/160954481709) passed the website tests but timed out waiting for the Playground’s 3D pin after reload. The same test passed on the local rerun. Check the latest Actions run for the hosted result.

On Windows, `pnpm typecheck`, `pnpm test` (30), `pnpm build`, `node scripts/check-licenses.mjs`, Cargo check and test with `--manifest-path src-tauri/Cargo.toml` (15 passed, two interactive fixtures skipped) and `pnpm smoke` (13 passed, including five [site tests](scripts/site.spec.mjs)) all passed. Checked both themes at 23 viewport widths from 320 to 1440 px, keyboard switching, blocked storage and forced colors. The Pages workflow publishes the static site on push to main.

## What changed

| Area | Entry points and decisions |
| --- | --- |
| Windows | [UIA worker](src-tauri/src/uia/mod.rs), [desktop event client](src/uia.ts) and [native editor](src/NativeProperties.tsx). Start `pnpm desktop`, hover a control and press **Alt+Shift+U**. Review and save the draft. Locate checks the original window and control. |
| Blender | [Launcher](scripts/blender.mjs) and [companion at 9e2bcfd](https://github.com/mrgrumpypug/pinpoint-blender/tree/9e2bcfd94fd4ab69b0d102b07e0312ed8161fef0). With sibling checkouts run `pnpm blender --online-mode`. This allows networking for that Blender session. Capture a local XYZ mesh, edit in Pins, then Refresh and Apply in Blender. The user saves the scene. The approved GPL exception applies solely to the independent companion and its tests. |
| Protocol | [Shared schemas](packages/shared/src/index.ts), [Serde records](src-tauri/src/schema.rs), [writeback](src-tauri/src/patch.rs) and [MCP](packages/mcp/src/server.ts). Mixed records retain v0.1 data. Filter by `kind`. Old clients cannot read the new native kinds. |
| Interface | [HUD](src/PinpointHUD.tsx), [notes and search](src/StickyNoteLayer.tsx) and [Playground](playground/main.tsx). Search appears at six notes. The [observer fixture](scripts/fixtures/layer.tsx) demonstrates the event seam, including reopening a saved target before geometry. |
| Public assets | [README](README.md), [site](site/), [visual references](docs/design.md) and [terms](docs/terms-and-privacy.md). Only static site files go to Pages. No access to a visitor's local daemon. |

## Local release verification on Windows

| Command | Result |
| --- | --- |
| `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build` | Passed. 30 unit and protocol tests. The production injector, Playground and MCP built successfully. Rollup removed misplaced dependency annotations. |
| `node scripts/check-licenses.mjs` | Passed. 128 npm entries and 425 locked Cargo dependencies. 27 documented Tauri transitive exceptions. No GPL-family license selected in the host. |
| Cargo with `--manifest-path src-tauri/Cargo.toml` | Check and test passed. 15 desktop tests passed, with two interactive fixtures reserved for the Windows test. 12 headless tests passed. Formatting, Clippy with warnings denied and the embedded custom-protocol build check passed. |
| `pnpm test:windows` | Passed. Disposable controls exercised identity, privacy, movement, draft, save, reopen, attached and detached states. The test delivered WM_HOTKEY to its own registered manager. Physical keyboard delivery remains a manual check. |
| `pnpm test:blender` | Passed on Blender 5.3 with a temporary workspace. Real host save, proposal, explicit Apply, stale and locked guards, linked data, scene reload. Separate factory viewport test verified pick, orbit, bookmark and Undo. |
| `pnpm smoke` | 10 passed in 29.8 seconds. Includes an isolated local host, Chromium, MCP, injection, native exports, keyboard and search, the passive observer and the public sample. Site layouts reviewed from 320 to 1440 px. |

A short developer build drag sample recorded 143 animation-frame callbacks per second over 240 intervals and 34,775,040 bytes (33.2 MiB) of host working set. This excludes WebView2 subprocesses and does not measure sustained presentation rate. No memory admission thresholds were added.

The installed `agy mcp add --help` and registration helper dry run matched the [setup guide](README.md#connect-antigravity). No global editor configuration changed. Native mention completion in a connected IDE remains unverified. For the next project, use the [first exercise and its test](docs/ecosystem-pinpoint-mentorhud.md) in a separate prototype. No learning or tracking features ship here.

---

# Pinpoint v0.1 handoff · historical record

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
