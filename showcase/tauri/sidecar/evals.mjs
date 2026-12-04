// Agent evaluation (Part 10). Two kinds of evidence, never invented scores:
// 1. selection: can each agent be reached by the words of its own job? (registry + router, no model call)
// 2. performance: from real task rows (network.metrics): success, failures, time, retries, tool errors, feedback,
//    verification. An agent with no finished work has no rating, not a made-up one.
import { LEGION, rank } from './legion.mjs';

const sample = (trigger) => trigger.replace(/\\[bs]|\(\?:|[()?*+\\]|\[[^\]]*\]/g, '').split(/\|/)[0].replace(/\.\*?/g, ' ').replace(/\s+/g, ' ').trim();

export function selectionEval(registry = LEGION, top = 3) {
  const rows = registry.map((a) => {
    const probe = `please ${sample(a.triggers[0])}`, hits = rank(probe, registry), pos = hits.findIndex((h) => h.no === a.no);
    return { no: a.no, id: a.id, probe, position: pos < 0 ? null : pos + 1, pass: pos >= 0 && pos < top };
  });
  return { total: rows.length, passed: rows.filter((r) => r.pass).length, failures: rows.filter((r) => !r.pass), rows };
}

/** Per-agent report from the engine's real metrics; agents without finished work are listed as unrated. */
export function performanceEval(metrics, registry = LEGION) {
  return registry.map((a) => {
    const m = metrics[a.no];
    if (!m || !(m.success + m.failed)) return { no: a.no, id: a.id, rated: false };
    return { no: a.no, id: a.id, rated: true, assignments: m.assignments, successRate: m.successRate, avgMs: m.avgMs, retries: m.retries, toolErrors: m.toolErrors, feedback: m.feedback, verified: m.verified };
  });
}
