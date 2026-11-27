# LinkVault Privacy Policy

**Last Updated:** November 2026

LinkVault ("the Extension") is an open-source, local-first Chrome Extension designed to let users export and organize their own saved LinkedIn posts (`linkedin.com/my-items/saved-posts/`) into CSV, JSON, and Markdown files.

## 1. Data Collection & Transmission

**LinkVault does not collect, transmit, sell, or share any user data.**

- All page parsing, deduplication, filtering, and file generation run **100% locally** inside your browser.
- LinkVault makes **zero network requests** to external servers, analytics endpoints, telemetry services, or third-party APIs.
- LinkVault does not collect browsing history, LinkedIn credentials, session cookies, or personal identifiers.

## 2. Local Storage

LinkVault uses the browser's `chrome.storage.local` API solely on your device to store:
- Your extension preferences (scroll pacing, post limit, export format, and selected columns).
- Your extracted saved posts for display and export in the LinkVault Workbench (`dashboard.html`).
- Canonical URL/URN checkpoints used to support incremental sync and prevent duplicate rows.

You can clear all locally stored data at any time from inside the LinkVault Workbench (**Clear** / **Reset** buttons) or by removing the extension from Chrome.

## 3. Permissions Usage

- **`activeTab` & `scripting`**: Used strictly after you click the LinkVault popup or **Scan LinkedIn Tab** button to verify you are on `linkedin.com/my-items/saved-posts/` and run the local extraction script.
- **`host_permissions` (`https://www.linkedin.com/my-items/*`)**: Scoped exclusively to LinkedIn's saved-items pages so the content script only loads where needed.
- **`storage`**: Persists your settings, sync checkpoints, and workbench posts locally on your device.
- **`downloads`**: Saves your exported `.csv`, `.json`, or `.md` files directly to your local disk.

## 4. Independent Project Disclaimer

LinkVault is an independent open-source utility and is not affiliated with, endorsed by, or sponsored by LinkedIn Corporation.

## 5. Contact

Questions or issues can be submitted via the project's public GitHub repository issue tracker.
