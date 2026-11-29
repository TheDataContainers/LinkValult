# 0006. Agent guardrails as code

- **Status:** Accepted
- **Date:** 2026-11-29
- **Implemented by:** [`scripts/agent-guard.mjs`](../../scripts/agent-guard.mjs), hook entries in [`.claude/settings.json`](../../.claude/settings.json), [`.cursor/hooks.json`](../../.cursor/hooks.json), and [`.github/hooks/guardrails.json`](../../.github/hooks/guardrails.json), skills in `.claude/skills/`, agents in `.claude/agents/` and `.github/agents/`, and tests in [`scripts/agent-guard.test.mjs`](../../scripts/agent-guard.test.mjs) and [`scripts/agent-config.test.mjs`](../../scripts/agent-config.test.mjs)

This record documents a decision put into effect alongside it.

## Context

Much of the work on LinkVault is done with coding agents in Claude Code, Cursor, and GitHub Copilot. [`AGENTS.md`](../../AGENTS.md) lists rules that matter for this project: do not edit generated output (`extension-dist/`, `cws-assets/`, `dist/`, `smoke-output/`), do not push, publish, or submit without explicit permission, never replace a tag, and never change repository visibility. Written rules depend on each agent reading and following them. A single mistake, such as a force push or a moved release tag, is hard to undo and conflicts with the [release checklist](../RELEASE_CHECKLIST.md).

Each tool has its own format for hooks, skills, and agent definitions. The repository already ships Impeccable design hooks for Cursor and Copilot ([`.github/hooks/impeccable.json`](../../.github/hooks/impeccable.json), [`.cursor/hooks.json`](../../.cursor/hooks.json)).

## Decision

The repository ships its agent guardrails as code, shared across the three tools.

- **One guard script.** [`scripts/agent-guard.mjs`](../../scripts/agent-guard.mjs) runs as a pre-tool-use hook in each tool, with a `--format` flag for each tool's hook protocol. It blocks edits to generated output (`extension-dist/`, `cws-assets/`, `dist/`, `smoke-output/`, `node_modules/`). It blocks commands that force-push, delete remote refs, push, move, or delete tags, create or edit GitHub releases, change repository visibility, upload to the Chrome Web Store, publish to npm, or discard uncommitted work. It also blocks package managers other than npm.
- **Shared skills.** Project skills (for example parser changes, scan debugging, and releases) live in `.claude/skills/`, which all three tools read.
- **Shared review agents.** Review agents (parser parity, privacy, release audit) live in `.claude/agents/` and are mirrored to `.github/agents/` for Copilot.
- **Tested configuration.** `npm run check` runs `npm run test:tooling`. The tests cover the guard's rules, check that each tool's hook calls the shared guard, that every Claude agent has an identical Copilot mirror, and that paths cited by skills and agents exist. Drift between tools fails CI.

The guard is a seatbelt, not a security boundary.

## Consequences

- The most damaging rules in [`AGENTS.md`](../../AGENTS.md) are enforced at the point of action instead of relying on the agent's reading of the document.
- Blocked actions still happen when they should: the Owner runs them directly, outside the agent, after explicit approval.
- A determined user, a disabled hook, the `LINKVAULT_AGENT_GUARD=off` session override, or a command the guard's patterns do not recognize can bypass it. Branch protection, Owner approval of releases, and Chrome Web Store account access remain the real controls.
- Three configuration formats must be kept in step. The tests catch missing or diverging entries but not every behavioral difference between tools.
- False positives are possible, for example a harmless command that matches a blocked pattern. Fix the pattern in the guard and add a test case.

## Alternatives considered

- **Rules in `AGENTS.md` only:** no enforcement. Rejected as the only control.
- **Separate guard logic per tool:** three copies drift. Rejected in favor of one script.
- **Rely only on GitHub branch protection:** protects the remote but not local generated files, local tags, or commands such as store uploads. Kept as a complementary control.
