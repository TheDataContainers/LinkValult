# LinkVault

[![Extension smoke check](https://github.com/TheDataContainers/LinkValult/actions/workflows/smoke.yml/badge.svg)](https://github.com/TheDataContainers/LinkValult/actions/workflows/smoke.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**LinkVault** is a local-first Manifest V3 Chrome Extension (with an accompanying web configurator and workbench) for extracting, deduplicating, and exporting your saved LinkedIn posts (`linkedin.com/my-items/saved-posts/`) into **CSV**, **JSON**, and **Markdown**.

All DOM parsing, deduplication, and storage happen strictly inside your browser. Zero requests are sent to external servers.

## Features

- **Standalone Chrome Extension (`dashboard.html` + `popup.html`)**:
  - Full-tab LinkVault UI inside Chrome with **Posts Workbench**, **Extension Settings**, **Sync & Schema**, **Privacy & Data Safety**, and **How to Sync** views.
  - Background persistence so scanned posts are saved to `chrome.storage.local` even if the popup closes mid-scan.
  - Auto-expands `"see more"` truncated posts and classifies media types (`Text`, `Image`, `Video`, `Document`, `Article`).
- **Knowledge-Base & Database Exports**:
  - Direct local exports to **Obsidian Vault (`.zip`)** with YAML frontmatter and `[[Author]]` backlinks, **Notion Database (`.csv`)**, **CSV**, **JSON**, and **Markdown**.
  - Built-in PostgreSQL `CREATE TABLE` + `ON CONFLICT (post_url) DO UPDATE` upsert DDL and Python/Pandas ingestion script.
- **Verifiable Local-Only Privacy**:
  - Live storage byte audit, scoped `https://www.linkedin.com/my-items/*` host permission, raw JSON inspector, and one-click local data wipe inside the extension.

## Requirements

Node 22 or newer (`nvm use` reads `.nvmrc`) and npm. `package-lock.json` is the supported lockfile.

## Option 1: Build the Chrome Extension via CLI

```bash
npm ci
npm run build:extension
```

This generates the unpacked Chrome extension in `extension-dist/`:

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the `extension-dist/` directory.
4. Visit `https://www.linkedin.com/my-items/saved-posts/`, click the **LinkVault** extension icon, and click **Scan Saved Posts**.

## Option 2: Run the Public Product Page & Web Studio

```bash
npm ci
npm run dev
```

Open `http://localhost:3000` to view the public product & privacy landing page, or switch into **Web Studio** to customize pacing/columns and download a customized `linkvault-linkedin-exporter.zip`.

## Scripts

- `npm run build:extension` — Export the unpacked Chrome extension into `extension-dist/`
- `npm run build:cws-assets` — Rebuild the extension, then generate the Chrome Web Store upload `.zip` with its SHA-256 file, the `128x128` icon, promo tiles, and `1280x800` screenshots of the real UI with invented data in `cws-assets/`
- `npm run dev` — Start the Vite development server on port 3000
- `npm run build` — Build the web application to `dist/`
- `npm run lint` — Run TypeScript typechecking (`tsc --noEmit`)
- `npm run check` — Type-check, build and package the extension, verify the manifest, permissions, ZIP contents, checksum, and store images, then run smoke and design tests in headless Chromium (needs `npx playwright install chromium` once)

## Export Schema

| Field | Description |
| --- | --- |
| `Author Name` | Full name of the post author |
| `Author Headline` | Author subtitle / role |
| `Author URL` | Normalized LinkedIn profile link |
| `Post Content` | Cleaned full post text |
| `Media Type` | `Text`, `Image`, `Video`, `Document`, or `Article` |
| `Post URL` | Canonical post URL (Primary Key) |
| `Activity URN` | LinkedIn URN (`urn:li:activity:...`) |
| `Saved Age` | Relative age label |
| `Attached Links` | Pipe-separated external links |
| `Hashtags` | Comma-separated hashtags |
| `Extracted At` | UTC ISO-8601 timestamp |

## Privacy & Launch Docs

- **Local Processing**: Saved posts are stored in your Chrome profile and never sent to the developer or third parties. No analytics or telemetry. See [`PRIVACY.md`](./PRIVACY.md).
- **Chrome Web Store Submission Guide**: [`docs/CHROME_WEB_STORE.md`](./docs/CHROME_WEB_STORE.md)
- **GitHub & Product Hunt Launch Playbook**: [`docs/LAUNCH_PLAYBOOK.md`](./docs/LAUNCH_PLAYBOOK.md)
- **Testing**: [`docs/TESTING.md`](./docs/TESTING.md)
- **Release Checklist**: [`docs/RELEASE_CHECKLIST.md`](./docs/RELEASE_CHECKLIST.md)
- **Product Docs**: [requirements](./docs/product/PRD.md), [roadmap](./docs/product/ROADMAP.md), [metrics](./docs/product/METRICS.md), and [risks](./docs/product/RISKS.md), indexed in [`docs/product/`](./docs/product/README.md)
- **Architecture Decision Records**: [`docs/decisions/`](./docs/decisions/README.md)
- **Contributing**: [`CONTRIBUTING.md`](./CONTRIBUTING.md), with architecture notes in [`AGENTS.md`](./AGENTS.md)
- **Security Reports**: [`SECURITY.md`](./SECURITY.md)
- **Code of Conduct**: [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)
- **Disclaimer**: Independent open-source project; not affiliated with LinkedIn Corporation.

## License

MIT. See [`LICENSE`](./LICENSE).
