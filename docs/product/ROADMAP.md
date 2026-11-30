# LinkVault roadmap

- **Owner role:** Maintainer. Items marked **Owner** need the repository and store owner.
- **Last reviewed:** 2026-11-29
- **Related:** [requirements](PRD.md), [metrics](METRICS.md), [risks](RISKS.md), [decision records](../decisions/README.md)

The roadmap is organized as Now, Next, and Later. Each item is an outcome with exit criteria. There are no dates; an item moves when its exit criteria are met. Every item must respect the accepted decisions: no server, no telemetry, no broader permissions, and user-triggered scans only.

Items marked **Candidate** are ideas that need validation (from reviews, issues, or a spike) before they are committed.

## Now: launch v2.2

Goal: LinkVault is published on the Chrome Web Store from a verified build, with a public repository and a working privacy-policy URL.

| Outcome | Exit criteria | Who |
| --- | --- | --- |
| The live LinkedIn layout is confirmed to work | Steps 1 to 8 of the manual test in [`docs/TESTING.md`](../TESTING.md) pass on the release commit, on an account whose data the tester is comfortable using. Results and anything skipped are recorded in the release pull request | Maintainer |
| Launch version is settled | Done: 2.2.0. `package.json`, the lockfile, and [`CHANGELOG.md`](../../CHANGELOG.md) agree. The unpublished `v2.1.0` draft release is deleted; the `v2.1.0` tag stays where it is | Owner |
| Host-access wording is accurate | Done: [`PRIVACY.md`](../../PRIVACY.md) and [`docs/CHROME_WEB_STORE.md`](../CHROME_WEB_STORE.md) describe host access consistently with the finding in [ADR 0002](../decisions/0002-least-privilege-permissions.md) | Owner |
| The release artifact matches the reviewed commit | The Owner pushes `v2.2.0` on the reviewed `main` commit. The Release workflow ([ADR 0007](../decisions/0007-build-releases-in-ci.md)) passes and opens a draft release. Its ZIP and `.sha256` are downloaded and verified, and the same ZIP is uploaded to the store | Owner, Maintainer verifies |
| The repository is public and safe to be public | History secret scan reviewed. Private vulnerability reporting, Dependabot alerts, and secret scanning enabled. Visibility changed. Step 9 of the manual test passes: the privacy-policy URL opens in a private window | Owner |
| The extension is submitted to the Chrome Web Store | Listing, single purpose, permission justifications, and data disclosures entered from [`docs/CHROME_WEB_STORE.md`](../CHROME_WEB_STORE.md). Submission made. The outcome (approved, or rejection reasons) is recorded and any rejection is triaged | Owner |
| Announcement follows approval | Product Hunt and social posts go out only after the store listing is live, per [`docs/LAUNCH_PLAYBOOK.md`](../LAUNCH_PLAYBOOK.md) phase 5 | Owner |

## Next: make the launched product dependable

Goal: users keep LinkVault installed because scans keep working and exports are trustworthy.

| Outcome | Exit criteria | Notes |
| --- | --- | --- |
| Layout breakage is fixed quickly | A written triage routine for `dom-selector-broken` issues exists. Each layout fix adds a sanitized fixture and ships as a patch release. Time to fix is tracked in [METRICS.md](METRICS.md) | Builds on [ADR 0005](../decisions/0005-accept-linkedin-dom-dependency.md) |
| Users can report breakage with useful detail and no personal data | **Candidate:** a local "copy diagnostics" action that produces counts and selector hits, with no post text or names, for pasting into an issue. Nothing is sent automatically | Must stay within [ADR 0004](../decisions/0004-no-telemetry-measure-outcomes-externally.md). Validate with the first layout reports |
| Every export format is proven by a test | Automated tests generate and parse or open each format in the Export menu (Notion CSV, Markdown, AI context Markdown, RAG JSONL, Copy Markdown), not only CSV and Obsidian helpers. Re-importing a LinkVault JSON and CSV export round-trips | Closes PRD open question 3 |
| Large vaults stay usable | Vault render and search time with 5,000 posts is measured and recorded. Users near the quota get clear guidance on what to do | Closes PRD open questions 4 and 7 |
| Accessibility goes beyond contrast | A manual screen reader and keyboard-only pass of Scan and Export is added to [`docs/TESTING.md`](../TESTING.md) and passes. Dark theme contrast is asserted in tests | Closes PRD open question 5 |
| Supply chain is visible | Dependabot alerts are triaged. The embedded `fflate` copy has a recorded version and an update procedure | See [RISKS.md](RISKS.md) |

## Later: candidates needing validation

None of these are committed. Each needs evidence of demand (reviews, issues, or feature requests) and a check against the decision records.

| Candidate | What would validate it | Constraint to respect |
| --- | --- | --- |
| Shared parser module, so `content.js` and the web studio parser cannot drift | A spike showing the web studio can still package a configured extension | [ADR 0003](../decisions/0003-generate-extension-from-typescript.md) would be superseded |
| Request host access at scan time with `optional_host_permissions` | A spike of the scan flow and a check of store review impact | Must not broaden permissions ([ADR 0002](../decisions/0002-least-privilege-permissions.md)) |
| Localized UI through `chrome.i18n` | Store reviews or issues from non-English users | No remote translation services |
| Support for other Chromium browsers (for example Edge) | Requests in issues; a manual test pass on that browser | Same permissions and policies; separate store review |
| Optional passphrase encryption of the local vault | Requests from privacy-focused users; a design that does not risk silent data loss | Local only; key never leaves the device |
| Export only posts added since the last export | Requests from users who export repeatedly | Local state only |

## Explicitly not planned

These conflict with accepted decisions and will not be built unless a new ADR supersedes the relevant one:

- Sync servers, accounts, or cloud backup.
- AI features that send post content to a remote API. Local export formats for use with AI tools stay.
- Analytics, telemetry, or crash reporting, including opt-in.
- Reading other LinkedIn sections (feed, profiles, connections, messages) or other sites.
- Background, scheduled, or automatic scanning.
- New permissions as a convenience, or remote code and remote configuration.
