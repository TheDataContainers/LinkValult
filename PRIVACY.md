# LinkVault Privacy Policy

**Last updated:** November 28, 2026

LinkVault ("the Extension") is an open-source, local-first Chrome extension that lets you back up and export the posts you have saved on LinkedIn (`linkedin.com/my-items/saved-posts/`).

## 1. What leaves your device

LinkVault reads and stores saved-post data locally to provide its archive and export features. It does not transmit that data to the developer or an external service, sell it, or use it for advertising.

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

Data stays in your Chrome profile until you delete it or remove the extension. LinkVault does not add encryption at rest. Anyone with access to that profile or your exported files may be able to read it. Use your device's access controls and disk encryption.

Posts you **import** from a CSV or JSON file are stored the same way.

## 3. Deleting your data

- **Workbench → Privacy & Data Safety → Wipe all local data** deletes all stored posts, checkpoints, and settings.
- **Workbench → Clear** removes stored posts. **Popup → Reset** clears sync checkpoints.
- Removing the Extension from Chrome deletes everything it stored.

Files you export (CSV, JSON, Markdown, ZIP) are saved to your Downloads folder and are yours to manage. LinkVault cannot see or delete them.

Opening a LinkedIn page or an external link uses your browser's normal network connection and the destination site's privacy policy. Scrolling and expanding posts can make LinkedIn load more content through its own page code; this is distinct from LinkVault transmitting your archive to a service.

## 4. Permissions and why they are needed

- **`storage`:** keeps your posts, notes, settings, and sync checkpoints in `chrome.storage.local` on your device.
- **`scripting`:** loads the reading script into your Saved Posts tab if it is not already running when you click **Scan**.
- **`downloads`:** saves the export files you request to your Downloads folder.
- **Host access to `https://www.linkedin.com/my-items/*`:** lets the reading script run on your Saved Posts page. Chrome applies host access to the whole site, so the install prompt describes it as access to your data on `www.linkedin.com`. LinkVault's code runs only on LinkedIn's saved-items pages (`/my-items/`), and requests no other site.

LinkVault only reads a page when you click **Scan**. It scrolls the Saved Posts page and expands "see more" text to load your saved posts, at a deliberate pace. It never scans in the background or on page load.

## 5. Not affiliated with LinkedIn

LinkVault is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by LinkedIn Corporation. You are responsible for using it in line with LinkedIn's User Agreement.

## 6. Changes and contact

If this policy changes, the "Last updated" date above will change and the history is visible in the project's public GitHub repository. Questions or issues can be filed on that repository's issue tracker.

## 7. Limited use

LinkVault uses the data it handles only for its user-facing local archive, organization, and export features. It does not transfer that data to the developer or third parties, use it for advertising, or allow the developer to read it. Users control any sharing of their own exported files. This describes LinkVault's intended compliance with the Chrome Web Store User Data Policy, including its Limited Use requirements.
