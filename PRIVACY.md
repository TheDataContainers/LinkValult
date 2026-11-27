# LinkVault Privacy Policy

**Last updated:** November 27, 2026

LinkVault ("the Extension") is an open-source, local-first Chrome extension that lets you back up and export the posts you have saved on LinkedIn (`linkedin.com/my-items/saved-posts/`).

## 1. What leaves your device

**Nothing.** LinkVault does not collect, transmit, sell, or share any data.

- All page reading, deduplication, filtering, and file generation run inside your browser.
- The Extension makes no network requests to any server, analytics service, telemetry endpoint, or third-party API. All code, fonts, and libraries are bundled in the package.
- LinkVault never reads your LinkedIn password, session cookies, messages, connections, or browsing history.

## 2. What is stored on your device

When you click **Scan**, LinkVault reads the saved-post cards visible on your Saved Posts page and stores them in `chrome.storage.local`, which lives only in your Chrome profile on this device. For each saved post it keeps:

- **Post content:** the post text, its media type (text, image, video, document, article), media links, hashtags, and the "saved" time label LinkedIn shows.
- **The post's author, as LinkedIn displays them:** name, headline, and profile URL. This is information about other people, so treat your exports with the same care as any copy of LinkedIn content.
- **Links and IDs:** the post URL and LinkedIn activity ID, used to avoid duplicates.
- **Your own additions:** reading status (unread, reading, archived) and any personal notes you write in the Workbench.
- **Derived labels:** topic and intent tags that LinkVault computes locally from the post text.

It also stores:

- **Settings:** scroll pacing, post limit, default export format, and selected export columns.
- **Sync checkpoints:** a list of post URLs and IDs already synced, so later scans can stop early.
- **Error state:** the last local save error, if any, so the Workbench can warn you.

Posts you **import** from a CSV or JSON file are stored the same way.

## 3. Deleting your data

- **Workbench → Privacy & Data Safety → Wipe all local data** deletes all stored posts, checkpoints, and settings.
- **Workbench → Clear** removes stored posts. **Popup → Reset** clears sync checkpoints.
- Removing the Extension from Chrome deletes everything it stored.

Files you export (CSV, JSON, Markdown, ZIP) are saved to your Downloads folder and are yours to manage. LinkVault cannot see or delete them.

## 4. Permissions and why they are needed

- **`storage`:** keeps your posts, notes, settings, and sync checkpoints in `chrome.storage.local` on your device.
- **`unlimitedStorage`:** lifts Chrome's default 10 MB local storage cap. A multi-year archive of saved posts with notes can exceed 10 MB (roughly 4,000 posts), and without this permission later saves would fail. Storage still stays on your device.
- **`activeTab` and `scripting`:** after you click **Scan**, these confirm you are on your Saved Posts page and load the reading script into that tab if it is not already running.
- **`downloads`:** saves the export files you request to your Downloads folder.
- **Host access to `https://www.linkedin.com/my-items/*` only:** lets the reading script run on LinkedIn's saved-items pages and nowhere else.

LinkVault only reads a page when you click **Scan**. It scrolls the Saved Posts page and expands "see more" text to load your saved posts, at a deliberate pace. It never scans in the background or on page load.

## 5. Not affiliated with LinkedIn

LinkVault is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by LinkedIn Corporation. You are responsible for using it in line with LinkedIn's User Agreement.

## 6. Changes and contact

If this policy changes, the "Last updated" date above will change and the history is visible in the project's public GitHub repository. Questions or issues can be filed on that repository's issue tracker.
