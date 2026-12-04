# ADR-003: The 100-agent network

**Decision.** The 100 agents are logical specialists, not 100 processes or 100 model sessions. Each one runs as an ordinary background agent (agents.mjs) on one of the five configured subagent models, with its own role and tool list. The engine (network.mjs) keeps all task state in the vault's SQLite file, so work survives a restart. Executive Intelligence (coordinator.mjs) plans with deterministic rules; a model-based planner can replace `plan()` later without changing the engine.

**Why.** It keeps costs bounded (at most 3 agents at once, a token cap per objective, the daily budget) and makes every agent's work auditable and testable.

**Limits.** Agents need subagent models picked under Model → Subagents. Nothing runs while the PC is off. Self-development never merges without the user's approval.
