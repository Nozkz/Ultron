# ULTRON — working notes for coding agents

Fork of Roamies (AGPL-3.0). Tauri 2 shell (`showcase/tauri/src-tauri`), Node sidecar brain (`showcase/tauri/sidecar`),
web UI (`showcase/ultron` = ULTRON window, `showcase/panel` = settings, `showcase/roamies` = overlay plumbing).

## Commands
- `cd showcase/tauri/sidecar && npm ci && npm test` — all sidecar tests (stops at first failure)
- `node test/vault.test.mjs`, `node test/selfcheck.test.mjs` — the ULTRON core tests
- `./bundle.sh` — bundle the sidecar (node:sqlite stays a built-in)
- `cd showcase/tauri && ./build.sh` — full app build (Windows installer on Windows / CI)
- UI preview without the app: open `showcase/ultron/index.html?state=thinking&mode=command` (labelled PREVIEW)

## ULTRON core map
- `sidecar/vault.mjs` — Memory Vault: SQLite + FTS5, bi-temporal facts, provenance, relations, outcomes table, backup.
- `sidecar/selfcheck.mjs` — capability registry checks + outcome review (self-knowledge).
- `sidecar/sidekick.mjs` — turn loop. Vault bridge: `vault()`, `vaultRecall()` (relevant memories into each turn),
  `vaultMirror()` (learned facts copied in), `vaultOutcome()` (every request recorded), `capabilityChecks()`,
  standing routines `STANDING_JOBS` (Nightly self-review 03:17, World briefing 06:41; seeded once, user-editable).
- `sidecar/tools.mjs` — tools incl. vault_remember / vault_search / vault_forget / self_status / self_review.
- `sidecar/agents.mjs` — researcher agents also get the vault + self tools.

## Rules (from the ULTRON directive)
- No fake data in production paths; preview data only when no Tauri bridge (and labelled).
- Every action through `safety.mjs`; never store secrets (vault refuses them).
- Data folder stays `~/Roamies/Data` (ADR-002). Decisions in `docs/decisions/`.
- Update `docs/ULTRON_FEATURE_STATUS.md` and `docs/CHANGELOG.md` at each milestone.
