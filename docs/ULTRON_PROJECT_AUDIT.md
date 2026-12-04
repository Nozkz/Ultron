# ULTRON project audit (2026-12-04)

Facts from the repository (fork of KenKaiii/Roamies, AGPL-3.0, 299 commits), not guesses.

## Stack
- Desktop shell: Tauri 2 (Rust) in `showcase/tauri/src-tauri` (`main.rs` 2.3k lines): tray, global hotkeys, single instance, signed updater.
- Brain: Node 24 sidecar `showcase/tauri/sidecar` (~13k lines, `sidekick.mjs` is the turn loop), bundled with esbuild.
- Agent libraries: `@kenkaiiii/gg-agent/gg-ai/gg-core/ggcoder`, `@anthropic-ai/claude-agent-sdk` (Claude Code harness in `claudecode.mjs`).
- UI: plain JS/CSS pages (`showcase/roamies`, `showcase/panel`, `showcase/onboarding`).
- Windows helpers: `voice-win` (Rust, Parakeet speech-to-text), `hands-win` (Win32, UI Automation, Windows OCR).
- CI: `ci.yml`, `build-ultron-windows.yml` (unsigned NSIS installer), `release.yml`.

## Already working (inherited or added on the fork)
| Area | Where |
|---|---|
| Multiple providers, Claude/ChatGPT sign-in or API keys, routing | `providers.mjs`, `route.mjs`, `lean.mjs`, `effort.mjs` |
| Claude Code delegation | `claudecode.mjs` |
| Background agents and sub-agents | `agents.mjs`, `agentrun.mjs`, `subagents.mjs` |
| MCP client | `mcp.mjs` |
| Skills (learned how-tos) | `skills.mjs`, `brain.mjs` skill pass |
| Fact memory + conversation folding | `store.mjs`, `brain.mjs` |
| Safety gate on every file/command/URL/app action | `safety.mjs` (+ HANDS_OFF lists) |
| Secrets in the OS store | `secrets.mjs` |
| Local voice in and out, wake name | `voice-win`, `speech.mjs`, `speaker.mjs`, `wakename.mjs` |
| Screen reading and clicking (UIA, OCR) | `hands-win`, `tools.mjs` |
| Reminders, commitments, scheduled jobs | `store.mjs`, `jobs.mjs`, `snooze.mjs` |
| Usage/cost tracking, diagnostics, telemetry | `usage.mjs`, `diagnostics.mjs`, `telemetry.mjs` |
| Ultron core visuals (SVG + 3D), glass theme | `panel/ultroncore.js`, `core3d.js`, `ultron-glass.css` |

## Added in this session
- `sidecar/vault.mjs`: Memory Vault on built-in `node:sqlite` + FTS5. Bi-temporal supersede, provenance, inferred vs stated, secrets refused, relations, export/import, backup. Tools `vault_remember`, `vault_search`, `vault_forget`. Test: `test/vault.test.mjs`.
- `panel/environment.js`: animated environment behind the glass, driven by real core state, 30/60 fps, pauses when hidden, still under reduced motion. Pane transitions in `ultron-glass.css`.

## Gaps vs the master directive (biggest first)
1. Vault not yet fed into the per-turn memory section automatically; the old `memory.json` facts still drive it. No vector search yet (sqlite-vec or local embeddings).
2. No always-on "Hey ULTRON" custom wake-word model (current: wake name over local STT).
3. No phone gateway (Telegram/iMessage/Twilio) inside the app.
4. No research engine with a claim table and citations store.
5. No nightly self-improvement loop / eval suite (harness2 is the candidate, see ADR-001).
6. No Memory Vault page in the panel yet.
7. Windows installer is unsigned.

## Risks
- AGPL-3.0: a fork you distribute must publish its source.
- Bundled agent libraries are third-party (`@kenkaiiii/*`); pin and audit on upgrade.
- `node:sqlite` prints an ExperimentalWarning on Node 22; stable on Node 24 (the version the app bundles).
