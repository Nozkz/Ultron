// Research claims: sourced rows, one-sentence quotes, duplicates, cross-checking, contradictions, freshness, report.
import assert from 'node:assert/strict';
import { evidenceReport, openVault } from '../vault.mjs';

const v = openVault(':memory:');
const t0 = Date.now();
assert.throws(() => v.addClaim({ topic: 'x', claim: 'A real claim here', url: 'not a url' }), /source URL/);
assert.throws(() => v.addClaim({ topic: '', claim: 'A real claim here', url: 'https://a.com' }), /topic/);
const a = v.addClaim({ topic: 'NQ Futures Margin', claim: 'CME raised NQ initial margin in November', url: 'https://www.cmegroup.com/notice/1', quote: 'Margins rise. Second sentence dropped.', at: t0 });
assert.equal(a.claim.topic, 'nq futures margin');
assert.equal(a.claim.publisher, 'cmegroup.com');
assert.equal(a.claim.quote, 'Margins rise.');
assert.equal(v.addClaim({ topic: 'nq futures margin', claim: 'CME raised NQ initial margin in November', url: 'https://www.cmegroup.com/notice/1' }).duplicate, true);
let ev = v.topicEvidence('NQ futures margin', { at: t0 });
assert.equal(ev.singleSource, true);
v.addClaim({ topic: 'nq futures margin', claim: 'Reuters reports the NQ margin increase', url: 'https://www.reuters.com/x', published: '2026-11-20', at: t0 });
v.addClaim({ topic: 'nq futures margin', claim: 'A blog says margins were cut instead', url: 'https://blog.example/y', stance: 'contradicts', reviewDays: 1, at: t0 });
ev = v.topicEvidence('nq futures margin', { at: t0 + 2 * 86_400_000 });
assert.equal(ev.sources, 2); assert.equal(ev.singleSource, false);
assert.equal(ev.contradictions.length, 1); assert.equal(ev.stale.length, 1);
const rep = evidenceReport(ev);
assert.match(rep, /2 independent sources/); assert.match(rep, /Contradicting evidence/); assert.match(rep, /\[1\] cmegroup\.com/); assert.match(rep, /past their review date/);
assert.match(evidenceReport(v.topicEvidence('nothing')), /No saved research/);
assert.equal(v.findClaims('margin increase')[0].publisher, 'reuters.com');
assert.equal(v.dueForReview({ at: t0 + 2 * 86_400_000 }).length, 1);
assert.equal(v.exportAll().claims.length, 3);
v.close();
console.log('research tests: passed');
