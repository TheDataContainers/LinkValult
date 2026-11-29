# LinkVault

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

## Option 1: Build the Chrome Extension via CLI

```bash
npm install
npm run build:extension
```

This generates the unpacked Chrome extension in `extension-dist/`:

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the `extension-dist/` directory.
4. Visit `https://www.linkedin.com/my-items/saved-posts/`, click the **LinkVault** extension icon, and click **Scan Saved Posts**.

## Option 2: Run the Public Product Page & Web Studio

```bash
npm install
npm run dev
```

Open `http://localhost:3000` to view the public product & privacy landing page, or switch into **Web Studio** to customize pacing/columns and download a customized `linkvault-linkedin-exporter.zip`.

## Scripts

- `npm run build:extension` — Export the unpacked Chrome extension into `extension-dist/`
- `npm run build:cws-assets` — Generate Chrome Web Store upload `.zip`, `128x128` icon, promo tiles, and `1280x800` screenshots in `cws-assets/`
- `npm run dev` — Start the Vite development server on port 3000
- `npm run build` — Build the web application to `dist/`
- `npm run lint` — Run TypeScript typechecking (`tsc --noEmit`)
- `npm run check` — Type-check, build the extension, syntax-check every generated script, validate the manifest, and load it in headless Chromium (browser step needs `npx playwright install chromium` once)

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

- **100% Local Processing**: No external API calls, analytics, or telemetry. See [`PRIVACY.md`](./PRIVACY.md).
- **Chrome Web Store Submission Guide**: [`docs/CHROME_WEB_STORE.md`](./docs/CHROME_WEB_STORE.md)
- **GitHub & Product Hunt Launch Playbook**: [`docs/LAUNCH_PLAYBOOK.md`](./docs/LAUNCH_PLAYBOOK.md)
- **Contributing**: [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- **Disclaimer**: Independent open-source project; not affiliated with LinkedIn Corporation.

## License

MIT
