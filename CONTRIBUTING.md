# Contributing to LinkVault

Thank you for helping keep **LinkVault** fast, privacy-preserving, and resilient!

## Principles

1. **Zero Telemetry & Zero Remote Code**: Never introduce analytics, external API calls, or remote script loading inside the Chrome extension (`src/extension/generator.ts`).
2. **Least-Privilege Permissions**: Keep `manifest.json` scoped strictly to `https://www.linkedin.com/my-items/*`, `activeTab`, `scripting`, `storage`, and `downloads`.
3. **Parser Parity**: Whenever updating DOM extraction selectors or canonical URL logic in `src/extension/generator.ts` (`content.js`), mirror the exact update inside `parseLinkedInSavedPostsHtml` in `src/extension/exporters.ts`.

## Local Development

```bash
npm install
npm run dev              # Web landing page & studio on http://localhost:3000
npm run build:extension  # Generates unpacked Chrome extension in extension-dist/
npm run lint             # TypeScript check (tsc --noEmit)
npm run check            # Smoke test: build + syntax-check + headless load (run before every PR)
npm run build            # Production Vite build
```

## Reporting LinkedIn DOM Changes

LinkedIn periodically updates its saved-posts markup. Please use the **DOM Selector Broken** issue template and strip any personal messages or private profile information before sharing HTML snippets.
