# Architecture decisions

## Run the inspector where the semantics live

The Tauri v2 desktop host serves as the local Rust daemon and displays the instrumented web app. A headless daemon can serve a browser session instead. React, TypeScript and Tailwind render a HUD in the same page as the inspected DOM. A cooperating Three.js renderer exposes its scene, canvas and camera. World intersections are converted into local mesh points for stable reprojection. No screen capture is required.

The bridge emits typed `AdapterMessage` values. An `OverlayLayer` consumes semantic selection and viewport updates. Pin records are serializable, never live DOM or scene references. Local rendering and patch application have no dependency on MCP. See [the adapter boundary](docs/ecosystem-pinpoint-mentorhud.md).

## One local authority

Rust owns the workspace store, asset staging, deterministic patch export, hotkey and change notifications. Bind HTTP and WebSocket to `127.0.0.1:47821`. Limit browser origins and hosts. Accept workspace-relative output only, never arbitrary client file paths. Store pins at `<workspace>/.pinpoint/pins.json` and staged assets in `~/.pinpoint/assets`. The host chooses the workspace using `PINPOINT_WORKSPACE` or its launch directory. Keep generated patches separate from source.

The Node MCP process speaks stdio to the editor and HTTP to the daemon. Offline reads use the same local JSON array. Resolve and file mutations go through the running authority. The schema and protocol live in [schema-and-mcp.md](schema-and-mcp.md).

## Native targets have their own coordinate systems

The Windows desktop build registers **Alt+Shift+U**. A dedicated worker opens a multithreaded COM apartment, hit-tests a physical cursor sample and returns serializable identity and geometry. A bounded queue and timeout protect the webview from a slow provider. COM objects drop before their apartment. Only the trusted main window receives the capture draft. The locate command accepts a saved slug and rechecks the full window and control identity. A successful result flashes a temporary outline. The client never invokes a control pattern. Headless and non-Windows builds omit the worker.

The [independent Blender companion](https://github.com/mrgrumpypug/pinpoint-blender) runs inside Blender. It raycasts a surface, saves a pin through HTTP and projects the local point inside the viewport. The Pinpoint checkout contains the data contract, client controls and a launcher for a separately installed script. Changing a proposal in the HUD has no effect on a scene until the user refreshes and approves it inside Blender. The host never writes a scene file.

The web badge layer resolves only DOM and Three.js pins. Windows and Blender records belong in the pin list and native properties editor. For all adapters, prefer a detached state to a speculative match. Geometry is a capture snapshot and never grants authority to act on a control.

## Public presentation

[The site](site/) is independent of the app bundle. GitHub Pages receives only this directory. The interactive sample operates on a local image in the visitor's tab, with no network connections from JavaScript. Pinpoint workspace files, personal scenes, the control worker and the MCP server stay outside the deployment. See [terms and privacy](docs/terms-and-privacy.md).

## Performance

Use animation-frame scheduling for pointer movement and projection. Persist on edits, avoid IPC for hover frames, dispose listeners and GPU objects on teardown. Treat frame rate and host RSS as profiling targets.

## RAM policy — all projects, including new applications

Explicit user instruction, reaffirmed 11 November 2026:

- Do not introduce arbitrary system-RAM safety reserves or free-RAM thresholds. Do not block admission, wait, pause, abort, disable a feature, or reduce requested quality because a physical-memory/commit snapshot or usage percentage crosses a guessed threshold. Let the operating system manage virtual memory/paging and let actual allocations determine success.
- Reserve host RAM only for a specific known workload we are deliberately protecting or scheduling. Document the owner/workload, evidence for the amount, lifetime/release point and explicit design reason. A generic "Windows needs headroom", an old 2 GiB/768 MiB constant, a model estimate alone, or preserving a legacy guard is not authorization.
- Keep memory telemetry nonblocking. Preserve proper ownership/unloading, streaming/chunking, cancellation, data integrity and handling of actual allocation/OOM failures. These do not justify adding a proactive RAM cutoff.
- Host RAM and GPU VRAM are separate; this instruction does not silently remove GPU-specific constraints or unrelated correctness/API/index limits. Do not disguise a RAM guard as a "budget", "preflight", "hardware admission" or "safety" rule.
- When encountering existing conflicting guards, report them as policy violations and follow the user's requested change scope. Do not restore them from old architecture/handoff/test expectations. Copy this policy into a new project's root instructions and architecture decisions when creating that project.
