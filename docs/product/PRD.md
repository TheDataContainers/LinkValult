# LinkVault product requirements (v2.2)

- **Status:** Current for v2.2, the first public release. Last reviewed 2026-11-29.
- **Owner role:** Maintainer
- **Related:** [`PRODUCT.md`](../../PRODUCT.md) (short brief), [roadmap](ROADMAP.md), [metrics](METRICS.md), [risks](RISKS.md), [decision records](../decisions/README.md)

## 1. Problem

LinkedIn lets members save posts, but the Saved Posts page is a single, slow-scrolling feed. It has no search, no notes, no tags, and no export. Posts that people save to come back to are hard to find again, and the collection is lost to them if they stop using LinkedIn or a post is removed.

Existing workarounds either copy posts by hand or hand the user's LinkedIn session to a cloud scraper. Many people will not accept the second option for privacy reasons.

LinkVault solves this locally: one click copies the user's own saved posts into a vault in their browser, where they can search, annotate, and export them.

## 2. Target users

These are segments, not personas. They describe needs the product is designed for. They are not based on user research, which has not been done yet.

| Segment | Need | Main formats and features |
| --- | --- | --- |
| Note-takers using Obsidian or Notion | Move saved posts into an existing knowledge base | Obsidian ZIP with frontmatter and author backlinks, Notion CSV |
| Spreadsheet and data users | Sort, filter, or analyze saved posts outside LinkedIn | CSV, JSON, PostgreSQL DDL and upsert script |
| Privacy-conscious users | A backup that never leaves their machine | Local storage, Privacy & Data Safety view, Wipe |
| Heavy savers | Find and triage hundreds or thousands of posts | Search, filters, reading status, notes, incremental scans |

The primary acquisition channel is the Chrome Web Store, so the first-time store visitor is the default audience for copy and onboarding ([`PRODUCT.md`](../../PRODUCT.md)). Developers who build from source and contributors are a secondary audience served by [`README.md`](../../README.md) and [`CONTRIBUTING.md`](../../CONTRIBUTING.md).

## 3. Jobs to be done

1. When I have saved many LinkedIn posts, I want a copy of all of them on my machine, so I do not depend on LinkedIn's feed to find them.
2. When I save new posts, I want to add only the new ones, so updating my archive is quick.
3. When I look for a post I saved, I want to search and filter, so I can find it in seconds.
4. When I decide what to read or act on, I want to mark status and write notes, so the archive becomes a working list.
5. When I use other tools, I want to export in their format without learning scanner terms, so the posts fit my workflow.
6. When I care about privacy, I want to see what is stored and delete it, so I can trust the tool.

## 4. Scope of v2.2

### In scope

- Chrome Manifest V3 extension with a Scan-first popup and a full-tab Vault (Vault, Settings, Privacy, Guide).
- User-triggered scanning of the Saved Posts page, with incremental sync, Stop, Retry, and error recovery.
- Local vault in `chrome.storage.local` with search, filters, reading status, notes, and locally computed topic and intent tags.
- One Export menu: CSV, Notion CSV, Obsidian ZIP, JSON, Markdown, AI context Markdown, RAG JSONL, and Copy Markdown.
- Import of LinkVault JSON and CSV exports.
- Privacy & Data Safety view: storage byte count, raw JSON inspector, Wipe.
- Light, dark, and automatic themes.
- Web studio (React/Vite): product page, pasted-HTML parser, configuration, extension source view, and configured download.

### Out of scope for v2.2

- Browsers other than Chrome. Other Chromium browsers may work but are not tested.
- Localization. The UI is English only.
- Any LinkedIn page other than Saved Posts.
- Editing post content, or writing anything back to LinkedIn.

## 5. Non-goals

These follow from the accepted decision records and will not be added without superseding them:

- Servers, accounts, cloud sync, or cloud backup ([ADR 0001](../decisions/0001-local-first-no-server.md)).
- Calls to AI or other third-party APIs ([ADR 0001](../decisions/0001-local-first-no-server.md)).
- Analytics, telemetry, or crash reporting ([ADR 0004](../decisions/0004-no-telemetry-measure-outcomes-externally.md)).
- Permissions beyond `scripting`, `storage`, `downloads`, and the saved-items host pattern ([ADR 0002](../decisions/0002-least-privilege-permissions.md)).
- Background, scheduled, or automatic scanning ([ADR 0005](../decisions/0005-accept-linkedin-dom-dependency.md)).

## 6. Functional requirements

"Automated" names a check printed by `npm run check`. Quoted text is the exact pass message from [`scripts/smoke-test.mjs`](../../scripts/smoke-test.mjs) or [`scripts/design-smoke.mjs`](../../scripts/design-smoke.mjs). "Manual" names a step in [`docs/TESTING.md`](../TESTING.md) under "Manual LinkedIn test". Automated scans use local LinkedIn-shaped fixtures, not the live site.

