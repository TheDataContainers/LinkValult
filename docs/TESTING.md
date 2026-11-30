# LinkVault checks

## Automated

```sh
npm ci
npx playwright install chromium
npm run check
```

On Linux, use `npx playwright install --with-deps chromium` to install browser system dependencies too. The GitHub Actions smoke workflow runs these checks and uploads `smoke-output/` screenshots.

The check type-checks the repo, builds the extension and store ZIP, syntax-checks every generated script, and checks manifest permissions, version, CSP, and bundled licenses. It confirms the upload ZIP is byte-for-byte the fresh build, verifies its SHA-256 file, and checks every store image's size and color format. Chromium loads the unpacked extension, checks console/page errors, saves 5,000 unique synthetic posts, and tests hostile text rendering.

The design tests import a post through the UI, exercise empty and filtered states, verify Reset/Clear/Wipe confirmation and expiry, measure theme-token contrast, and use keyboard focus. They route a local LinkedIn-shaped page to the existing DOM fixtures and use the real content script to test scan success, injection failure, Retry, Stop, zero results, incremental early exit, a tab reload mid-scan, and a Saved Posts tab that Chrome discarded to save memory.

The fixture scan does **not** prove the current logged-in LinkedIn layout still matches our selectors.

## Manual LinkedIn test (after each PR)

Use an account with a few dozen saved posts if possible.

1. Run `npm ci && npm run build:extension`.
2. Open `chrome://extensions`, enable Developer mode, and load `extension-dist/` unpacked. After every rebuild, click the extension's Reload button and reload the LinkedIn tab; Chrome keeps running the old content script until you do.
3. Log into LinkedIn and open `https://www.linkedin.com/my-items/saved-posts/`.
4. Open LinkVault and click Scan. Verify the count climbs and Stop works.
5. Export CSV and Obsidian. Open the CSV in Excel or Sheets and compare five posts with LinkedIn.
6. Open the Workbench. Check search, notes, and filters. Click Wipe once and wait four seconds, confirming nothing is removed. Click twice to confirm the wipe.
7. Scan again with incremental sync enabled. Confirm a known-post early exit says “Up to date.” Turn incremental sync off and scan again: already-saved posts are still skipped by their LinkedIn activity ID, and the vault count does not change. Save one new post on LinkedIn and scan: only that post is extracted.
8. Start another scan and reload the LinkedIn tab. Confirm the error panel appears and Retry works, rather than leaving “Scanning” stuck.
9. Verify the privacy-policy URL (`https://github.com/TheDataContainers/LinkValult/blob/main/PRIVACY.md`) opens without a login in a private window. **Currently blocked:** the repository is private, so the URL returns 404.

If a scan unexpectedly finds zero posts, capture a screenshot of the saved-posts page and use the linked DOM-selector issue template. Remove personal information before posting.
