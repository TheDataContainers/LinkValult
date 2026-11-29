# Security policy

## Supported releases

Security fixes target the latest release and `main`. Older builds are not maintained separately. Reload the extension and your LinkedIn tab after installing an update.

## Report a vulnerability privately

Do not post credentials, cookies, private LinkedIn content, or exploit details in a public issue.

Use [GitHub private vulnerability reporting](https://github.com/TheDataContainers/LinkValult/security/advisories/new) when it is available. Maintainers must enable it before the public launch. If the form is unavailable, open a minimal issue titled “Private security contact requested”, without sensitive details, and ask for a private reporting channel.

Include the affected version, a reproducible example using invented data, expected and observed behavior, and impact. Never send your real Chrome profile or an unredacted page dump. Response times depend on volunteer maintainer availability; no response SLA is promised.

## Security boundaries

- Reading is user-triggered and limited to LinkedIn saved-items pages.
- Posts, notes, imports, and settings remain in the local Chrome profile. They are not encrypted by LinkVault; people with access to that profile or exported files may read them.
- Extension scripts, fonts, and libraries are bundled. Do not add remote code or telemetry.
- Treat imported and scanned text and URLs as untrusted. Validate links and encode output for its destination, including spreadsheet exports.

See [PRIVACY.md](PRIVACY.md) and the [release checklist](docs/RELEASE_CHECKLIST.md).
