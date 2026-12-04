# ADR-001: How google-research/harness2 fits ULTRON

harness2 (Apache-2.0, Python 3.12+) optimises an agent's harness (prompts, tools, skills) by proposing edits,
probing them on the same task and composing what worked, then keeping lessons for later tasks. Its executors are
OpenCode and Codex; its benchmarks are JobBench, LAB and WorkBuddy-Bench.

Decision: do NOT replace the sidecar brain with it. Use it as the engine of ULTRON's nightly self-improvement job
(milestone M9): an optional Python worker that takes failed or thumbs-down tasks from the outcome log, runs
Propose–Probe–Compose against ULTRON's own skills/prompt files in a git worktree, and opens a branch with
before/after eval numbers. Nothing merges without Sir's approval; safety.mjs, secrets and the audit log stay
off-limits to it. Apache-2.0 is compatible with shipping alongside AGPL code (keep its NOTICE).
