# Release checklist

Use this for every release. Record results in the release PR. Items marked **Owner** need the maintainer; automation cannot approve them.

Release assets are built by the Release workflow ([`.github/workflows/release.yml`](../.github/workflows/release.yml)) when the Owner pushes a version tag. See [ADR 0007](decisions/0007-build-releases-in-ci.md). Sections 1 to 3 happen in the release PR, before the tag exists.

## 1. Code and version

- [ ] Release branch is reviewed and CI passed on the exact commit.
- [ ] `package.json` version is bumped (semantic versioning) and `CHANGELOG.md` has a dated entry.
- [ ] `package-lock.json` is the only lockfile and `npm ci` succeeds on a clean checkout.

## 2. Automated validation (clean checkout)

```sh
npm ci
npx playwright install chromium
npm run check
npm run build
npm audit --audit-level=high
gitleaks git . --log-opts=--all --redact
```

- [ ] All pass. Note any skipped step and why.

## 3. Manual validation

- [ ] Real LinkedIn checklist in [TESTING.md](TESTING.md) done on a test account or one whose data you are comfortable using.
- [ ] Extension reloaded and LinkedIn tab reloaded before testing.
- [ ] CSV opened in a spreadsheet app; Obsidian ZIP extracted and checked.

## 4. Package (dry run in the release PR)

- [ ] `npm run build:cws-assets` run from the release commit, then `node scripts/release-assets.mjs v<version>`. It checks that the tag, `package.json`, the dated changelog section, and the ZIP manifest agree, and that the ZIP has `LICENSE` and `licenses/`.
- [ ] Screenshots show the shipped UI with invented data only.

## 5. Privacy and policy

- [ ] Permissions unchanged, or new ones justified in `CHROME_WEB_STORE.md` and `PRIVACY.md`.
- [ ] Privacy policy URL opens without signing in.
- [ ] Store data disclosures match `PRIVACY.md` and actual behavior.

## 6. Tag and publish (Owner)

- [ ] The release PR is merged to `main`, and CI passed on the merge commit.
- [ ] **Owner** tags that commit and pushes the tag:

  ```sh
  git switch main && git pull --ff-only
  git tag -a v<version> -m "LinkVault <version>"
  git push origin v<version>
  ```

- [ ] The Release workflow passed and opened a draft release with `linkvault-v<version>.zip`, its `.sha256`, and notes from the changelog.
- [ ] The draft's assets downloaded again and verified: `shasum -a 256 -c linkvault-v<version>.zip.sha256`, and once the repository is public, `gh attestation verify linkvault-v<version>.zip --repo TheDataContainers/LinkValult`.
- [ ] **Owner** publishes the draft release.
- [ ] **Owner** uploads the same ZIP to the Chrome Web Store and submits it.
- [ ] Tags are never moved or reused. If the workflow fails, fix it in a new reviewed commit and release a new patch version.
