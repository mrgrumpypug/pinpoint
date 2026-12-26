# Pinpoint contributor contract

Codex, Antigravity and Cursor agents should read `tasklog.md`, `goal.md` and `schema-and-mcp.md` before editing.

- Zero OCR. Use DOM identities, geometry, Windows accessibility providers and scene intersections. No screenshot interpretation, coordinate guessing, remote inference or required AI connection.
- Local editing, persistence and Direct Writeback must work with every MCP client disconnected.
- Only MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause or ISC. The sole exceptions are the approved Tauri transitive crates in `docs/dependencies.md`. Check the transitive graphs, including build tools. No GPL, AGPL or LGPL use. Report exceptions, never mask a failed check.
- The orchestrator owns root files, docs, workspace lock and `packages/shared`. Core owns `src-tauri`. Inspector owns `src` and `packages/bridge`. MCP owns `packages/mcp` and `.agents/mcp_config.json`. DX owns `playground`, `scripts` and `.github`. Coordinate changes to other paths via the orchestrator. Never stage or reset another agent's edits.
- Follow `.agents/skills/pinpoint-ui-discipline/SKILL.md`. Keep adapters independent of rendering and tools.
- Keep the Blender panel and its tests in [their own repository](https://github.com/mrgrumpypug/pinpoint-blender). The owner's GPL exception applies to that separate project only. This host exchanges JSON and may launch a user-installed external script. Never vendor it or import Blender modules here.
- Run `pnpm typecheck`, `pnpm test`, `pnpm build`, `node scripts/check-licenses.mjs`, `cargo check --manifest-path src-tauri/Cargo.toml` and `cargo test --manifest-path src-tauri/Cargo.toml`. Exercise the local smoke test after integration.
- Handoff with changed paths, commands, results, risks and next steps. The orchestrator records the integrated state in `tasklog.md` before pushing to main. Never commit user pins, staged assets or credentials.

## RAM policy — all projects, including new applications

Explicit user instruction, reaffirmed 11 November 2026:

- Do not introduce arbitrary system-RAM safety reserves or free-RAM thresholds. Do not block admission, wait, pause, abort, disable a feature, or reduce requested quality because a physical-memory/commit snapshot or usage percentage crosses a guessed threshold. Let the operating system manage virtual memory/paging and let actual allocations determine success.
- Reserve host RAM only for a specific known workload we are deliberately protecting or scheduling. Document the owner/workload, evidence for the amount, lifetime/release point and explicit design reason. A generic "Windows needs headroom", an old 2 GiB/768 MiB constant, a model estimate alone, or preserving a legacy guard is not authorization.
- Keep memory telemetry nonblocking. Preserve proper ownership/unloading, streaming/chunking, cancellation, data integrity and handling of actual allocation/OOM failures. These do not justify adding a proactive RAM cutoff.
- Host RAM and GPU VRAM are separate; this instruction does not silently remove GPU-specific constraints or unrelated correctness/API/index limits. Do not disguise a RAM guard as a "budget", "preflight", "hardware admission" or "safety" rule.
- When encountering existing conflicting guards, report them as policy violations and follow the user's requested change scope. Do not restore them from old architecture/handoff/test expectations. Copy this policy into a new project's root instructions and architecture decisions when creating that project.
