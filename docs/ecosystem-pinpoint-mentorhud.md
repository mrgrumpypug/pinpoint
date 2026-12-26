# SmartUI / MentorHUD · engineering handoff

**Status on 26 December 2026** · Pinpoint v0.2 is the working inspector. This document proposes a first experiment for the next project. Pinpoint ships no tutor, learning profile, scoring system or coaching service.

**Start with one local task.** In the Playground, ask someone to widen the Helix 50 heading by 24 px. Keep a single hint near the selected element. Update the amount remaining as they drag. Close the hint on dismissal. The same exercise should work using the keyboard, without a model, screenshot, saved pin or network account.

## What already works

| Surface | Identity and measurement | Where to draw | Failure to expect |
| --- | --- | --- | --- |
| DOM | Selector, tag, page path and optional source hint. The bridge reads the live element bounds in CSS pixels. | Shadow-root layer in the cooperating page | Navigation, replaced nodes, missing selectors or a hidden element |
| Three.js | Named mesh path, ray intersection, local point, world normal and camera | Project the local point with the current renderer and camera | Missing context, changed hierarchy, hidden or removed mesh |
| Windows UIA | User-triggered capture in the Windows desktop build. Saved lookup rechecks the original window and control. | A short native outline on successful lookup | A provider may omit metadata, time out or expose a different tree after an update |
| Blender | The [separate panel](https://github.com/mrgrumpypug/pinpoint-blender) uses scene and object UUIDs, a face hit, a local point and a view bookmark | Blender's own viewport callback | Duplicated IDs, changed mesh data, unavailable camera or deformation |

The two native adapters deliver **snapshots** to the HUD. They do not stream hover, application activity, learning progress or Blender viewport frames. A desktop rectangle or Blender region point must never become a page position. Pinpoint's web overlay cannot draw over arbitrary applications.

## Working entry points

1. From an installed checkout run `pnpm playground`. Inspect the heading, drag its east handle and compare the width delta with the live JSON panel. Close the host before running tests.
2. Run `pnpm exec playwright test scripts/playground.spec.mjs -g "passive overlay"` after installing Chromium. The [fixture](../scripts/fixtures/layer.tsx) mounts a real observer using the [React entry point](../src/PinpointHUD.tsx). The [test](../scripts/playground.spec.mjs) checks hover, lock, geometry, clear, reopen and disposal.
3. For native behavior, see [Windows integration](../scripts/test-windows.mjs) and [the Blender tests](https://github.com/mrgrumpypug/pinpoint-blender#tests). Start with [sample records](../scripts/fixtures/native-pins.json) before testing live windows or scenes.

| Seam | What to reuse |
| --- | --- |
| [Shared types](../packages/shared/src/index.ts) · [wire format](../schema-and-mcp.md) | `Target`, `Geometry`, `AdapterMessage` and `OverlayLayer`. Narrow on `target.kind` before accessing adapter-specific fields. |
| [Inspector](../packages/bridge/src/inspector.ts) | `connectInspector` installs event handlers on a cooperating page. It expects callbacks and returns a teardown function. Use it alone or pass a layer to `PinpointHUD`. Do not mount both inspectors on one page. |
| [DOM](../packages/bridge/src/dom.ts) · [Three.js](../packages/bridge/src/three.ts) | `resolveHit`, `hitRect` and `anchor` recover live references and projection. Keep those references on the owning surface. |
| [HUD events](../src/PinpointHUD.tsx) | A stable `layer` object receives events. `onSelectionChange` reports the draft or null. `onPinsChange` includes the full workspace, so leave it disconnected for an exercise. The classic injector mounts the default HUD with no custom observer. |
| [Keyboard and geometry](../src/SelectionBox.tsx) · [math](../src/model.ts) | Use the same signed deltas for pointer and keyboard input. Arrows move, Ctrl resizes, Shift steps 10 px. |
| [Native lookup](../src-tauri/src/uia/mod.rs) · [external launch](../scripts/blender.mjs) | Preserve explicit intent, privacy checks and separation of processes. Use saved identities for lookup. Keep Blender API code in the separate GPL project. |

## Event contract and first acceptance test

```mermaid
sequenceDiagram
    participant U as User
    participant I as Pinpoint inspector
    participant L as Future local observer
    U->>I: Inspect heading
    I->>L: hover then lock with target and rect
    I->>L: geometry with initial bounds
    U->>I: Drag edge or resize by keyboard
    I->>L: geometry with signed delta
    L-->>U: Remaining width or completion
    U->>I: Dismiss
    I->>L: clear
    I->>L: dispose on unmount
```

- **Lock** only an intended `web-dom` target on the correct page with selector `#hero-title` and tag `H1`. Hover is a transient preview. A clear can occur between hover and lock. Reopening a saved pin also emits its target before geometry.
- **Measure** using `geometry.delta.width`. It is the total change from the original lock, so never sum successive messages. Begin with a fresh selection or record the first value when reopening a changed pin. Ignore geometry received without a matching lock.
- **Confirm** when the user has widened the heading by 24 CSS px and left x, y and height unchanged. For 19 px show “5 px wider”. For 27 px show “3 px narrower”. Verify the actual rendered width too, since an application style can constrain the element. Do not pass an exercise solely because an old saved pin already has the desired value.
- **Recover** if the node disappears, the viewport changes, a clear arrives or the user switches targets. Reset the exercise and invite reselection. Never guess from a stale position. Use `dispose()` to cancel frame callbacks and release DOM references.
- **Test** both a drag and two Ctrl+Shift+Right steps plus four Ctrl+Right steps. Exercise wrong target, overshoot, undo, Esc, removal, keyboard focus, 200% zoom, reduced motion and repeated mount/unmount. Treat a prompt that hides the handle as a failure.

## Design and data boundaries

Keep instructions in a separate, dismissible layer. Use the existing [design notes](design.md) for contrast, focus rings and elevation. Keep the task target visible. Announce milestones to assistive technology without reading every pointer frame aloud. Avoid moving focus during drag.

Start with in-memory task state. The Pinpoint pin store describes edits, and a resolved pin describes project work. Neither is evidence of learner proficiency. Never infer identity, retain a click history or pass a private workspace to a tutor. If a later project needs persistence, design its consent, deletion, storage and export controls separately.

**First milestone** — a separate local prototype that owns only the prompt, progress calculation and teardown. Keep the inspector usable with the prototype absent. Prove the DOM exercise before attempting orbit-dependent 3D guidance. Native coaching would need separate surface-specific contracts and an explicit activation model.

For a new repository, carry forward the [RAM policy](../AGENTS.md#ram-policy--all-projects-including-new-applications) in its root instructions and architecture decisions. Check [reuse terms](terms-and-privacy.md) before copying source. Pinpoint and the public Blender panel have different licenses.
