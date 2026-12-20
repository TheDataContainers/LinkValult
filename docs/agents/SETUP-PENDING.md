# Setup pending

Laid down by a harness bootstrap script. The project is NOT configured until the `setup-harness` skill has run.
Next agent session: run `setup-harness`. It reads `docs/agents/HARNESS-ADOPTION.md` (if present) and the detection from
`~/.agents/harness/scripts/detect-project.sh .`, proposes answers, confirms them, and deletes this file when done.
