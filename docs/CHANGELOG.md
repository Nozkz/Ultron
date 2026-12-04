# Changelog

## 2026-12-04 — Knowledge page, command palette
- Knowledge page over the research store; Ctrl+K palette; safe link opening from the window.

## 2026-12-04 — M12 injection guard
- `injection.mjs` + tool wrapping: scan untrusted content, taint the turn, ask before outward actions; flagged content logged in the audit chain.

## 2026-12-04 — M11 modules
- Module framework (records table in the vault, `modules/index.mjs`) with trading research (paper only), reselling and the What If? content studio.

## 2026-12-04 — Budget guard
- `budget.mjs`: daily token budget with warn/stop in the turn loop; `budget` tool to read or set it (not from the phone).

## 2026-12-04 — M10 3D head
- Real 3D head in the ULTRON window (head3d.js + GLB from scripts/make_head.py). The Meshy model could not be downloaded on the free plan; the Blender head could not be copied off the PC without folder access, so the same sculpt is generated in code.

## 2026-12-04 — M8 phone gateway
- `telegram.mjs`: long-polling bot, pairing, status keyword, remote requests through the queue under a no-approvals policy; tools phone_connect/status/disconnect; self-check entry.

## 2026-12-04 — Identity
- `persona.mjs`: ULTRON's identity in one editable file; honesty rules cannot be edited away; `persona_set` changes tone/address/length on request.

## 2026-12-04 — Project continuity
- Projects in the vault with typed notes and briefs; the project named in a request or open on screen is loaded into the turn automatically.

## 2026-12-04 — M4 audit log
- Hash-chained, append-only audit table in the vault; tool calls, approvals (allowed/denied) and model calls recorded; chain verified by the self-check.

## 2026-12-04 — M6 research engine
- Claims table in the vault with FTS search, cross-checking by independent hosts, contradictions and freshness; `evidenceReport` cites numbered sources. Tools for chat and researcher agents; World briefing rewritten to save sourced claims.

## 2026-12-04 — M5 code harness
- `codeharness.mjs` + tools: every coding task gets its own branch and worktree; checks run by ULTRON through the safety gate; results and branch remembered in the vault; merging stays with the user.

## 2026-12-04 — Memory Vault page
- Vault page in the ULTRON window (dock: Vault): search, kind filters, history, pin, forget, add, export (JSON + Markdown), backup; all through `vaultpage.mjs` to the real vault.

## 2026-12-04 — M2 Memory core, self-knowledge, ULTRON window
- Memory Vault (`vault.mjs`) with FTS5 search, supersede history, provenance, secrets refused, relations, backup, export/import.
- Vault in every turn: relevant memories injected into the live state; legacy facts imported once; new facts mirrored; forget removes both.
- Outcome records for every request (completed / failed / cancelled, timing, tool failures); thumbs up/down stored on the outcome.
- Self-knowledge: live capability checks (`self_status`) and outcome review with grouped errors and fixes (`self_review`).
- Standing routines: Nightly self-review and World briefing (background researcher agents writing to the vault).
- ULTRON window: Face Mode + Command Center, faceted 3D face, segmented rings, 13 states, glass UI, Systems tile from real checks.
- Rebrand of visible text to ULTRON; updater/issue links to Nozkz/Ultron.
