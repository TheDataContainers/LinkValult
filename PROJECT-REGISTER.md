# PROJECT-REGISTER.md — Part 1: this project's law

The per-project law file the `AGENTS.md` shim imports. One source of truth: if a rule is here, it is nowhere else in this repo.
setup-harness fills this from what it finds; unknowns stay `TBD — ask`. (Examples in comments are from the fictional "Acorn Tally".)

## What this is
TBD — ask  <!-- e.g. Acorn Tally: an offline-first tally counter web app. Solo owner. -->

## Stack (locked)
TBD — ask  <!-- e.g. TypeScript · static frontend · one serverless API function · SQLite -->

## Locked decisions
TBD — ask  <!-- e.g. 1. No user accounts in v1; device-local storage only (ADR-0001). -->

## Check commands
Single source: `docs/agents/commands.md` (test, typecheck, lint, build, gate, parity, health, security, verify). Not repeated here.

## Tier binding (ROUTING.md tiers → this project's actual tools/models)
- top tier: TBD — ask · mid tier: TBD — ask · small tier: TBD — ask
- Builder classes → tools: interactive TBD · terminal TBD · background TBD

## Thresholds
- Blocker age clock: 14 days  <!-- default from AGENTS.core.md; change only with a reason -->
- Dependency audit blocking severity: high
- Status docs must be fresher than: TBD — ask  <!-- e.g. 48h -->

## Standards file (read by the reviewer, not loaded into steering)
TBD — ask  <!-- e.g. docs/STANDARDS.md -->

## Release flow
TBD — ask  <!-- e.g. scripts/release.sh: clean tagged tree → checks → QA deploy → QA-pass marker ≤24h same HEAD → typed PROMOTE -->
