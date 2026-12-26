# <img src="docs/reticle.svg" width="32" alt=""> Pinpoint v0.1

Inspect a real DOM element or a Three.js surface. Move it, measure it and leave a note that a coding agent can read by name. All editing and Direct Writeback run locally, without AI or OCR.

## Playground

From a checkout with Node 24, pnpm 11 and a Rust toolchain installed, run `powershell -ExecutionPolicy Bypass -File scripts/install.ps1` on Windows or `bash scripts/install.sh` on macOS and Linux. After setup use `pnpm playground`.

## Antigravity

From the repository root, run `agy mcp add pinpoint node packages/mcp/dist/index.js` or use [the workspace configuration](.agents/mcp_config.json). Open `pinpoint://pins` or read a named resource such as `pinpoint://pins/hero-title`. Mention support depends on the client. Codex and Cursor can launch the same stdio server.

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

See [scope](goal.md), [architecture](architecture.md), [schema](schema-and-mcp.md), [handoff](tasklog.md) and [source-available license](LICENSE.md).
