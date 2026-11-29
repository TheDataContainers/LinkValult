# Release checklist

Use this for every release. Record results in the release PR. Items marked **Owner** need the maintainer; automation cannot approve them.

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

## 4. Package

- [ ] `npm run build:cws-assets` run from the release commit.
- [ ] ZIP manifest version equals `package.json`; ZIP contains `LICENSE` and `licenses/`.
- [ ] SHA-256 recorded; the release asset re-downloaded and verified.
- [ ] Screenshots show the shipped UI with invented data only.

## 5. Privacy and policy

- [ ] Permissions unchanged, or new ones justified in `CHROME_WEB_STORE.md` and `PRIVACY.md`.
- [ ] Privacy policy URL opens without signing in.
- [ ] Store data disclosures match `PRIVACY.md` and actual behavior.

## 6. Publish (Owner)

- [ ] **Owner** approves tagging and publishing the GitHub release.
- [ ] **Owner** approves Chrome Web Store submission.
- [ ] Tags are never moved or reused after publishing.
