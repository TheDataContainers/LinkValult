# Check commands — PROPOSED by adopt-project from detection (confirm in setup-harness)

| Key | Command |
|---|---|
| test | `none yet` |
| typecheck | `npm run check` |
| lint | `npm run lint` |
| build | `npm run build` |
| gate | release/gate script detected — confirm path |
| parity | `git fetch -q && test "$(git rev-parse HEAD)" = "$(git rev-parse @{u})"` |
| health | none yet |
| security | security config detected — confirm command |
| verify | design/render gate detected — confirm command |
