# Changelog

All notable changes to LinkVault are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [2.2.0] - 2026-11-29

First public release. The `v2.1.0` tag was never published as a release; its changes ship here too.

### Fixed
- Scanning no longer fails with "Cannot access contents of the page" when Chrome's Memory Saver has unloaded the Saved Posts tab. LinkVault reloads the tab and scans it.

### Changed
- Extension popup is Scan-first: advanced export controls moved to the Vault.
- Scanning happens only in the popup on the Saved Posts page. The Vault's **Scan LinkedIn** button, which could appear to do nothing, is replaced by **Scan LinkedIn Saved Posts**, which opens that page.
- Vault uses a single Export menu, plain summary line instead of KPI tiles, and simpler nav (Vault / Settings / Privacy / Guide). Database schema lives under Settings → Advanced.
- Fresh visual system: light and dark themes (Auto / Light / Dark), ink-primary “ledger” chrome for Chrome Web Store–ready screenshots.

### Developer
- Store screenshots are captured from the real extension UI with invented data, instead of hand-drawn images that listed removed permissions.
- `npm run build:cws-assets` always rebuilds the extension first, so it can't package a stale build. It also writes a SHA-256 file.
- `npm run check` verifies that the upload ZIP matches the fresh build, the checksum, the store image formats, and the exact permission set.
- The extension package includes the project's MIT license.
- CI also runs the production build and `npm audit`, and uploads the store assets.
- Added `SECURITY.md`, `CODE_OF_CONDUCT.md`, `AGENTS.md`, a release checklist, a PR template, and bug and feature issue templates. Removed the stale `bun.lock`.
- Pushing a `v*.*.*` tag runs a Release workflow. It rebuilds and tests the tagged commit, packages the store ZIP with its SHA-256, attests build provenance once the repository is public, and opens a draft release for the owner to publish. It never replaces an existing release.
- Claude Code, Cursor and GitHub Copilot share project skills, review agents and a pre-tool-use guard that blocks edits to generated output and owner-only actions. `npm run check` tests the guard and keeps the three setups consistent.
- Dependabot configuration for weekly npm and GitHub Actions updates.

### Docs
- The privacy policy discloses local storage without encryption at rest and adds a Limited Use statement.
- The store guide's data disclosures now follow Google's policy that data handled only on the device must still be declared.
- Added product requirements, a roadmap, success metrics and a risk register under `docs/product/`, and architecture decision records under `docs/decisions/`.

## [2.1.0] - 2026-11-28

Version 2.1.0 follows the earlier 2.0.0 build, so Chrome treats this release as an upgrade.

### Fixed
- Scanning works on LinkedIn's current Saved Posts layout. LinkedIn keeps pages you visited earlier (Feed, My Network) hidden in the page. The scanner used to read those, exporting the wrong posts with no URLs. It now reads only the visible saved-post cards.
- Each post's age is read correctly. The connection degree ("3rd+") is no longer used in its place.
- Author headlines no longer include the post age.
- The Workbench no longer breaks on posts that contain quotes.

### Changed
- Already-saved posts are skipped by their LinkedIn activity ID before being parsed, on every scan. Saving one new post on LinkedIn means the next scan processes only that post. "Stop when posts are already saved" now only controls whether scrolling stops early. The vault is the record of known posts, so after you delete or clear posts, the next scan imports them again.
- The popup shows how many posts are in the vault, instead of the internal dedupe checkpoint count.
- New onboarding for an empty vault. Scan errors now show a panel with a Retry button and a link to report a layout change.
- Reset, Clear, and Wipe need a second click within four seconds.
- Scans can't get stuck on "Scanning". Unresponsive requests time out, and reloading or closing the LinkedIn tab ends the scan with a clear error.
- Muted text contrast meets WCAG AA, and keyboard focus is visible.

### Security and privacy
- Removed the `unlimitedStorage` and `activeTab` permissions. A warning appears when the vault nears 8 MB.
- Added a strict content security policy for extension pages and escaped single quotes in rendered HTML.
- Removed leftover AI Studio code and dependencies (`@google/genai`, `express`, `dotenv`).
- The development server binds to `127.0.0.1` only.
- The extension ZIP now includes the font (OFL) and fflate (MIT) licenses.
- The privacy policy was rewritten to match what the extension actually does.

### Developer
- `npm run check` type-checks the project, builds the extension, loads it in Chromium, and runs smoke and design tests. The tests cover scan recovery, hidden-route fixtures, repeat-scan deduplication, and new-post-only scans.
- A GitHub Actions smoke workflow runs on pull requests.
- The lockfile now includes optional dependencies for every platform, so `npm ci` works on Linux.
