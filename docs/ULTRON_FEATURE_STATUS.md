# Feature status

| Feature | Status | Proof |
|---|---|---|
| Memory Vault: remember / supersede / forget / search / backup | working (module + tools) | `node test/vault.test.mjs` |
| Vault in every turn's context | missing | — |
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
| Daily world-learning loop, self-repair agents | planned next (M9) | — |
