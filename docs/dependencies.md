# Dependency decisions

Use MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause or ISC for direct and transitive dependencies. This applies to build tooling as well. Choose an allowed license where a dependency offers alternatives. For example, the locked UEFI support packages `r-efi` 5.3.0 and 7.2.0 offer MIT, Apache-2.0 or LGPL-2.1-or-later. Pinpoint selects MIT and takes no LGPL license. No GPL, AGPL or LGPL obligation is accepted.

## Approved Tauri exceptions • 26 December 2026

The project owner authorized exceptions only for required transitive dependencies of Tauri v2. The checker verifies actual dependency reachability from Tauri, its builder or global shortcut plugin, excludes direct dependencies, and pins the exact name, version and license in [the policy](../scripts/license-policy.mjs). Upgrades need review.

| Terms | Locked crates | Reason |
| --- | --- | --- |
| MPL-2.0 | cssparser 0.38.0, cssparser-macros 0.7.1, dtoa-short 0.3.5, selectors 0.41.0 | HTML and CSS parsing through tauri-utils and dom_query |
| MPL-2.0 | option-ext 0.2.0 | Tauri platform directories through dirs-sys |
| Zlib | foldhash 0.2.0, zlib-rs 0.6.10 | Hash collections and compression |
| Apache-2.0 WITH LLVM-exception | target-lexicon 0.13.5 | Native build target detection |
| Unicode-3.0 | icu_collections, icu_locale_core, icu_normalizer, icu_normalizer_data, icu_properties, icu_properties_data and icu_provider 2.4.0 | Internationalized URLs and identifiers |
| Unicode-3.0 | litemap 0.8.3, potential_utf 0.1.6, tinystr 0.8.5, writeable 0.6.4, yoke and yoke-derive 0.8.4, zerofrom and zerofrom-derive 0.1.8, zerotrie 0.2.5, zerovec 0.11.9 and zerovec-derive 0.11.7 | Unicode data, strings and storage |
| MIT AND Unicode-3.0 | unicode-ident 1.0.27 | Rust macro identifier tables, shared with Serde |

Run `node scripts/check-licenses.mjs` after a frozen installation. It reads installed pnpm production, development and optional dependencies and Cargo's locked all-target metadata. A missing license, malformed expression or unapproved required term fails the check. Platform-specific npm packages are checked on their corresponding CI runners. Inspect a path with `cargo tree --manifest-path src-tauri/Cargo.toml --target all -i CRATE`.

This repository distributes Pinpoint source. It does not vendor these crates. Preserve third-party license notices and source availability for covered dependencies when preparing a binary distribution.

## External Blender integration · 26 December 2026

The owner approved GPL-3.0-or-later for the standalone [pinpoint-blender](https://github.com/mrgrumpypug/pinpoint-blender) panel and its tests only. That separate checkout contains the Blender Python API calls. The main project neither bundles those scripts nor adds a GPL dependency. Its optional launcher uses a local Blender executable and a separately installed script. The application exchanges [versioned JSON](../schema-and-mcp.md) over loopback. Keep the two projects and their distribution terms separate. See [Blender’s Python script FAQ](https://www.blender.org/support/faq/) and [license guidance](https://www.blender.org/about/license/).

## Website artwork

The site serves its CSS, images and scripts locally. It uses system fonts, original rendered pushpins, a capture of Pinpoint’s Playground and the GrumpyPug footer signature. No analytics, font downloads or external runtime packages are required.

The [artwork credits and notices](../site/icons/NOTICES.txt) cover the website and README. The Three.js icon, original transparent MCP favicon and Microsoft Fluent Desktop Cursor include their upstream MIT notices. WHATWG publishes the DOM icon under its [CC0 dedication for static artwork](https://github.com/whatwg/whatwg.org/blob/main/resources.whatwg.org/README.md). Blender’s square application icon comes from its [official logo kit](https://www.blender.org/about/logo/) and identifies the product in the list. The Blender mark remains the Foundation’s property. No Blender code or GPL dependency accompanies it. The software dependency policy is unchanged.
