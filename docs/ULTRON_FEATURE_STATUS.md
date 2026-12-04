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
