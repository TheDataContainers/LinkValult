---
agent: <agent-id>          # one unique concurrent writer — from scripts/agent-id.sh (branch in solo; adapters may supply it); file name = <agent-id>.md
owner: <who runs this agent>
branch: <branch>
worktree: <absolute path of the checkout this agent writes in>
status: active             # active | paused | blocked | done
claimed:                   # soft lock: files/dirs this agent is changing (dir/ or dir/** for a subtree)
  - path/to/file
last_checkpoint: <ISO 8601 time>
commit: <HEAD SHA>
---
## Goal

## Current step

## Decisions

## Open questions

## Files touched

## Next 3 actions
1.

## Verify commands
