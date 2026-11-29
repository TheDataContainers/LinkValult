# LinkVault extension UI revamp

**Date:** 2026-11-29  
**Mode:** Operate (Impeccable) + Taste app-screen craft  
**Surfaces:** Chrome extension popup + dashboard (Vault)

## Job and audience

Chrome Web Store strangers who saved LinkedIn posts and want a local archive. Success: Scan → open Vault → export CSV in under two minutes without opening Settings.

## Thesis

LinkVault is a local archive tool, not a metrics dashboard.

| Surface | One job |
| --- | --- |
| Popup | Get posts into the vault (Scan) |
| Vault | Find a post and export it |
| Settings / Privacy / Guide | Secondary; never compete with Scan/Export |

## Popup

- Keep: tab check, Scan/Stop, status + vault count, one Vault link, error/Retry.
- Remove from first view: export format, post limit, incremental toggle, metrics grid, export/copy panel.
- Mid-scan: one status line with climbing count.
- Advanced scan options live in Vault → Settings only (popup still reads persisted config).

## Vault

- One Export control (menu) remembering last format; all formats remain.
- Scorecard → plain summary (count + last scan), not KPI tiles.
- Nav: Vault, Settings, Privacy, Guide. Sync & Schema folded under Settings as Advanced.
- Search/filters first; Import secondary; Clear/Wipe stay confirm-armed.
- Plain-language copy in primary chrome; technical terms only in Advanced.

## Visual world

Preserve zinc canvas + blue primary + Bricolage/Jakarta from `theme.ts`. Flatter surfaces, quieter borders, color on status/data, stronger type hierarchy.

## Boundaries

No new permissions, telemetry, scanner algorithm changes, or landing/web-studio redesign in this change.

## Validation

`npm run check` green; design-smoke updated for empty state, Export menu, nav labels; manual Scan → Export path under two minutes.
