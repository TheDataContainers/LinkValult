# 0007. Build releases in CI from tags

- **Status:** Accepted
- **Date:** 2026-11-29
- **Implemented by:** [`.github/workflows/release.yml`](../../.github/workflows/release.yml), [`scripts/release-assets.mjs`](../../scripts/release-assets.mjs), and tests in [`scripts/release-assets.test.mjs`](../../scripts/release-assets.test.mjs)

This record documents a decision put into effect alongside it.

## Context

The [release checklist](../RELEASE_CHECKLIST.md) requires the release ZIP to come from the reviewed commit, match the version and tag, include licenses, and carry a SHA-256 checksum. Until now the ZIP was built on a maintainer's machine and uploaded by hand. That left room for a ZIP built from a working tree with changes, or for a draft release whose asset no longer matched the code. The first tag, `v2.1.0`, ended up with exactly that: a draft release whose ZIP digest was stale and that was never published.

GitHub can attest build provenance for files built in Actions, so a downloader can check which workflow and commit produced a file. Attestations need a public repository on non-Enterprise plans.

## Decision

LinkVault release assets are built by GitHub Actions, never on a laptop.

- **Trigger.** Pushing a tag that looks like `v1.2.3` runs the Release workflow. The Owner pushes the tag; agents cannot (the guard hook from [ADR 0006](0006-agent-guardrails-as-code.md) blocks tag pushes).
- **Gates.** The tagged commit must be on `main`. The tag must equal `package.json`'s version, `CHANGELOG.md` must have a dated, non-empty section for it, and the ZIP's manifest version must match. `npm run check`, `npm run build`, and `npm audit --audit-level=high` must pass on the tagged commit.
- **Assets.** [`scripts/release-assets.mjs`](../../scripts/release-assets.mjs) copies the freshly built store ZIP to `linkvault-v<version>.zip`, verifies its checksum and licenses, writes the `.sha256` file, and writes release notes from the changelog section.
- **Provenance.** When the repository is public, the workflow attests the ZIP with `actions/attest-build-provenance`.
- **Draft only.** The workflow opens a draft GitHub release. The Owner reviews and publishes it. If a release for the tag already exists, the workflow fails instead of replacing anything.
- **Pinned actions.** Third-party actions are pinned to full commit SHAs, and Dependabot proposes updates.

## Consequences

- The ZIP uploaded to the Chrome Web Store and attached to the release is the one CI built and tested from the tagged commit, with a checksum and, once public, a verifiable attestation.
- A mistake (wrong version, missing changelog entry, commit not on `main`) fails the workflow before anything is published. The fix is a new reviewed commit and a new version; tags are never moved.
- Publishing still needs the Owner twice: once to push the tag and once to publish the draft. Chrome Web Store submission stays manual.
- While the repository is private, releases have no attestation. Verification relies on the SHA-256 file.
- `release-assets.test.mjs` covers the tag, changelog, and ZIP checks. The workflow file itself is only exercised by a real tag push.

## Alternatives considered

- **Build locally and upload by hand:** the current failure mode. Rejected.
- **Publish the release automatically:** removes the Owner's final review. Rejected; the draft step is cheap.
- **Trigger on a published release instead of a tag push:** requires creating the release, and its tag, before anything is built or tested. Rejected in favor of building first.
- **Third-party release tooling (for example release-please):** adds a dependency and automated version bumps for a project with occasional releases. Not needed now.
