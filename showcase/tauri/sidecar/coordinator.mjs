// Executive Intelligence (agent 001): turns an objective into the smallest team that can do it, with dependencies,
// then reviews what comes back: re-work when the check fails, an audit when agents disagree, verified knowledge
// promoted to long-term memory. Also: the self-development workflow (Part 8) and model routing for agents.
// Pure planning; the engine (network.mjs) runs the plan. Tested in test/coordinator.test.mjs.
import { LEGION, findLegion, rank } from './legion.mjs';

const RESEARCH = /\b(research|find out|look up|latest|current|sources?|compare|news|facts?|how much|price|who is|what is)\b/i;
const CODE = /\b(code|script|app|bug|fix|build|implement|feature|function|api|test|refactor|deploy)\b/i;
const MONEY = /\b(trade|trading|futures|nq|es|backtest|strategy|position|risk|prop firm|crypto)\b/i;
const WRITE = /\b(write|draft|email|report|doc|post|script for|summar|listing|slides?)\b/i;

/** What the objective is after: the result type and the specialist knowledge it needs (from its words; no model call). */
export function intentOf(text) {
  const t = String(text ?? '');
  const result = CODE.test(t) ? 'working code' : WRITE.test(t) ? 'finished writing' : RESEARCH.test(t) ? 'sourced answer' : 'completed task';
  return { result, needs: { research: RESEARCH.test(t), code: CODE.test(t), money: MONEY.test(t), writing: WRITE.test(t) }, divisions: [...new Set(rank(t).slice(0, 5).map((a) => a.division))] };
}

const pick = (id) => findLegion(id);
const usable = (a, ok) => a && a.id !== 'executive-intelligence' && (!ok || ok(a));

/** The plan: [{ agent, title, brief, deps: [earlier index], files }], at most 4 assignments, smallest effective team. */
export function plan(text, { can = null, max = 4 } = {}) {
  const t = String(text ?? '').trim();
  if (!t) throw new Error('the objective is empty');
  const intent = intentOf(t), ranked = rank(t).filter((a) => usable(a, can));
  const team = [];
  const add = (a, title, brief, deps = [], cap = max - 1) => { if (a && team.length < cap && !team.some((x) => x.agent === a.id)) { team.push({ agent: a.id, title, brief, deps }); return team.length - 1; } return -1; };
  const lead = ranked[0] ?? (usable(pick('web-scout'), can) ? pick('web-scout') : null);
  if (!lead) throw new Error('no enabled specialist can take this objective');
  const leadIsResearch = lead.base === 'scout';
  // research first when the lead builds or writes and the objective needs facts
  let r = -1;
  if (intent.needs.research && !leadIsResearch) {
    const scout = ranked.find((a) => a.base === 'scout') ?? pick('web-scout');
    if (usable(scout, can)) r = add(scout, `Research: ${t.slice(0, 60)}`, `Find the facts this objective needs, with sources. Objective: ${t}`);
  }
  const l = add(lead, t.slice(0, 80), `${t}${r >= 0 ? '\n\nUse the research findings attached as inputs.' : ''}`, r >= 0 ? [r] : []);
  // a second specialist when another division is clearly involved
  const second = ranked.find((a) => a.id !== lead.id && a.division !== lead.division && a.base !== 'reviewer');
  if (second && rank(t).indexOf(second) < 3) add(second, `${second.label}: ${t.slice(0, 50)}`, `Your part of this objective, as ${second.label}: ${t}`, r >= 0 ? [r] : []);
  // always a check, by the most fitting reviewer
  const checker = intent.needs.money ? pick('risk-manager') : intent.needs.code ? pick('code-reviewer') : intent.needs.writing ? pick('editor') : pick('fact-checker');
  const before = team.map((_, i) => i);
  if (usable(checker, can)) add(checker, `Check: ${t.slice(0, 60)}`, `Check the work attached as inputs against the objective. Report real problems first. Set status failed if it does not meet the objective. Objective: ${t}`, before, max);
  return { intent, assignments: team };
}

/** Part 8: ULTRON improving ULTRON. Every stage is a separate specialist; the last one waits for the user's yes. */
export function devPlan(feature) {
  const f = String(feature ?? '').trim();
  if (!f) throw new Error('say which capability to work on');
  const S = (agent, title, brief, deps, extra = {}) => ({ agent, title, brief, deps, ...extra });
  return { intent: { result: 'reviewed change, awaiting approval', needs: { code: true } }, assignments: [
    S('capability-discovery', 'Confirm the gap', `Confirm what is missing or broken in ULTRON for: ${f}. Evidence from the code and the self-check.`, []),
    S('web-scout', 'Research solutions', `Research proven ways to do: ${f}. Sources required.`, [0]),
    S('software-architect', 'Propose the design', `Propose a minimal design for: ${f}. Files to touch, risks, tests to add. No code yet.`, [0, 1]),
    S('code-builder', 'Implement in a worktree', `Implement the design in an isolated branch or folder, never on the main code. Feature: ${f}.`, [2], { files: ['ultron:worktree'] }),
    S('test-writer', 'Test it', `Add and run tests for: ${f}. Report exact pass/fail counts.`, [3]),
    S('security-auditor', 'Security review', `Review the change for security problems (secrets, permissions, injection). Feature: ${f}.`, [3]),
    S('self-improvement', 'Evaluate the outcome', `Did the change achieve: ${f}? What should improve next time?`, [4, 5]),
    S('final-auditor', 'Final audit', `Review all evidence. Status done only if tests pass and the security review is clean. Nothing is merged until the user approves.`, [4, 5, 6], { gate: true }),
  ] };
}

