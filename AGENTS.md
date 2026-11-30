# Engineering guide

## Product and ownership

LinkVault is a local-first Chrome MV3 extension and a React/Vite web studio. There is no server or AI API. Do not introduce telemetry, remote code, or broader permissions as a convenience.

- `src/extension/generator.ts`: generated manifest, content script, background worker, popup and dashboard.
- `src/extension/exporters.ts`: web-studio parser, normalization and exports. Keep parser behavior aligned with the content script.
- `src/extension/uiRuntime.ts`: shared generated runtime helpers.
- `src/components/`: web UI, separate from the generated extension UI.
- `scripts/`: extension packaging, actual store screenshots, smoke/design tests, and the agent guard.

Edit source, not `extension-dist/`, `cws-assets/`, `dist/`, or `smoke-output/`. These outputs are regenerated. Use Node 22 and npm; `package-lock.json` is the only supported lockfile.

## Validation

```sh
npm ci
npx playwright install chromium
npm run check
npm run build
npm audit
```

Linux needs `npx playwright install --with-deps chromium`. `npm run check` exercises the extension in a temporary Chromium profile, not a logged-in LinkedIn account. Follow `docs/TESTING.md` for real-page validation and record what was skipped. Do not call a feature ready based on type checking alone.

When changing parser, storage, or scan behavior, cover first scan, repeated scans, new posts, Clear/rescan, failure, Retry, Stop, and tab reload. Test imports and every affected export with hostile text and URLs. Keep synthetic fixtures free of personal information.

## Agent tooling

Claude Code, Cursor and GitHub Copilot share one setup. Change the source file, not a copy.

- **Skills** in `.claude/skills/` (all three tools read this folder): `parser-change`, `release`, `scan-debug`.
- **Review agents** in `.claude/agents/` (Claude Code and Cursor), mirrored to `.github/agents/*.agent.md` for Copilot: `privacy-reviewer`, `parser-parity-reviewer`, `release-auditor`. Keep each mirror identical to its source.
- **Guard hook** `scripts/agent-guard.mjs` runs before tool use via `.claude/settings.json`, `.cursor/hooks.json` and `.github/hooks/guardrails.json`. It blocks edits to generated output, foreign lockfiles and `.env` files, plus force-pushes, tag pushes and rewrites, release and store publishing, visibility changes, and commands that discard uncommitted work. It is a seatbelt, not a security boundary. A maintainer can disable it for one session with `LINKVAULT_AGENT_GUARD=off`.
- `npm run test:tooling` (part of `npm run check`) tests the guard against each tool's payload format, verifies that skills, mirrors and hook paths stay consistent, and tests the release asset script.

Product context lives in `PRODUCT.md` and `docs/product/`. Record lasting technical or product decisions in `docs/decisions/`.

## Working safely

Preserve existing and untracked user work. Never wipe a real vault, log into an account, upload user data, change repository visibility, push, publish a release, or submit to Chrome Web Store without explicit permission for that action.

Keep private transcripts and recovery notes outside Git. Scan the full reachable Git history before a private repository goes public. Never print detected secrets. Follow `SECURITY.md` for private reports.

## Release discipline

Use `docs/RELEASE_CHECKLIST.md`. Release assets are built by `.github/workflows/release.yml` when the owner pushes a version tag ([ADR 0007](docs/decisions/0007-build-releases-in-ci.md)). Release ZIPs must come from the reviewed commit, match the version/tag, include licenses, and carry a SHA-256 checksum. Never replace an existing tag or silently publish a changed artifact under it. Store screenshots must show the actual shipped UI using invented data.

Separate automated evidence from manual checks and owner approvals. Do not claim Chrome policy or LinkedIn legal approval.
