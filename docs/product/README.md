# Product docs

These documents describe what LinkVault is for, what v2.2 must do, where it is going, how success is judged, and what could go wrong. They expand on [`PRODUCT.md`](../../PRODUCT.md), the short product brief at the repository root that design tooling reads. Keep `PRODUCT.md` brief and put detail here.

| Document | Purpose |
| --- | --- |
| [PRD.md](PRD.md) | Problem, target user segments, jobs to be done, v2.2 scope, and functional and non-functional requirements, each tied to the automated check or manual step that proves it |
| [ROADMAP.md](ROADMAP.md) | Now, Next, and Later outcomes with exit criteria, plus what is explicitly not planned |
| [METRICS.md](METRICS.md) | North-star, supporting, and guardrail metrics from external sources only, and the review ritual |
| [RISKS.md](RISKS.md) | Risk register with likelihood, impact, mitigations, triggers, and contingencies |

## How they relate

- [Decision records](../decisions/README.md) set the boundaries: local-first, least privilege, generated extension, no telemetry, the LinkedIn DOM dependency, and agent guardrails, and CI-built releases. Product docs must stay inside them. Changing a boundary needs a new ADR first.
- The PRD's requirements point to tests in [`scripts/smoke-test.mjs`](../../scripts/smoke-test.mjs) and [`scripts/design-smoke.mjs`](../../scripts/design-smoke.mjs), and to manual steps in [`docs/TESTING.md`](../TESTING.md). If a requirement changes, update its proof in the same pull request.
- The roadmap's "Now" section mirrors the launch gates in [`docs/LAUNCH_PLAYBOOK.md`](../LAUNCH_PLAYBOOK.md) and [`docs/RELEASE_CHECKLIST.md`](../RELEASE_CHECKLIST.md). Those two documents remain the step-by-step procedures.
- Metrics guardrails and the risk register share triggers. A guardrail breach should lead to a risk register review.

## Keeping them current

- Update the "Last reviewed" line when you review a document, even if nothing changes.
- Do not invent data. Use invented or synthetic examples only when they are labeled as such.
- Refer to roles (Maintainer, Owner), not people.