| ID | Requirement | Acceptance criteria | Proof |
| --- | --- | --- | --- |
| FR-1 | Scan starts only from a user click on an open Saved Posts tab | Scan in the popup on the Saved Posts page injects `content.js` if needed, shows a climbing count, and saves posts to the vault | Automated: "popup injection failure releases controls; Retry scans a real DOM fixture and saves its post". Manual: steps 3 and 4 |
| FR-2 | Only the user's saved-post cards are read | Hidden routes (Feed, My Network) are ignored. Author, URL, age, and headline are correct | Automated: "scan reads only rendered saved-post cards, skips hidden routes, and keeps age over connection degree". Manual: step 5 (compare five posts) |
| FR-3 | Repeat scans never duplicate posts | Rescanning the same page keeps one copy per post. A new saved post is the only one parsed. Distinct activity IDs never merge | Automated: "four scans of the same saved posts keep one vault copy each; label counts vault posts", "a newly saved post is the only one parsed; known posts are skipped by activity ID", "background merge never collapses posts whose activity IDs differ". Manual: step 7 |
| FR-4 | Incremental sync stops early when caught up | With incremental sync on, a run of known posts ends the scan with "Up to date", not an error. With it off, a full scan reaches new posts below known ones | Automated: "incremental early exit shows Up to date, not a layout error", "full scan scrolls through pages of only-known posts until the feed is truly idle". Manual: step 7 |
| FR-5 | Clear and rescan restore the vault | After Clear, the next scan imports posts again. Clear during a scan stops it and no stale post is written back | Automated: "after the vault is cleared, a rescan imports the saved posts again", "Clear during an active scan stops the scan and no scanned post is resurrected" |
| FR-6 | Scans fail clearly and recover | Injection failure, an unresponsive tab, and a tab reload each end the scan with an error panel and re-enable Scan. Retry and Stop work. A discarded tab is reloaded and scanned | Automated: "an unresponsive scan request times out and releases the controls", "reloading the LinkedIn tab interrupts cleanly; Retry and Stop both work", "Workbench scan, tab-reload error, Retry, and zero-result guidance work", "Workbench scan reloads a discarded Saved Posts tab and scans it instead of failing on host access". Manual: steps 4 and 8 |
| FR-7 | A zero-result scan points to a layout change | The error says LinkedIn may have changed its layout and links to the `dom-selector-broken` issue template | Automated: "zero-post scan shows layout-change guidance and the issue template" |
| FR-8 | First run explains what to do | An empty vault hides summary, filters, exports, and Clear, and shows three steps and one call to action. A filtered-empty list is not treated as first run | Automated: "empty vault hides KPIs, filters, exports, and Clear; shows three steps and one CTA", "Clear requires two clicks, expires after four seconds, and restores onboarding" |
| FR-9 | Users can find, triage, and annotate posts | Search and filters narrow the list. Notes and reading status persist per post | Automated: "rapid notes edits across different posts are flushed per post, not lost". Manual: step 6 |
| FR-10 | Export in every supported format from one menu | The Export menu offers all formats listed in section 4. CSV cells that could run as formulas are neutralized. Obsidian file names are unique and safe | Automated: the design check asserts the Export menu is present; "generated CSV exports guard formula cells behind leading control characters"; "audit regression unit tests" (Obsidian file names, ZIP entry names, CSV round trip). Manual: step 5, and release checklist section 3 (open CSV in a spreadsheet, extract the Obsidian ZIP) |
| FR-11 | Import LinkVault exports safely | JSON and CSV imports coerce wrong types, reject records with no identity, report counts, and never break rendering | Automated: "wrong-typed import records are coerced or rejected with feedback; dashboard keeps rendering", "dashboard renders sanitized posts even when storage holds wrong types" |
| FR-12 | Destructive actions need confirmation | Clear, Reset, and Wipe need a second click within four seconds. Arming one disarms the others | Automated: "Clear requires two clicks, expires after four seconds, and restores onboarding", "Workbench checkpoint Reset and Wipe require confirmation; Wipe expires after four seconds". Manual: step 6 |
| FR-13 | Storage problems are visible | A failed save shows a dismissible banner. An import that cannot be saved reports an error. A warning appears above 8 MB | Automated: "write-error banner appears after a failed save", "write-error banner dismisses", "a failed storage write surfaces as an import error instead of a silent ok", "imports succeed again once storage pressure is resolved", "8 MB storage warning toggles on/off" |
| FR-14 | Users can inspect and delete their data | Privacy & Data Safety shows stored bytes and raw JSON. Wipe removes posts, checkpoints, and settings | Automated: Wipe is covered by FR-12. Manual: open the Privacy view and confirm the byte count and inspector (not yet a numbered step in `docs/TESTING.md`) |
| FR-15 | Theme choice | Auto, Light, and Dark are available and persist | Automated: the design check sets the light theme and asserts it applies to both pages and is marked pressed. Dark mode contrast is not asserted |
| FR-16 | Web studio builds and runs | `npm run build` succeeds. The studio parses pasted Saved Posts HTML and downloads a configured extension | Automated: CI runs `npm run build`, and `tsc` covers the components. Manual: `npm run dev` and try the parser and download. No browser test covers the studio |

