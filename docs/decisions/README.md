# Architecture decision records

This folder records the significant technical and product decisions behind LinkVault. Each record (ADR) explains the context, the decision, its consequences, and the alternatives that were considered. Read these before changing a boundary they describe, such as permissions, storage, or how the extension is built.

Records 0001 to 0007 were written on 2026-11-29. Records 0001 to 0005 document decisions that were already in effect; 0006 and 0007 were put into effect alongside their records. Each one cites the file, test, or commit that implements it.

## Index

| ADR | Title | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-local-first-no-server.md) | Local-first, no server | Accepted | 2026-11-29 |
| [0002](0002-least-privilege-permissions.md) | Least-privilege permissions | Accepted | 2026-11-29 |
| [0003](0003-generate-extension-from-typescript.md) | Generate the extension from TypeScript | Accepted | 2026-11-29 |
| [0004](0004-no-telemetry-measure-outcomes-externally.md) | No telemetry; measure outcomes externally | Accepted | 2026-11-29 |
| [0005](0005-accept-linkedin-dom-dependency.md) | Accept the LinkedIn DOM dependency, within strict limits | Accepted | 2026-11-29 |
| [0006](0006-agent-guardrails-as-code.md) | Agent guardrails as code | Accepted | 2026-11-29 |
| [0007](0007-build-releases-in-ci.md) | Build releases in CI from tags | Accepted | 2026-11-29 |

## Status values

- **Proposed**: under discussion in a pull request. Not yet binding.
- **Accepted**: the current decision. Code and docs must follow it.
- **Superseded**: replaced by a later ADR. The record stays in place and names its replacement.

## Add a record

1. Copy [`0000-template.md`](0000-template.md) to `NNNN-short-title.md`, using the next unused number with four digits.
2. Fill in every section. Keep it to about one page. Cite files, tests, or commits instead of describing code from memory.
3. Set the status to **Proposed** and open a pull request with the change it describes, or on its own if the decision comes first.
4. Set the status to **Accepted** when the pull request merges, and add a row to the index above.

Do not rewrite the decision in an accepted record. To change a decision, write a new ADR, set the old record's status to `Superseded by NNNN`, and update both rows in the index. Fixing typos, broken links, or stale file paths in place is fine.

Write an ADR when a change would alter a boundary in [AGENTS.md](../../AGENTS.md): permissions, data leaving the device, telemetry, remote code, build and packaging, or release discipline. Routine fixes do not need one.

Product requirements, the roadmap, metrics, and the risk register live in [`docs/product/`](../product/README.md).
