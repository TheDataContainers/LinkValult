---
name: release
description: Use when preparing, packaging or auditing a LinkVault release, including version bumps, changelog entries, the Chrome Web Store ZIP and its SHA-256, store screenshots, and GitHub release drafts. Prepares evidence for the owner and stops before any publish step.
---

# Release

`docs/RELEASE_CHECKLIST.md` is the source of truth. This skill is how an agent works through it. The agent prepares and verifies. The owner tags, publishes and submits. Release assets are built by `.github/workflows/release.yml` when the owner pushes a version tag (`docs/decisions/0007-build-releases-in-ci.md`).

## Rules

- A release artifact comes from one reviewed commit. Rebuild it from that commit; never reuse a ZIP built from a working tree with changes.
- Never move, delete or reuse a tag, and never replace an asset on a published release. The guard hook blocks tag pushes and rewrites, `gh release create|upload|edit|delete`, store uploads and visibility changes.
- Store screenshots show the shipped UI with invented data only.
- Never claim Chrome Web Store policy approval or LinkedIn legal approval.

## Steps

1. **Pin the commit.** `git status` is clean and `git rev-parse HEAD` is the reviewed commit. CI passed on that exact commit.
2. **Version and notes.** `package.json` version follows semantic versioning, and `CHANGELOG.md` has a dated section for it. Permission changes are justified in `docs/CHROME_WEB_STORE.md` and `PRIVACY.md`.
3. **Automated validation** on a clean install:

   ```sh
   npm ci
   npx playwright install chromium
   npm run check
   npm run build
   npm audit --audit-level=high
   gitleaks git . --log-opts=--all --redact
   ```

   Never print a detected secret. Report only that one was found and where.
4. **Package.** `npm run build:cws-assets` rebuilds `extension-dist/` and writes `cws-assets/`. Then verify:

   ```sh
   (cd cws-assets && shasum -a 256 -c linkvault-cws-upload.zip.sha256)
   unzip -p cws-assets/linkvault-cws-upload.zip manifest.json | node -e "process.stdin.on('data',d=>console.log(JSON.parse(d).version))"
   unzip -l cws-assets/linkvault-cws-upload.zip | grep -E 'LICENSE|licenses/'
   ```

   The manifest version must equal `package.json`. Then dry-run the release packaging the workflow will run:

   ```sh
   node scripts/release-assets.mjs v<version>
   ```

   It fails if the tag, `package.json`, the dated changelog section, or the ZIP manifest disagree.
5. **Manual validation.** Ask the user to run the real-page checklist in `docs/TESTING.md`. Record which steps ran.
6. **Hand off.** Give the owner a release summary:
   - Commit SHA, version, ZIP path, SHA-256.
   - Automated results with counts.
   - Manual results, and steps skipped with reasons.
   - Owner approvals still needed: merge to `main`, push the tag (the `docs/RELEASE_CHECKLIST.md` section 6 commands), publish the draft release the workflow opens, Chrome Web Store submission, and any repository visibility change.

## Done when

The owner has everything needed to publish without rerunning anything, and nothing has been tagged, uploaded or submitted by the agent.
