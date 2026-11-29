# 0003. Generate the extension from TypeScript

- **Status:** Accepted
- **Date:** 2026-11-29
- **Implemented by:** `getAllExtensionFiles()` in [`src/extension/generator.ts`](../../src/extension/generator.ts), [`src/extension/uiRuntime.ts`](../../src/extension/uiRuntime.ts), [`src/extension/theme.ts`](../../src/extension/theme.ts), [`scripts/export-extension.ts`](../../scripts/export-extension.ts)

This record documents a decision already in effect when it was written.

## Context

The extension must ship plain JavaScript, HTML, and CSS that Chrome loads directly, with no remote code. The web studio also shows the extension's source and lets users download a copy with their own pacing and column settings. Keeping a hand-written extension folder and a separate web copy would let the two drift.

## Decision

TypeScript in `src/extension/` is the single source of the extension.

- [`generator.ts`](../../src/extension/generator.ts) produces the manifest, `content.js`, `background.js`, and the popup and dashboard pages as strings through `getAllExtensionFiles(config)`.
- [`uiRuntime.ts`](../../src/extension/uiRuntime.ts) holds runtime code shared by the popup and dashboard, including the scan session (timeouts, tab reload detection, discarded-tab wake-up) and the two-click confirmation for destructive actions.
- [`theme.ts`](../../src/extension/theme.ts) holds the light and dark theme CSS and the theme switcher.
- [`scripts/export-extension.ts`](../../scripts/export-extension.ts) writes `extension-dist/`. `scripts/export-cws-assets.ts` writes `cws-assets/`. The web studio calls the same generator.
- `extension-dist/`, `cws-assets/`, `dist/`, and `smoke-output/` are generated, ignored by Git, and never edited by hand. Fix the source and rebuild.

**Parser parity.** The web studio parser, `parseLinkedInSavedPostsHtmlWithDiagnostics()` in [`src/extension/exporters.ts`](../../src/extension/exporters.ts), must match the selectors and canonical URL logic in the generated `content.js`. Any change to one must be made to the other in the same pull request ([`CONTRIBUTING.md`](../../CONTRIBUTING.md), [`AGENTS.md`](../../AGENTS.md)).

## Consequences

- One edit updates the popup, the dashboard, the store package, and the web studio download.
- Generated scripts live in template strings, so TypeScript does not type-check their contents. `npm run check` runs `node --check` on every generated `.js` file and then exercises them in Chromium.
- [`generator.ts`](../../src/extension/generator.ts) is large (over 5,000 lines), and editors give little help inside template strings.
- Parity is partly manual. `LINKEDIN_DOM_FIXTURES` in `exporters.ts` are fed to the real `content.js` by [`scripts/design-smoke.mjs`](../../scripts/design-smoke.mjs), and [`scripts/audit-regressions.ts`](../../scripts/audit-regressions.ts) covers the `exporters.ts` helpers. No test compares the two parsers output for output.
- Reviewers should reject pull requests that edit generated directories.

## Alternatives considered

- **Hand-written extension folder checked into Git:** simplest to read, but the web studio would need its own copy. Rejected.
- **Bundle the extension from modules with esbuild or Vite:** would give type checking and let `content.js` and the web parser share one module, removing the parity obligation. Candidate for later; needs validation that the web studio can still package a configured copy. See [`docs/product/ROADMAP.md`](../product/ROADMAP.md).
