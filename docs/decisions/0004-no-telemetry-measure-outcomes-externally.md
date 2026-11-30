# 0004. No telemetry; measure outcomes externally

- **Status:** Accepted
- **Date:** 2026-11-29
- **Implemented by:** CSP `connect-src 'self'` in [`src/extension/generator.ts`](../../src/extension/generator.ts), [`PRIVACY.md`](../../PRIVACY.md) section 1, [`AGENTS.md`](../../AGENTS.md), [`docs/product/METRICS.md`](../product/METRICS.md)

This record documents a decision already in effect when it was written.

## Context

A product team normally learns whether a product works from in-product analytics: funnels, error rates, feature use. LinkVault cannot do that without breaking [ADR 0001](0001-local-first-no-server.md), the privacy policy's statement that the extension makes no network requests to analytics or telemetry endpoints, and the store data disclosures. The extension pages' CSP (`connect-src 'self'`) also blocks such requests.

The project still needs evidence that people install, keep, and succeed with the extension, and that LinkedIn layout changes are caught quickly.

## Decision

LinkVault will not collect usage data from the extension or the web studio. This covers analytics, telemetry, crash reporting, remote configuration, and any other request that reports on use, including opt-in variants.

Outcomes are measured only from sources that exist outside the product or that users choose to send:

- Chrome Web Store Developer Dashboard: installs, weekly users, uninstalls, ratings, and reviews.
- GitHub: issues by template (especially `dom-selector-broken`), stars, and release downloads.
- The manual real-LinkedIn test log from [`docs/TESTING.md`](../TESTING.md), recorded in release pull requests.
- CI results from the smoke workflow.

[`docs/product/METRICS.md`](../product/METRICS.md) defines each metric, its source, cadence, and target.

## Consequences

- The privacy policy, store disclosures, and code stay consistent, and users can verify the claim by reading the source.
- The team cannot see funnels, scan success rates, or which export formats people use. These must be inferred from reviews, issues, and manual testing.
- External metrics are aggregate, delayed, and biased toward users who choose to speak up. Decisions must allow for that.
- Breakage detection depends on users reporting it. The scan error panel links directly to the `dom-selector-broken` issue template to make that easy (see [ADR 0005](0005-accept-linkedin-dom-dependency.md)).
- Proposals to add any metric collection must supersede this ADR, update [`PRIVACY.md`](../../PRIVACY.md) and the store disclosures, and get Owner approval.

## Alternatives considered

- **Opt-in anonymous telemetry:** still needs an endpoint, a second privacy story, and a changed CSP. Rejected.
- **Third-party crash reporting:** sends page and stack data off the device. Rejected.
- **Local-only diagnostics the user can copy into an issue:** no data leaves the device unless the user pastes it. Candidate for later; needs validation that it contains no personal data by default. See [`docs/product/ROADMAP.md`](../product/ROADMAP.md).
