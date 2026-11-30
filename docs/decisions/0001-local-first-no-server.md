# 0001. Local-first, no server

- **Status:** Accepted
- **Date:** 2026-11-29
- **Implemented by:** `generateManifestJson()` in [`src/extension/generator.ts`](../../src/extension/generator.ts), [`PRIVACY.md`](../../PRIVACY.md), commits `29ebb99` and `560491b`

This record documents a decision already in effect when it was written.

## Context

LinkVault backs up a user's LinkedIn Saved Posts. That data includes post text and the names, headlines, and profile URLs of other people. Sending it to a server would make the project responsible for storing personal data, add hosting cost and breach risk, and make the Chrome Web Store data disclosures harder to keep accurate.

The project began from a template that carried AI Studio code and server dependencies (`@google/genai`, `express`, `dotenv`). Commit `560491b` removed them. The product brief in [`PRODUCT.md`](../../PRODUCT.md) positions LinkVault as local-only and privacy-first.

## Decision

LinkVault runs entirely in the user's browser.

- Page reading, deduplication, storage, and export run in the extension's own scripts. Posts, notes, and settings live in `chrome.storage.local`.
- There is no backend, no account system, no sync service, and no AI or other third-party API.
- All scripts, fonts, and libraries are bundled in the package. `fflate` and the fonts are embedded in [`src/extension/bundledAssets.ts`](../../src/extension/bundledAssets.ts).
- Extension pages use the CSP `script-src 'self'; object-src 'self'; base-uri 'self'; connect-src 'self';`.
- The web studio is a static Vite app. The development server binds to `127.0.0.1`.
- Formats such as "AI context Markdown" and "RAG JSONL" are produced locally as files. They do not call any model or service.

## Consequences

- The privacy story is simple to state and to verify: [`PRIVACY.md`](../../PRIVACY.md) section 1 and the store disclosures describe a single local data flow.
- There is no infrastructure to run, pay for, or secure.
- There is no cross-device sync and no backup other than the files a user exports. Removing the extension deletes the vault.
- Data is not encrypted at rest by LinkVault. Anyone with access to the Chrome profile or the exported files can read them. [`PRIVACY.md`](../../PRIVACY.md) and [`SECURITY.md`](../../SECURITY.md) disclose this.
- Storage is bounded by the `chrome.storage.local` quota (about 10 MB without `unlimitedStorage`). The Vault warns above 8 MB. See [ADR 0002](0002-least-privilege-permissions.md).
- There are no crash reports. Bugs surface only through user reports and testing. See [ADR 0004](0004-no-telemetry-measure-outcomes-externally.md).
- Features that need a server, such as sync or hosted AI summaries, are out of scope unless a new ADR supersedes this one.

## Alternatives considered

- **Hosted backend with accounts and sync:** adds personal-data custody, cost, and review burden for a backup tool. Rejected.
- **Cloud scraper using the user's LinkedIn session:** requires handing session credentials to a third party. Rejected; it contradicts the product's reason to exist.
- **Optional, opt-in cloud backup:** still requires a server and a second privacy story. Rejected for now.
- **Calling a hosted language model to summarize or tag posts:** sends post text off the device. Rejected. Topic and intent tags are computed locally instead.
