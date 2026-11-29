# Contributing to LinkVault

Thank you for helping keep **LinkVault** fast, privacy-preserving, and resilient!

## Principles

1. **Zero Telemetry & Zero Remote Code**: Never introduce analytics, external API calls, or remote script loading inside the Chrome extension (`src/extension/generator.ts`).
2. **Least-Privilege Permissions**: Keep `manifest.json` scoped strictly to `https://www.linkedin.com/my-items/*`, `scripting`, `storage`, and `downloads`.
3. **Parser Parity**: Whenever updating DOM extraction selectors or canonical URL logic in `src/extension/generator.ts` (`content.js`), mirror the exact update inside `parseLinkedInSavedPostsHtml` in `src/extension/exporters.ts`.

## Local Development

Use Node 22 (`nvm use`) and npm. `package-lock.json` is the supported lockfile. Install Chromium once with `npx playwright install chromium` (Linux: add `--with-deps`).

```bash
npm ci
npm run dev              # Web landing page & studio on http://localhost:3000
npm run build:extension  # Generates unpacked Chrome extension in extension-dist/
npm run lint             # TypeScript check (tsc --noEmit)
npm run check            # Agent guard tests + smoke test: build, syntax-check, headless load (run before every PR)
npm run build            # Production Vite build
```

## Working with coding agents

Claude Code, Cursor and GitHub Copilot pick up the shared skills, review agents and guard hook described in [AGENTS.md](AGENTS.md#agent-tooling). Before opening a PR that touches the manifest, storage, exports or parsing, run the `privacy-reviewer` or `parser-parity-reviewer` agent and include its verdict.

## Reporting LinkedIn DOM Changes

LinkedIn periodically updates its saved-posts markup. Please use the **DOM Selector Broken** issue template and strip any personal messages or private profile information before sharing HTML snippets.

## Review and releases

Use the PR template, describe checks run and skipped, and add regression coverage. Run the real-page checklist in [docs/TESTING.md](docs/TESTING.md) for parser changes. Keep generated files and real account data out of commits.

Read [AGENTS.md](AGENTS.md) for architecture and engineering guardrails, [SECURITY.md](SECURITY.md) for private vulnerability reports, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations.

Only maintainers publish releases. Follow [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md); never rewrite a published tag.
