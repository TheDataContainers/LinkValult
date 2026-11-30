---
name: parser-change
description: Use when changing how LinkVault reads LinkedIn saved-post cards, including selectors, author, headline or content extraction, URL and activity-ID normalization, media detection, hashtags, or dedupe keys. Keeps the extension content script and the web-studio parser in parity and lists the regression and real-page checks a parser change needs.
---

# Parser change

LinkVault reads the same LinkedIn markup in two places. They must agree, or a post scanned in the extension and the same HTML pasted into the web studio produce different records.

## Where the logic lives

| Concern | Extension (generated `content.js`) | Web studio |
| --- | --- | --- |
| Card discovery and field extraction | `generateContentJs` in `src/extension/generator.ts` | `parseLinkedInSavedPostsHtmlWithDiagnostics` in `src/extension/exporters.ts` |
| URN and activity-ID helpers | `sharedExtensionUtilsJs` in `src/extension/generator.ts` | helpers in `src/extension/exporters.ts` |
| Synthetic markup fixtures | `LINKEDIN_DOM_FIXTURES` in `src/extension/exporters.ts` (also served to the real content script by `scripts/design-smoke.mjs`) | same |
| Parser and exporter unit checks | | `scripts/audit-regressions.ts` |
| Real content script against routed fixture pages | `scripts/design-smoke.mjs` | |

Never edit `extension-dist/`. It is rebuilt from `src/` by `npm run build:extension`, and the guard hook blocks edits there.

## Steps

1. **Reproduce first.** Write the smallest synthetic card that shows the problem. Invent names, headlines, text and activity IDs. Never paste real LinkedIn HTML with personal data into the repo or a chat.
2. **Change both parsers.** Make the same behavioral change in `generateContentJs` and `parseLinkedInSavedPostsHtmlWithDiagnostics`. If only one side needs code, say why in the PR.
3. **Keep the identity rules.** Posts are deduplicated by LinkedIn activity ID, and the vault is the only record of known posts. A change to URL or URN normalization must keep existing vault records matching their rescans.
4. **Add regression coverage.**
   - Add or extend a fixture in `LINKEDIN_DOM_FIXTURES` for the new markup shape.
   - Add a parser assertion in `scripts/audit-regressions.ts`.
   - If scan behavior changes (counts, early exit, skipped known posts), add a fixture scan to `scripts/design-smoke.mjs` next to the existing "scan reads only rendered saved-post cards" checks.
   - Include hostile text: quotes, `<script>`, leading `=`, `+`, `-`, `@` in fields that reach CSV.
5. **Run the checks.** `npm run check`, then `npm run build`.
6. **Real-page validation.** Fixture scans do not prove the live layout matches. Ask the user to run steps 2 to 8 of `docs/TESTING.md` on their own logged-in account. Do not log in to LinkedIn yourself.
7. **Report.** Separate automated results, manual results, and anything skipped.

## Done when

- Both parsers produce the same record for every fixture.
- New fixtures and regressions fail without the change and pass with it.
- `npm run check` passes, and the PR names the manual steps that were run or skipped.
- No new permissions, network calls, or real personal data were added.
