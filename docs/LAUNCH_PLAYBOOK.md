# LinkVault launch playbook

Order of operations for launching LinkVault as a free, open-source Chrome extension. Each step that changes something public needs the maintainer's explicit go-ahead.

## Phase 1: Release candidate

1. Complete [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) on the exact commit you plan to ship.
2. Build the store kit:
   ```bash
   npm ci
   npx playwright install chromium
   npm run check
   npm run build:cws-assets
   ```
   `cws-assets/` then contains the upload ZIP, its SHA-256 file, the store icon, real-UI screenshots, and promo tiles. See [CHROME_WEB_STORE.md](CHROME_WEB_STORE.md).

## Phase 2: Make the repository public

1. Re-run the history secret scan (`gitleaks git . --log-opts=--all --redact`) and review open issues, PRs, and Actions logs for private data.
2. Enable GitHub private vulnerability reporting (Settings → Security), Dependabot alerts, and secret scanning.
3. Change visibility to public.
4. Confirm `https://github.com/TheDataContainers/LinkValult/blob/main/PRIVACY.md` opens in a private window.
5. Add topics: `chrome-extension`, `manifest-v3`, `obsidian`, `notion`, `linkedin`, `local-first`, `knowledge-management`.

## Phase 3: GitHub release

1. Confirm the tag points at the reviewed commit and the ZIP's manifest version matches it.
2. Attach the ZIP and its `.sha256` file, then download them again from GitHub and verify the checksum.
3. Publish the release. Never move or reuse a published tag; ship a new patch version instead.

## Phase 4: Chrome Web Store

1. Register a developer account (one-time fee) and verify the publisher email.
2. Upload `linkvault-cws-upload.zip`.
3. Fill in the listing, single purpose, permission justifications, and data disclosures from [CHROME_WEB_STORE.md](CHROME_WEB_STORE.md).
4. Upload the store icon, screenshots, and optional promo tiles.
5. Submit for review. Review times vary.

## Phase 5: Announce (after store approval)

### Product Hunt
- **Name**: `LinkVault`
- **Tagline (≤ 60 chars)**: `Local-first backup for LinkedIn saved posts → Obsidian & Notion`
- **Topics**: Chrome Extensions, Productivity, Open Source, Privacy
- **Maker comment (template)**:
  > I built LinkVault because years of saved LinkedIn posts were trapped in an endless feed, and I didn't want to hand my session to a cloud scraper.
  >
  > It's an open-source Manifest V3 extension that runs entirely in your browser:
  > - Repeat scans skip posts you already have, using LinkedIn's activity ID
  > - Exports to Obsidian (`.zip`), Notion (`.csv`), Markdown, JSON, and SQL
  > - A Privacy & Data Safety tab to inspect local storage and wipe it anytime
  >
  > No servers, no telemetry, MIT licensed. Feedback welcome!

### LinkedIn / X post outline
1. **Hook**: saved posts are write-only unless you own a local copy.
2. **Trust**: reads only your Saved Posts page, only when you click Scan; no external calls; inspectable local storage.
3. **Payoff**: a short recording of Saved Posts → Scan → Obsidian or Notion.
4. **Call to action**: store listing and GitHub repository.

## Phase 6: First month

- Triage layout-change reports from the DOM selector issue template and update `content.js` and `exporters.ts` together.
- Ship fixes as patch releases (`2.1.x`), each with a changelog entry and the full release checklist.
