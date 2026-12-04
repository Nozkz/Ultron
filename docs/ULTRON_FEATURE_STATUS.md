# Feature status

| Feature | Status | Proof |
|---|---|---|
| Memory Vault: remember / supersede / forget / search / backup | working (module + tools) | `node test/vault.test.mjs` |
| Vault in every turn's context | working (top relevant vault memories in the live state; legacy facts imported) | `vault.test.mjs`, full suite |
| Animated environment behind glass, state-driven | working | panel renders, no page errors (Playwright check) |
| Fact memory (legacy memory.json) | working | `test/store.test.mjs` |
| Claude Code harness | working (inherited) | `test/claudecode.test.mjs` |
| MCP client | working (inherited) | `test/mcp.test.mjs` |
| Safety gate | working (inherited) | `test/safety.test.mjs` |
| harness2 self-improvement | planned (ADR-001) | — |
| Phone gateway | missing | — |
| Research engine | missing | — |
| ULTRON window: Face Mode + Command Center (`showcase/ultron/`) | working (real state, preview data only in a plain browser) | Playwright render, no page errors |
| Faceted 3D face, rings, voice band, 13 states | working (2D canvas, real perspective) | same |
| Roamies name removed from visible UI text, tray, menus, titles | working; data folder and registry key kept as "Roamies" so existing data survives (ADR-002) | `about`, `errors` tests |
| Meshy 3D head (generated, 2.0M faces) | generated in Meshy; download needs a paid Meshy plan | — |
| three.js r181 vendored for the WebGL core | added, not wired yet | — |
| Outcome records + feedback | working | `vault.test.mjs` (outcomes) |
| Capability registry / self_status | working (9 live checks) | `selfcheck.test.mjs` |
| Self-review of failures (self_review) | working (grouped errors + advice) | `selfcheck.test.mjs` |
| Nightly self-review + World briefing routines | working as scheduled background agents (need a signed-in model; cost model tokens) | seeded on first start |
| Self-repair that changes code | not built: proposals only, by design (directive B16) | — |
| Memory Vault page (search, kinds, history, pin, forget, add, export JSON+Markdown, backup) | working | `vaultpage.test.mjs`, Playwright render |
| Code harness: task on its own branch + worktree, ULTRON runs acceptance checks, diff report, never merges | working (tools code_task_start/verify/list/discard) | `codeharness.test.mjs` (real git repo) |
| Research engine: sourced claims (topic, claim, URL, publisher, dates, one-sentence quote), duplicates refused, independent-source count, contradictions, review dates, cited reports | working (tools research_save/report/search; World briefing uses it) | `research.test.mjs` |
| Knowledge Center page in the window | missing (research is reachable by voice/chat and in exports) | — |
| Audit log: append-only (DB triggers), SHA-256 hash chain, every tool call / approval / model call (metadata only), tamper check in self_status | working (tool audit_log) | `audit.test.mjs` |
| Project continuity: projects table, typed notes (decision/task/issue/progress), briefs, auto-detect from request text or the window in front, brief injected into the turn, Command Center list | working (tools project_set/note/brief/list) | `projects.test.mjs` |
| Persona file (persona.json: name, address, tone, brevity, signature lines, status keyword) + persona_set tool; honesty rules always appended | working | `persona.test.mjs`, `looks.test.mjs` |
| Phone gateway (Telegram bot): token in the system key store, one-time pairing code, unknown senders ignored, "ULTRON" = status report, requests run through the same brain, no approvals from the phone | working in code; needs a bot token from @BotFather to test live | `telegram.test.mjs` (fake API) |
| SMS / phone calls | not built (needs a paid provider such as Twilio) | — |
| 3D head (WebGL, three.js r181 vendored): sculpted android head (scripts/make_head.py → ultron/assets/ultron-head.glb), shader-drawn eyes/plate/joints/seam/core, scan line, state-driven emissive and motion; 2D rings/orbit/voice band around it; 2D face fallback without WebGL | working (rendered in headless Chromium); plate reflections need tuning on a real GPU | Playwright render, no errors |
| Daily token budget for cloud models: off by default, warning at 80% once a day, hard stop at 100% until midnight (local models never stopped), blocked requests audited; tool `budget` | working | `budget.test.mjs` |
| Dollar-cost meter | not built (sign-in plans have no per-call price; would need a price table per model) | — |
| Modules (sidecar/modules/): trading research — journal, paper trades with point-value P&L, stats (win rate, profit factor, drawdown), disclaimer on every answer, no order tools; reselling — inventory, listing drafts, profit; content studio — video ideas and script packs with a board of what each still needs | working (tools) | `modules.test.mjs` |
| Module pages in the window | missing (modules reachable by chat/voice) | — |
| Prompt-injection guard: web/file reads scanned for instruction-like text (warning prepended, audited as security); after an untrusted read, write_file/run_command/open/code tasks need a yes for the rest of the turn | working | `injection.test.mjs` |
| Knowledge page (topics, findings with publisher/dates/stance, single-source and re-check badges, sources open in the browser through the URL safety check) | working | `vaultpage.test.mjs` (knowledge), Playwright |
| Command palette Ctrl+K (pages, actions, self-check, memory search) | working | Playwright |
| Holographic core (crimson, interactive) | Working (UI) | three.js particle sphere + HUD rings replace the face; drag to spin, hover glow, click ripple → Ask, double-click → Command Center, wheel zoom. Old face.js/head3d.js no longer loaded. |
| Intake-driven core animation | Working (UI) | Rays, glyph rings, infalling motes and core surge fire only on measured changes in the app's state (tokens used, memories saved, research topics added, actions logged, new status). They decay to rest when nothing comes in, and an "INTAKE · reason" label says why the core moved. The glyphs are original procedural shapes. |
| The Legion (100 specialists) | Working (needs subagent models picked) | legion.mjs: 100 narrow specialists in 10 divisions (Research, Engineering, Writing, Trading-paper, Reselling, Content, Memory, Operations, Security, Self). The chat finds one with legion_find, then hands it the job with send_agent's subagent argument. Each runs on its base subagent's model with its own narrow role. At most 3 run at once to protect the budget. Trading specialists are paper-only; Self specialists change code only in a worktree, with approval. Tested in legion.test.mjs. |
