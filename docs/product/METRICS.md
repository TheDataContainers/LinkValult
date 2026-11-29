# LinkVault metrics

- **Owner role:** Maintainer
- **Last reviewed:** 2026-11-29
- **Related:** [ADR 0004](../decisions/0004-no-telemetry-measure-outcomes-externally.md), [roadmap](ROADMAP.md), [risks](RISKS.md)

LinkVault collects no usage data ([ADR 0004](../decisions/0004-no-telemetry-measure-outcomes-externally.md)). Every metric here comes from a source outside the product, or from information users choose to send. Do not add analytics to fill a gap; note the gap instead.

No baselines exist yet because the extension is not on the store. Where a target says "Baseline after first 4 weeks on the store; set target then", record the baseline at the end of week 4 and set the target at that review.

## Sources

| Source | What it provides | Limits |
| --- | --- | --- |
| Chrome Web Store Developer Dashboard | Installs, uninstalls, weekly users, ratings, reviews | Aggregate and delayed. Record the dashboard's own definition of each figure the first time it is used |
| GitHub issues | Reports by template (`dom-selector-broken`, bug, feature request) | Only users who choose to report. Requires a public repository |
| GitHub repository and releases | Stars, release asset downloads | Reflects developer interest more than store users |
| Release pull requests | Results of the manual LinkedIn test in [`docs/TESTING.md`](../TESTING.md) | One tester, one account per run |
| GitHub Actions | Smoke workflow results | Fixtures only; does not prove the live layout |

## North-star metric

**Weekly users retained on the store.** The Chrome Web Store weekly users figure. It is the best available signal that people install LinkVault and keep it, which implies scans and exports keep working for them.

| Field | Value |
| --- | --- |
| Definition | Weekly users as reported by the Chrome Web Store Developer Dashboard |
| Source | Chrome Web Store Developer Dashboard |
| Cadence | Weekly during the launch month, then monthly |
| Owner | Maintainer |
| Target | Baseline after first 4 weeks on the store; set target then |

## Supporting metrics

| Metric | Definition | Source | Cadence | Owner | Target |
| --- | --- | --- | --- | --- | --- |
| Installs | New installs in the period | Store dashboard | Weekly, then monthly | Maintainer | Baseline after first 4 weeks on the store; set target then |
| Net installs | Installs minus uninstalls in the period | Store dashboard | Weekly, then monthly | Maintainer | Baseline after first 4 weeks on the store; set target then |
| Average rating and rating count | Mean star rating and number of ratings to date | Store dashboard | Weekly, then monthly | Maintainer | Baseline after first 4 weeks on the store; set target then |
| Review themes | Count of reviews by theme (scan failed, export issue, privacy praise or concern, feature request), tagged by hand | Store reviews | Weekly, then monthly | Maintainer | No target; informs the roadmap |
| Feature requests | New issues using the feature request template | GitHub issues | Monthly | Maintainer | No target; informs the roadmap |
| GitHub stars | Total stars | GitHub | Monthly | Maintainer | No target; context only |
| Release downloads | Downloads of the release ZIP per release | GitHub releases | Per release | Maintainer | No target; context only |
| Manual test pass | Whether steps 1 to 8 of the manual LinkedIn test passed on the release commit | Release pull request | Per release | Maintainer | Pass on every release |

## Guardrail metrics

Guardrails warn that something is going wrong even if the north star looks fine. A breach starts the response in the "Action" column.

| Metric | Definition | Source | Cadence | Owner | Target | Action on breach |
| --- | --- | --- | --- | --- | --- | --- |
| Uninstall rate | Uninstalls divided by installs in the same period | Store dashboard | Weekly, then monthly | Maintainer | Baseline after first 4 weeks on the store; set target then | Read recent reviews and issues for a cause; run the manual test |
| Data-loss or privacy complaints | One- and two-star reviews, plus issues, that mention lost posts, missing data, or privacy | Store reviews, GitHub issues | Weekly, then monthly | Maintainer | Zero unaddressed. Each one gets a reply and a triage decision | Reproduce with invented data; treat confirmed data loss as a release blocker |
| Layout breakage reports | New `dom-selector-broken` issues in the period, and the count still open | GitHub issues | Weekly, then monthly | Maintainer | Baseline after first 4 weeks on the store; set target then | Run the manual test on the live page; start a patch release if confirmed |
| Time to fix layout breakage | Days from the first confirmed `dom-selector-broken` report to a fixed version published on the store | GitHub issues, store dashboard | Per incident | Maintainer | Baseline after the first incident; set target then | Review what slowed the fix at the next metrics review |
| CI pass rate on `main` | Share of smoke workflow runs on `main` that pass | GitHub Actions | Monthly | Maintainer | Every release commit passes (required by the [release checklist](../RELEASE_CHECKLIST.md)) | Fix before any release; investigate flaky checks |
| Store policy actions | Rejections, warnings, or takedown notices from the Chrome Web Store | Store dashboard and email | As received | Owner | Zero | Follow the contingency for the store review risk in [RISKS.md](RISKS.md) |
| Security reports | Private vulnerability reports received, and how many are open | GitHub security advisories | Monthly | Maintainer | All acknowledged; confirmed issues fixed in a patch release | Follow [`SECURITY.md`](../../SECURITY.md) |

## Review ritual

- **Launch month:** weekly, starting the week the listing goes live.
- **After the launch month:** monthly, plus an extra review after any guardrail breach or store policy action.
- **Who:** Maintainer runs it. The Owner joins when a store, legal, or repository decision is needed.
- **Where:** a GitHub issue or discussion per review, using the template below. Do not paste personal data from reviews or issues; summarize and link.

### Review template

```markdown
## Metrics review: YYYY-MM-DD (period: YYYY-MM-DD to YYYY-MM-DD)

### North star
- Weekly users: <value> (previous: <value>)

### Supporting
- Installs / uninstalls / net: <values>
- Rating: <average> from <count> ratings
- Review themes: <theme: count, ...>
- New feature requests: <count>

### Guardrails
- Uninstall rate: <value> (target: <target or "baseline pending">)
- Data-loss or privacy complaints: <count>, all triaged? <yes/no>
- dom-selector-broken: <new> new, <open> open
- Time to fix (if an incident closed): <days>
- CI pass rate on main: <value>
- Store policy actions: <none or summary>
- Security reports: <count>, open: <count>

### Breaches and actions
- <metric>: <what happened> -> <action, owner role, issue link>

### Decisions
- <roadmap or risk register changes>
```
