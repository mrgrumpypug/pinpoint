# Using and sharing Pinpoint

## Two independent projects

| Project | Distribution terms | What it contains |
| --- | --- | --- |
| [Pinpoint](../LICENSE.md) | Source-available dual license from Filip Pfeifer | Inspector, native Windows adapter, data contracts, local host, launcher, MCP and website |
| [Pinpoint for Blender](https://github.com/mrgrumpypug/pinpoint-blender) | [GPL-3.0-or-later](https://github.com/mrgrumpypug/pinpoint-blender/blob/main/LICENSE) | Blender Python panel and its tests, in a separate checkout |

For Pinpoint, eligible personal, educational, research and other non-commercial use is free subject to the license conditions. Commercial use, paid redistribution, SaaS hosting and charging users for a product incorporating Pinpoint require a separate written Commercial Revenue-Share License from Filip Pfeifer. The license excludes Anthropic, PBC, its parent, subsidiaries, affiliates and contractors acting on its behalf. Preserve the required notices and identify modifications. The [full text](../LICENSE.md) governs.

GitHub's public repository terms include platform permissions for viewing and forking. See [GitHub Terms of Service, section D](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#d-user-generated-content). A public repository cannot technically prevent access by a particular entity. The Pinpoint project restrictions describe the rights offered by its author. Do not promise that publication blocks copying, training or other downstream activity.

The companion has its own license, including redistribution rights independent of the host's terms. The author approved this exception specifically for the standalone panel and tests. Its use of Blender’s Python API is why the projects are published separately. See [Blender’s FAQ on scripts](https://www.blender.org/support/faq/) and the [dependency inventory](dependencies.md). Do not combine the two source trees in an installer without reviewing distribution terms, third-party notices and source obligations. This guide describes the project arrangement and does not provide legal clearance.

## What leaves a window

- **Playground and injected HUD.** A browser preview measures elements on a cooperating page. Selecting a file stages its bytes under `~/.pinpoint/assets/` even if the draft is later dismissed. Saved records may include page paths, selectors, source hints, filenames and original media URLs. Do not pin private URLs or stage content you lack permission to reuse.
- **Windows.** A hotkey creates a draft from the UI Automation provider. Pinpoint skips flagged password controls, titles and value reads. Application names, IDs, control classes, bounds and certain action labels can still be sensitive. Review the draft before saving. Keep the host and inspected application at normal privileges.
- **Blender.** A successful surface pick sends semantic metadata and note fields over loopback. The companion assigns IDs to the local scene and object. It never uploads the scene. The optional `--online-mode` flag enables networking for that entire Blender session, including other active add-ons. Review external scripts before launching.
- **Local clients.** Only authorize trusted development origins and local software. Loopback and origin checks do not isolate mutually untrusted local users or processes. The host exposes workspace-wide data and write operations. The companion reads the list on refresh. MCP can also read pins from disk with the host stopped. A connected IDE can transmit the data under its own settings. Pinpoint itself makes no model calls.
- **Public site.** GitHub Pages serves static assets. The page follows the system theme until you choose light or dark mode. It saves only that choice in browser local storage when available. The example image resets on reload. The site does not discover a host, set analytics cookies or request workspace data. Clipboard writes require a button press. See the [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) for hosting information.

## Local cleanup

Stop the host first. Back up any work you want to keep. The workspace's `.pinpoint/pins.json` holds notes and `.pinpoint/patches/` holds generated files and asset copies. Staged originals live in the shared user directory `~/.pinpoint/assets/` and can belong to several projects. Only remove unneeded data after checking references. Saved Blender UUIDs are custom properties in the scene and on the object. Removing them breaks reattachment. None of these project files belongs in public issue reports.
