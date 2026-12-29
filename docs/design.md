# Pinpoint visual language

The person reviewing an interface should be able to point directly to the change, then read the exact measurement before handing it off. A warm work surface carries the content. The tools sit in a graphite strip. A vermilion outline always marks the active selection, even when a note uses another color.

[Try the sample](https://pinpoint.grumpypug.dev/) · [HUD styles](../src/hud.css) · [Playground](../playground/paper.css) · [Site styles](../site/pinpoint.css)

![The heading selected in a live local Playground session](../site/art/playground.png)

## What carries across surfaces

- Keep the original reticle, the five named colors and the `@slug`. The physical pin on the site uses a rounded body, metal tip and raised reticle. The HUD uses the outline mark so it stays legible at toolbar size.
- Start with paper `#F6F4EF` and ink `#16171A`. Keep chrome close to `#121316`, panels `#1A1C21`, rules `#2B2F38`, ink `#F2F1EC` and secondary text `#8E95A3`. Use the [canonical note colors](../packages/shared/src/index.ts) in records. Darken a label background or add an outline for contrast.
- Use Instrument Sans, Inter and system sans fallbacks. Measurements and snippets use JetBrains Mono or local monospace with tabular digits. All surfaces work without downloading fonts.
- Give raised controls a quiet top edge, a short shadow and a distinct pressed state. Recess text fields and segmented tracks. Reserve the strongest shadow for the floating editor. Keep the 52 px HUD clear of host controls. Use the grip or collapse action when the editor covers a target.
- The site follows the system theme until the visitor chooses the sun or moon. Use warm paper by day and graphite at night. Keep the [GrumpyPug signature](../site/art/grumpypug.svg) in the footer.
- Group the header, supported technologies, zoom tools and setup section with space. Keep fine rules between consecutive expandable rows and preserve focus outlines and selection handles.
- Use the publishers’ [original icons](../site/icons/NOTICES.txt) for the DOM standard, Three.js, Blender and MCP. Microsoft’s Fluent Desktop Cursor represents UI Automation. Keep each label beside its mark or directly below on small screens. All five labels reveal Pinpoint details. The Blender app icon links to [Blender](https://www.blender.org/) separately. Keep the README cover in sync.
- Keep visible keyboard focus, separate color names and pressed checks. Preserve square edge grips and round corner handles. Use Esc for dismissal and avoid decorative motion when reduced motion is requested.

## Reference decisions

| Public work | Application in Pinpoint | Check |
| --- | --- | --- |
| [Braun SK 4 by Dieter Rams and Hans Gugelot, SFMOMA](https://www.sfmoma.org/artwork/2011.223/) | Place related controls next to one another and let physical depth distinguish a control from a readout. | In the landing sample, find color, size and reset by shape. In the HUD, move between Note and Properties without losing the selection. |
| [Pentagram’s Citibank identity, partner Paula Scher](https://www.pentagram.com/work/citibank) | Repeat a simple identity cue across very different surfaces. Use the reticle in the compact toolbar, the cover and the pin cap. | Check the artwork at the GitHub column width and the actual small toolbar size. Keep long technical names out of the wordmark. |
| [Microsoft Fluent 2 elevation](https://fluent2.microsoft.design/elevation) | Reserve larger shadow spreads for tools that move above the document. Use fine borders at rest. | Verify that the toolbar, pressed selection and editor remain distinguishable on light and dark content and in forced colors. |

The [Genie3D](https://genie3d.grumpypug.dev/) footer supplies the GrumpyPug wordmark and studio credit. The Pinpoint artwork and interface are original. There is no vendor affiliation. The local sample and app are separate. [Browser checks](../scripts/site.spec.mjs) cover sample interactions, appearance, responsive widths, keyboard focus and reduced motion.