## 7. Non-functional requirements

| ID | Requirement | Proof |
| --- | --- | --- |
| NFR-1 | Privacy: the extension sends no data to any server. Extension pages use CSP `connect-src 'self'` | CSP is set in `generateManifestJson()`. Automated: "explicit extension CSP" (asserts `script-src 'self'`; `connect-src` is not asserted separately). Policy: [`PRIVACY.md`](../../PRIVACY.md), [ADR 0001](../decisions/0001-local-first-no-server.md) |
| NFR-2 | Permissions match the documented set exactly | Automated: "permissions and host access exactly match the documented boundary", "unlimitedStorage permission removed", "activeTab permission removed", "no overlapping content-script matches". See [ADR 0002](../decisions/0002-least-privilege-permissions.md) |
| NFR-3 | No remote code. All assets and their licenses ship in the package | Automated: "upload ZIP exactly matches the fresh extension build", "ZIP includes the project MIT license", "ZIP contains full license: ..." for each bundled font and fflate |
| NFR-4 | Scale: 5,000 posts fit in local storage without `unlimitedStorage` | Automated: "5,000 unique posts save to chrome.storage.local". This seeds storage directly. It does not measure scan time or Vault rendering speed at that size |
| NFR-5 | Hostile text and URLs are inert | Automated: "dashboard renders hostile HTML and quotes as plain text", "popup renders hostile HTML and quotes as plain text", CSV formula guard (FR-10), and URL checks in "audit regression unit tests" (for example `javascript:` links are dropped) |
| NFR-6 | Accessibility: text and primary buttons meet WCAG AA contrast, and keyboard focus is visible | Automated: "AA token contrast and keyboard focus: ..." asserts a ratio of at least 4.5:1 for muted text on four surfaces and for primary buttons, in the light theme, and a focus outline of at least 3 px. Screen reader use is not tested |
| NFR-7 | Pages load without errors | Automated: "popup.html loads with no errors", "dashboard.html loads with no errors", and the scan popup's error log must stay empty |
| NFR-8 | Release package integrity | Automated: "upload ZIP version matches package.json", "upload ZIP checksum matches", store PNG size and format checks. Manual: re-download and verify the release asset ([release checklist](../RELEASE_CHECKLIST.md) section 4) |
| NFR-9 | Store metadata fits limits and states non-affiliation | Automated: "description carries the non-affiliation line", "description is N/132 chars" |
| NFR-10 | Usability: a new user can Scan, open the Vault, and export CSV in under two minutes | Manual: timed run on the real page. Not automated |
| NFR-11 | Polite scanning: default scroll delay of 1,800 ms, user-triggered only | `DEFAULT_EXTENSION_CONFIG` in [`src/extension/types.ts`](../../src/extension/types.ts). See [ADR 0005](../decisions/0005-accept-linkedin-dom-dependency.md) |

## 8. Dependencies

- **LinkedIn Saved Posts markup.** Undocumented and subject to change ([ADR 0005](../decisions/0005-accept-linkedin-dom-dependency.md)).
- **Chrome extension platform.** MV3 APIs `scripting`, `storage`, `downloads`, and `tabs`, and Chrome behaviors such as Memory Saver tab discards.
- **Chrome Web Store.** Developer account, policy review, and the dashboard used for [metrics](METRICS.md).
- **GitHub.** Hosting, issues, releases, Actions, and the public privacy-policy URL. The URL returns 404 while the repository is private.
- **npm packages.** React, Vite, Tailwind, `jszip` (web studio), font packages, and Playwright for tests. A copy of `fflate` is embedded in [`src/extension/bundledAssets.ts`](../../src/extension/bundledAssets.ts) separately from the npm dependency.
- **Toolchain.** Node 22 and npm with `package-lock.json`.

## 9. Open questions

1. Resolved: [`PRIVACY.md`](../../PRIVACY.md) and the store guide state that Chrome widens the declared path to the whole origin, and describe where LinkVault's code actually runs ([ADR 0002](../decisions/0002-least-privilege-permissions.md)).
2. Resolved: the launch build ships as 2.2.0. The `v2.1.0` tag is kept but never published as a release (see [`CHANGELOG.md`](../../CHANGELOG.md)).
3. Should automated tests open every export format, not only CSV and the Obsidian helpers?
4. How fast is the Vault with 5,000 posts on a typical laptop? No measurement exists.
5. Does the extension work with a screen reader? Should a manual check be added to `docs/TESTING.md`?
6. If the repository cannot become public before submission, where should the privacy policy be hosted?
7. What should a user do when the vault reaches the storage quota, beyond the 8 MB warning? Is "export, then Clear" enough guidance?
