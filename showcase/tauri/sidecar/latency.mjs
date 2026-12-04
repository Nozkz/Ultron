// Voice latency tracer (roadmap M3). One trace per spoken turn, with the moments it passed:
// spoke (the mic stopped: speech ended) → heard (transcript back) → thought (first reply text) → voiced (first audio).
// Keeps the last 50 traces and reports the median and 95th percentile per stage against a budget, plus barge-ins
// (the user talking over a reply). Measured times only; a stage that never happened is missing, never guessed.
export const STAGES = ['heard', 'thought', 'voiced'];
export const BUDGET_MS = { heard: 800, thought: 1500, voiced: 2500 }; // from "spoke"; the voiced target is the one that matters

const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };

export function createLatency({ now = () => Date.now(), keep = 50, log = () => {} } = {}) {
  const done = []; let cur = null, bargeIns = 0;
  const finish = (why) => { if (!cur) return; cur.end = why; done.push(cur); if (done.length > keep) done.shift(); log('voice_latency', cur); cur = null; };
  return {
    /** The mic stopped: a new turn starts (an unfinished one is closed as abandoned). */
    spoke() { finish('abandoned'); cur = { at: now(), marks: {} }; },
    /** A stage reached; only the first time per turn counts, and only in order after "spoke". */
    mark(stage) { if (!cur || !STAGES.includes(stage) || cur.marks[stage] != null) return; cur.marks[stage] = now() - cur.at; if (stage === 'voiced') finish('voiced'); },
    /** The reply ended without voice (text only, or stopped). */
    end(why = 'text') { finish(why); },
    bargeIn() { bargeIns++; if (cur) finish('barge-in'); },
    stats() {
      const by = Object.fromEntries(STAGES.map((s) => { const xs = done.map((t) => t.marks[s]).filter((x) => x != null); return [s, { n: xs.length, p50: pct(xs, 50), p95: pct(xs, 95), budget: BUDGET_MS[s], over: xs.filter((x) => x > BUDGET_MS[s]).length }]; }));
      return { turns: done.length, bargeIns, stages: by, last: done.at(-1) ?? null };
    },
  };
}

export function latencyText(s) {
  if (!s.turns) return 'No spoken turns measured yet.';
  const line = (k, label) => { const x = s.stages[k]; return x.n ? `${label}: median ${x.p50} ms, p95 ${x.p95} ms (budget ${x.budget} ms, over ${x.over}/${x.n})` : `${label}: not measured`; };
  return [`Voice latency over the last ${s.turns} spoken turns (from when you stop talking):`, line('heard', 'Transcript'), line('thought', 'First reply text'), line('voiced', 'First spoken audio'), `Barge-ins (you talked over a reply and it stopped): ${s.bargeIns}`].join('\n');
}
