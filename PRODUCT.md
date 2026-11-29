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

- Permissions: `scripting`, `storage`, `downloads`; host `linkedin.com/my-items/*` only.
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

Launch decisions still open (Owner):

- Host-access wording: Chrome widens the declared `my-items/*` host permission to all of `www.linkedin.com`, so public docs should not say access is limited to that path. See [ADR 0002](docs/decisions/0002-least-privilege-permissions.md).

Resolved: the first public release is 2.2.0. The `v2.1.0` tag stays in place but is never published as a release.

## Further reading

- [Product docs](docs/product/README.md): requirements, roadmap, metrics, and risk register.
- [Decision records](docs/decisions/README.md): accepted architecture and product decisions.
