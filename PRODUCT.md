# LinkVault

## Purpose

Local-first Chrome MV3 extension that backs up and exports a user’s LinkedIn Saved Posts entirely on-device. No server, no telemetry, no AI API.

## Users

People who save LinkedIn posts and want a searchable personal archive they can export (CSV, Notion, Obsidian, JSON, Markdown). Primary audience: Chrome Web Store users discovering the extension for the first time.

## Jobs

1. Scan Saved Posts into a local vault.
2. Find, note, and triage posts.
3. Export in a chosen format without learning scanner jargon.

## Success

A new user can Scan → open Vault → export CSV in under two minutes. Store listing screenshots look like a finished product, not a prototype.

## Constraints

- Permissions: `scripting`, `storage`, `downloads`; host permission declared as `linkedin.com/my-items/*` only (Chrome treats it as all of `www.linkedin.com`).
- Bundled fonts and scripts only; CSP `connect-src 'self'`.
- Extension UI is generated from `src/extension/generator.ts` + `theme.ts`.
- Invented/synthetic data only in fixtures and store screenshots.

## Platform

web (Chrome extension pages: popup + full-tab dashboard)

## Brand commitments

- Product name: LinkVault
- Local-only / privacy-first positioning
- Not affiliated with LinkedIn
- Dark and light themes both ship
- Visual quality bar: Chrome Web Store submission-ready (premium, not utilitarian prototype)

## Open decisions

None material for the current visual redo; IA Scan-first popup and single Export menu are accepted.

Resolved launch decisions:

- Launch version: the first public release is 2.2.0. The `v2.1.0` tag stays in place but is never published as a release.
- Host-access wording: Chrome widens the declared `my-items/*` host permission to all of `www.linkedin.com`. `PRIVACY.md` and the store guide say so and describe where LinkVault's code actually runs. See [ADR 0002](docs/decisions/0002-least-privilege-permissions.md).

## Further reading

- [Product docs](docs/product/README.md): requirements, roadmap, metrics, and risk register.
- [Decision records](docs/decisions/README.md): accepted architecture and product decisions.
