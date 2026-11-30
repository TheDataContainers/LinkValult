# 0005. Accept the LinkedIn DOM dependency, within strict limits

- **Status:** Accepted
- **Date:** 2026-11-29
- **Implemented by:** `content.js` and the scan session in [`src/extension/generator.ts`](../../src/extension/generator.ts) and [`src/extension/uiRuntime.ts`](../../src/extension/uiRuntime.ts), fixture scans in [`scripts/design-smoke.mjs`](../../scripts/design-smoke.mjs), [`docs/TESTING.md`](../TESTING.md), commits `c61df62`, `2a506ac`, and `d4e9bd4`

This record documents a decision already in effect when it was written.

## Context

LinkVault does not use any LinkedIn API, and the project does not rely on any supported LinkedIn export of saved posts. The only source is the Saved Posts page as rendered in the user's own logged-in tab. That markup is undocumented and can change without notice.

This dependency has already caused real defects:

- LinkedIn keeps earlier routes (Feed, My Network) mounted but hidden. The scanner once read those and exported the wrong posts. Commit `c61df62` limited scanning to rendered saved-post cards.
- Chrome's Memory Saver can discard the Saved Posts tab. `tabs.query` still finds its URL, but injection fails with a misleading "Cannot access contents of the page" error. Commit `d4e9bd4` reloads a discarded tab before injecting.

LinkedIn's User Agreement restricts automated access to its services. LinkVault's reading of the page is sensitive under that agreement. The project has no legal review of this question and no approval from LinkedIn, and it is not affiliated with LinkedIn. Chrome Web Store reviewers may examine the extension more closely for this reason ([`docs/CHROME_WEB_STORE.md`](../CHROME_WEB_STORE.md) section 6).

## Decision

LinkVault will read the Saved Posts page, and will keep that reading as narrow and transparent as possible.

- **User-triggered only.** A scan starts only when the user clicks Scan in the popup on the Saved Posts page. There is no scanning on page load, from alarms, or in the background.
- **The user's own page only.** Scans run on `https://www.linkedin.com/my-items/saved-posts/` in a tab the user opened. No other LinkedIn section or site is read.
- **Conservative pacing.** The default scroll delay is 1,800 ms (`DEFAULT_EXTENSION_CONFIG` in [`src/extension/types.ts`](../../src/extension/types.ts)). Known posts are skipped by LinkedIn activity ID, so repeat scans parse only new posts.
- **Visible failure.** A zero-result scan shows "LinkedIn may have changed its layout" and links to the [DOM Selector Broken](../../.github/ISSUE_TEMPLATE/dom-selector-broken.md) issue template.
- **Regression fixtures.** `LINKEDIN_DOM_FIXTURES` in [`src/extension/exporters.ts`](../../src/extension/exporters.ts) and the synthetic cards in [`scripts/design-smoke.mjs`](../../scripts/design-smoke.mjs) run through the real `content.js`.
- **Real-page checklist.** The manual steps in [`docs/TESTING.md`](../TESTING.md) run after each parser change and before each release, because fixtures cannot prove the live layout still matches.
- **Fast patches.** Layout fixes ship as patch releases with the full [release checklist](../RELEASE_CHECKLIST.md).
- **Factual public wording.** The listing, manifest, and privacy policy carry the non-affiliation line. No document may claim LinkedIn approval or legal clearance.

## Consequences

- Extraction can break at any time. Users notice before the team does (see [ADR 0004](0004-no-telemetry-measure-outcomes-externally.md)), so time to fix depends on reports and maintainer availability.
- Passing fixture tests do not mean the extension works on today's LinkedIn. Releases need the manual check.
- Browser lifecycle events (tab discard, reload during a scan, service worker restarts) are part of the same fragility and need regression tests when found.
- The store listing may be rejected or removed, or LinkedIn may object. Contingencies are in [`docs/product/RISKS.md`](../product/RISKS.md).
- Parser changes carry the parity obligation from [ADR 0003](0003-generate-extension-from-typescript.md).

## Alternatives considered

- **Use an official LinkedIn API:** the project knows of no supported API that returns a member's saved posts. Not available.
- **Server-side scraping with the user's session:** requires credentials off the device and contradicts [ADR 0001](0001-local-first-no-server.md). Rejected.
- **Scheduled background sync:** more convenient but raises automation concerns and store review risk. Rejected.
- **Manual HTML paste only:** the web studio already parses pasted Saved Posts HTML as a fallback. Too awkward as the main path, so it stays secondary.
