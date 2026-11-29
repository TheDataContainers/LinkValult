---
name: scan-debug
description: Use when a LinkVault scan fails or misbehaves, for example a "Scan needs attention" panel, a Chrome error such as "Cannot access contents of the page", a scan stuck on Scanning, zero posts found, or wrong counts. Maps the message to code, reproduces the tab state in headless Chromium with a routed synthetic LinkedIn page, and turns the finding into a regression test.
---

# Scan debugging

Scans cross three runtimes: the popup or Workbench page, the generated content script in the LinkedIn tab, and Chrome's tab lifecycle. Most failures come from the tab, not the parser.

## 1. Map the message to code

- Messages written by LinkVault ("LinkedIn did not respond", "The LinkedIn tab changed during the scan", "Chrome blocked access to the LinkedIn tab") come from `createScanSession` in `src/extension/uiRuntime.ts`.
- "LinkedIn may have changed its layout" means the scan finished with zero posts. Use the `parser-change` skill.
- Raw Chrome errors come from `chrome.scripting.executeScript` or `chrome.tabs.sendMessage`. The tab lookup is in `startPopupScan` and `startDashboardScan` in `src/extension/generator.ts`.

## 2. Reproduce the tab state

Build the extension, then probe each tab state:

```sh
npm run build:extension
node .claude/skills/scan-debug/scripts/tab-states.mjs
```

The script loads `extension-dist/` in headless Chromium, routes `https://www.linkedin.com/**` to a synthetic page, and for each state prints what the extension sees: URL query matches, content-script ping, and whether injection succeeds. Add a state to the script when you suspect a new one.

Known behavior, verified in Chromium 159:

- Chrome widens the `https://www.linkedin.com/my-items/*` host permission to `https://www.linkedin.com/*`, so a permission error usually means the frame is not a live LinkedIn document. It does not mean the manifest is too narrow. Do not widen permissions.
- A tab discarded by Memory Saver keeps its URL, so `chrome.tabs.query` still finds it, but injection fails with "Cannot access contents of the page". The scan session reloads discarded tabs first.
- In-app navigation into Saved Posts does not run the declared content script. The scan injects it on demand.
- After an extension reload, old content scripts are orphaned until the LinkedIn tab reloads.
- Reloading the tab mid-scan must end in the error panel with a working Retry, never a stuck "Scanning".

## 3. Lock it in

Add a check to `scripts/design-smoke.mjs` that recreates the state and asserts the user-visible result, such as the status text, the error panel, and vault contents. The test "Workbench scan reloads a discarded Saved Posts tab" shows the pattern. Confirm the new check fails without the fix, then run `npm run check`.

## 4. Real-page confirmation

Ask the user to repeat the scenario on their logged-in LinkedIn tab after reloading the extension and the tab. Do not log in yourself or read their vault.
