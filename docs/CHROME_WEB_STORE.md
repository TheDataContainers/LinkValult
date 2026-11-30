# Chrome Web Store submission guide

Ready-to-use listing copy, privacy answers, and permission justifications for submitting **LinkVault** in the Chrome Web Store Developer Dashboard. Follow [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) first; this guide does not replace it.

## 1. Store listing

- **Name (manifest `name`)**: `LinkVault — Saved Posts Exporter`
- **Summary (≤ 132 chars)**: `Local-first tool to export and deduplicate your saved LinkedIn posts to CSV, JSON, or Markdown. Not affiliated with LinkedIn.`
- **Category**: Productivity
- **Privacy policy URL**: `https://github.com/TheDataContainers/LinkValult/blob/main/PRIVACY.md`. It must open without signing in, so the repository has to be public (or the policy hosted elsewhere) before you submit. Check it in a private window.
- **Description**: describe it as a personal, user-triggered backup of the user's own saved posts. Keep the non-affiliation sentence.

## 2. Single purpose (Privacy practices tab)

> LinkVault has a single purpose: when the user clicks Scan, it locally extracts, deduplicates, and exports the user's own LinkedIn saved posts (`https://www.linkedin.com/my-items/saved-posts/`) to CSV, JSON, Markdown, Obsidian, or Notion files on their device.

## 3. Permission justifications

- **`scripting`**: injects the bundled reading script into an already-open Saved Posts tab when the user clicks Scan and the content script is not yet attached.
- **`storage`**: keeps saved posts, the user's notes and reading status, and export settings in `chrome.storage.local` on the device so scans persist if the popup closes. Users can inspect or wipe it in **Privacy & Data Safety**.
- **`downloads`**: saves exports the user requests (`.csv`, `.json`, `.md`, `.zip`) via `chrome.downloads.download`.
- **Host permission `https://www.linkedin.com/my-items/*`**: the narrowest pattern that covers LinkedIn's saved-items pages, so the script can read visible saved-post cards in the user's own tab. Chrome applies host permissions to the whole origin, so the install warning names `www.linkedin.com`. The content script's `matches` and LinkVault's injection code stay on `/my-items/` pages, and no other site is requested.

`npm run check` fails if the manifest asks for anything beyond these.

## 4. Data usage disclosures

Google requires disclosure of user data an extension *handles*, even when it only stays on the device ([User Data FAQ, Q3 and Q14](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)). Do **not** answer "no data collected".

- **Website content**: check it. LinkVault stores saved-post text, links, and media type.
- **Personally identifiable information**: check it. Posts include authors' names, headlines, and profile URLs.
- Leave the other categories unchecked (no authentication data, health, financial, location, personal communications, or web history beyond saved-items pages).
- **Limited use certifications**: certify all three. Data is used only for the local archive and export features, is not sold or transferred, and is not used for advertising or creditworthiness. `PRIVACY.md` section 7 carries the matching Limited Use statement.
- **Remote code**: "No, I am not using remote code". All JS, CSS, fonts, and libraries are bundled.

The listing, privacy policy, and dashboard answers must agree with what the extension does. A mismatch is a policy violation. This guide is not legal advice.

## 5. Store assets

`npm run build:cws-assets` rebuilds the extension and writes everything to `cws-assets/`:

- `linkvault-cws-upload.zip` and `linkvault-cws-upload.zip.sha256`. The ZIP is byte-for-byte the fresh `extension-dist/`, including the MIT, OFL, and fflate licenses.
- `store-icon-128.png`: 128x128 RGBA with a 16 px transparent margin. The same file ships as `icons/icon128.png`.
- `screenshot-1-workbench-1280x800.png` and `screenshot-2-privacy-1280x800.png`: captured from the real extension UI in a throwaway Chromium profile with invented posts. Never replace them with captures of a real account.
- `small-promo-440x280.png` and `marquee-1400x560.png`: optional promo tiles.

`npm run check` verifies sizes, color formats, the checksum, and that the ZIP matches the build.

## 6. Policy and platform risk

LinkVault meets the technical Manifest V3 rules (no remote code, narrow host access, no telemetry, user-triggered scans). Automated reading of LinkedIn is still sensitive under LinkedIn's User Agreement, and reviewers may look more closely. To reduce friction:

- Keep scanning user-triggered. Never run on page load or from background alarms.
- Keep conservative scroll pacing (1600–2000 ms) as the default.
- Present the listing as a personal backup of the user's own bookmarks and keep the non-affiliation line in the listing and the manifest.