/** The coordinator's review of a finished objective: return true when it added work (the objective stays open). */
export function reviewer(net, { promote = () => {} } = {}) {
  return (o, tasks) => {
    const done = tasks.filter((t) => t.status === 'done');
    const check = [...tasks].reverse().find((t) => ['reviewer'].includes(net.agentOf(t.agent)?.base) && t.result);
    // 1. the check failed once: send the lead back with the reviewer's findings, then check again
    const failedCheck = tasks.find((t) => t.status === 'failed' && net.agentOf(t.agent)?.base === 'reviewer' && t.result);
    if (failedCheck && o.followups === 0) {
      const lead = tasks.find((t) => net.agentOf(t.agent)?.base !== 'reviewer' && t.status === 'done');
      if (lead) {
        try {
          const fix = net.addTask(o.id, { agent: lead.agent, title: `Rework: ${lead.title}`.slice(0, 120), brief: `The check found problems. Fix them.\nProblems: ${failedCheck.result.summary}\n${failedCheck.result.findings.map((f) => `- ${f.claim}`).join('\n')}\n\nOriginal: ${lead.brief}` });
          net.addTask(o.id, { agent: failedCheck.agent, title: `Re-check: ${lead.title}`.slice(0, 120), brief: failedCheck.brief, deps: [fix] });
          return true;
        } catch { /* limits reached: end as it is */ }
      }
    }
    // 2. disagreement: confidences far apart, or a part blocked: the auditor weighs the evidence once
    const confs = done.map((t) => t.result?.confidence).filter((c) => c != null);
    const split = confs.length >= 2 && Math.max(...confs) - Math.min(...confs) >= 0.5;
    if (split && !tasks.some((t) => net.agentOf(t.agent)?.id === 'final-auditor')) {
      try { net.addTask(o.id, { agent: 'final-auditor', title: 'Resolve the disagreement', brief: `Agents disagree on: ${o.text}. Weigh the evidence in the inputs and say which holds.`, deps: done.map((t) => t.id) }); return true; } catch { /* ignore */ }
    }
    // 3. verified: the last check passed with good confidence → discoveries become established knowledge
    if (check && check.status === 'done' && (check.result.confidence ?? 0) >= 0.7) { const n = net.verifyMemory(o.id, check.agent); if (n) promote(o.id); }
    return false;
  };
}

// ---- model routing: agents share the configured models; nothing here creates a paid session per agent ----
// candidates: [{ spec, provider, caps: ['fast'|'reasoning'|'code'|'local'], ok: bool, ctx, costPer1k }]
export function pickModel(agent, candidates, { budgetLeft = Infinity, need = 0 } = {}) {
  const tried = [];
  for (const cap of agent.models ?? ['reasoning']) {
    for (const c of candidates) {
      if (!c.caps?.includes(cap)) continue;
      if (!c.ok) { tried.push(`${c.spec}: unavailable`); continue; }
      if (need && c.ctx && c.ctx < need) { tried.push(`${c.spec}: context too small`); continue; }
      if (c.costPer1k && (need / 1000) * c.costPer1k > budgetLeft) { tried.push(`${c.spec}: over budget`); continue; }
      return { model: c, cap, fallbacks: tried };
    }
  }
  return { model: null, cap: null, fallbacks: tried };
}

/** Which capability tags a configured model has (from its name; a local model is always 'local'). */
export function capsOf(spec, provider) {
  const s = String(spec ?? '').toLowerCase(), caps = [];
  if (provider === 'local' || /ollama|lmstudio|llama|qwen|mistral|gemma/.test(s)) caps.push('local', 'fast');
  if (/opus|fable|mythos|o3|gpt-5|pro|reason/.test(s)) caps.push('reasoning', 'code');
  if (/sonnet|codex|code/.test(s)) caps.push('code', 'reasoning', 'fast');
  if (/haiku|mini|flash|lite/.test(s)) caps.push('fast');
  if (!caps.length) caps.push('fast', 'reasoning');
  return [...new Set(caps)];
}

export const EXECUTIVE = LEGION[0];
