# Chrome Web Store Submission Guide

This document contains ready-to-use metadata, Single Purpose and permission justifications, and pre-submission checks for submitting **LinkVault** to the Chrome Web Store Developer Dashboard.

## 1. Store Listing Copy

- **Extension Name (Manifest `name`)**: `LinkVault — Saved Posts Exporter`
- **Short Summary (≤ 132 chars)**: `Local-first tool to export and deduplicate your saved LinkedIn posts to CSV, JSON, or Markdown. Not affiliated with LinkedIn.`
- **Category**: Productivity
- **Privacy Policy URL**: `https://github.com/TheDataContainers/LinkValult/blob/main/PRIVACY.md` (the repository must be public for reviewers to open it).

## 2. Single Purpose Description (Privacy Practices Tab)

> LinkVault has a single purpose: allowing a user, upon explicit click, to locally extract, deduplicate, and export their own LinkedIn Saved Posts (`https://www.linkedin.com/my-items/saved-posts/`) to CSV, JSON, Markdown, Obsidian, or Notion files on their device.

## 3. Permission Justifications

Copy these explanations into the Chrome Web Store **Privacy Practices** justification fields:

- **`activeTab`**: Required to inspect the current tab URL when the user opens the extension popup so LinkVault can confirm the user is on `linkedin.com/my-items/saved-posts/` and communicate with that active tab only on user interaction.
- **`scripting`**: Required to inject `content.js` on demand if the user opens the popup or clicks **Scan LinkedIn Tab** on an already-open LinkedIn Saved Posts tab before the content script was attached.
- **`storage`**: Required to store user export settings, canonical URL/URN incremental-sync checkpoints, and extracted saved posts locally in `chrome.storage.local` so scans persist even if the popup closes. Users can inspect byte usage or wipe all local storage inside the built-in **Privacy & Data Safety** tab.
- **`unlimitedStorage`**: Required because LinkVault is a long-term personal archive. Saved posts with notes and sync checkpoints can exceed Chrome's default 10 MB `chrome.storage.local` quota (roughly 4,000 posts), and without this permission later scans would fail to save. All data still stays on the user's device and can be wiped from the **Privacy & Data Safety** tab.
- **`downloads`**: Required to save user-exported `.csv`, `.json`, `.md`, and `.zip` (Obsidian Vault) files directly to the user's Downloads folder via `chrome.downloads.download`.
- **Host Permission (`https://www.linkedin.com/my-items/*`)**: Strictly scoped to LinkedIn's saved-items pages (`/my-items/*`)—not site-wide—so LinkVault can extract visible saved post cards locally inside the user's authenticated browser tab without touching any other LinkedIn pages or external websites.

## 4. Data Usage Disclosures (CWS Privacy Tab)

- Does your extension collect user data? **No** (mark all data-collection checkboxes unchecked; LinkVault does not transmit any data off-device).
- Remote Code: **No, I am not using Remote code** (all JS/CSS is bundled inside the unpacked extension package).

## 5. Required Store Assets Checklist

Run `npm run build:extension && npm run build:cws-assets` to generate the upload package and store PNGs inside `cws-assets/`:
- [x] Upload ZIP: `cws-assets/linkvault-cws-upload.zip`
- [x] Store icon (`128x128` PNG with `16px` transparent safe margin): `cws-assets/store-icon-128.png`
- [x] Screenshots (`1280x800` 24-bit opaque PNG): `cws-assets/screenshot-1-workbench-1280x800.png` and `cws-assets/screenshot-2-privacy-1280x800.png`
- [x] Small promo tile (`440x280` 24-bit opaque PNG): `cws-assets/small-promo-440x280.png`
- [x] Marquee promo tile (`1400x560` 24-bit opaque PNG): `cws-assets/marquee-1400x560.png`
- [x] Privacy Policy link: `PRIVACY.md` on GitHub (confirm the repository is public before submitting)

## 6. Policy & Platform Risk Note (Important)

LinkVault complies technically with **Manifest V3** requirements (no remote code, least-privilege `host_permissions` scoped to `/my-items/*`, zero external telemetry, user-initiated execution). However, automated extraction from LinkedIn exists in a sensitive policy area under LinkedIn's User Agreement, and Chrome Web Store reviewers occasionally apply extra scrutiny to extensions interacting with LinkedIn. To minimize review friction:
- Keep scraping strictly **user-triggered** (never auto-run on page load or in background alarms).
- Keep conservative scroll pacing (`1600ms–2000ms`) enabled by default.
- Frame the store listing clearly as **personal archive / local backup of the user's own saved bookmarks**, and maintain the non-affiliation disclaimer in both the listing and `manifest.json` (the manifest description ends with "Not affiliated with LinkedIn.").
