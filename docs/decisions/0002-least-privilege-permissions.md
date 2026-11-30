# 0002. Least-privilege permissions

- **Status:** Accepted
- **Date:** 2026-11-29
- **Implemented by:** `generateManifestJson()` in [`src/extension/generator.ts`](../../src/extension/generator.ts), the permission checks in [`scripts/smoke-test.mjs`](../../scripts/smoke-test.mjs), commit `6aee448`

This record documents a decision already in effect when it was written. The host-permission finding below was verified on 2026-11-29.

## Context

Chrome Web Store reviewers look closely at permissions, and broad host access leads to stronger install warnings and longer review. Users of a privacy-first tool also expect the extension to ask for no more than it uses. Earlier builds requested `unlimitedStorage` and `activeTab`; release 2.1.0 removed both (see [`CHANGELOG.md`](../../CHANGELOG.md)).

## Decision

The manifest declares exactly:

- `permissions`: `scripting`, `storage`, `downloads`.
- `host_permissions`: `https://www.linkedin.com/my-items/*`.
- `content_scripts[0].matches`: `https://www.linkedin.com/my-items/*`.

`npm run check` fails if any of these differ ("permissions and host access exactly match the documented boundary"). It also fails if `unlimitedStorage` or `activeTab` returns. Adding a permission requires a new ADR and matching updates to [`docs/CHROME_WEB_STORE.md`](../CHROME_WEB_STORE.md) and [`PRIVACY.md`](../../PRIVACY.md).

The scan code only injects into tabs whose URL matches `https://www.linkedin.com/my-items/saved-posts*`.

## Finding: Chrome widens host permissions to the origin

Chrome does not honor the path in a host permission. Loading the built `extension-dist/` in Chromium 159.0.8154.6 and calling `chrome.permissions.getAll()` returned:

```json
{ "origins": ["https://www.linkedin.com/*", "https://www.linkedin.com/my-items/*"],
  "permissions": ["downloads", "storage", "scripting"] }
```

The effective grant is therefore the whole `https://www.linkedin.com` origin. Content script `matches` do honor paths, so the automatic content script still runs only on saved-items pages, and LinkVault's own code only injects into the Saved Posts tab. The narrow path describes what the code does. It is not a boundary that Chrome enforces.

We keep the narrow declaration because:

- It states the intended scope to reviewers and readers of the manifest, and it matches the content script scope.
- Declaring `https://www.linkedin.com/*` would grant the same access while signalling a broader intent.
- The smoke check pins the exact string, so any widening shows up as a deliberate, reviewed diff.

## Consequences

- The extension can only read pages on `www.linkedin.com`, and its code limits itself to saved-items pages.
- Public wording must not claim that Chrome restricts LinkVault to `/my-items/*`. [`PRIVACY.md`](../../PRIVACY.md) section 4 and [`docs/CHROME_WEB_STORE.md`](../CHROME_WEB_STORE.md) section 3 currently say "only" about the declared path. Reviewing that wording before store submission is an open Owner decision, tracked in [`PRODUCT.md`](../../PRODUCT.md) and [`docs/product/RISKS.md`](../product/RISKS.md).
- Without `unlimitedStorage`, the vault is limited to the `chrome.storage.local` quota. The smoke test confirms 5,000 synthetic posts fit, and the Vault warns above 8 MB.

## Alternatives considered

- **`activeTab` instead of host access:** grants access only after a click on the toolbar icon in that tab, which breaks scans started from the Vault page. It was also redundant alongside the host permission. Removed in 2.1.0.
- **Declare `https://www.linkedin.com/*`:** same effective access, less precise intent. Rejected.
- **Request the host permission at runtime with `optional_host_permissions`:** could remove the install-time site warning. Candidate for later; needs validation of the scan flow and store review impact. See [`docs/product/ROADMAP.md`](../product/ROADMAP.md).
- **Keep `unlimitedStorage`:** broader than needed for typical vaults. Rejected; the 8 MB warning covers heavy users.
