// Code harness against a real temporary git repo: worktree on its own branch, checks run by ULTRON, diff report.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { diffSummary, prepareWorktree, removeWorktree, runChecks, slug, verifyText } from '../codeharness.mjs';

if (spawnSync('git', ['--version']).status !== 0) { console.log('code harness tests: skipped (no git)'); process.exit(0); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ultron-harness-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const repo = path.join(TMP, 'bot');
fs.mkdirSync(repo);
const g = (...a) => execFileSync('git', a, { cwd: repo, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).toString();
g('init', '-q', '-b', 'main');
fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n');
g('add', '.'); g('commit', '-q', '-m', 'init');

assert.equal(slug('Fix the failing test!'), 'fix-the-failing-test');
await assert.rejects(prepareWorktree(TMP, 'x'), /not inside a git repository/);

const root = path.join(TMP, 'wt');
const t = await prepareWorktree(repo, 'Fix the failing test', { root, date: new Date('2026-12-04T10:00:00Z') });
assert.equal(t.branch, 'ultron/20261204-fix-the-failing-test');
assert.ok(fs.existsSync(path.join(t.dir, 'a.txt')));
assert.equal(g('rev-parse', '--abbrev-ref', 'HEAD').trim(), 'main', 'the user branch is untouched');
const t2 = await prepareWorktree(repo, 'Fix the failing test', { root, date: new Date('2026-12-04T10:00:00Z') });
assert.equal(t2.branch, 'ultron/20261204-fix-the-failing-test-2', 'never reuses a branch');

// Work happens in the worktree; the main checkout does not change.
fs.writeFileSync(path.join(t.dir, 'a.txt'), 'two\n');
execFileSync('git', ['commit', '-qam', 'change a'], { cwd: t.dir, env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'one\n');

const run = (cmd, cwd) => { const r = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
const ok = await runChecks(t.dir, ['node -e "process.exit(0)"'], run);
assert.equal(ok.passed, true);
const bad = await runChecks(t.dir, ['node -e "console.log(1); process.exit(3)"', 'node -e "0"'], run);
assert.equal(bad.passed, false); assert.equal(bad.results[0].code, 3);
assert.equal((await runChecks(t.dir, [], run)).passed, false, 'no checks is not a pass');
const thrown = await runChecks(t.dir, ['x'], () => { throw new Error('spawn failed'); });
assert.match(thrown.results[0].tail, /spawn failed/);

const d = await diffSummary(t.dir, t.base);
assert.equal(d.commits.length, 1); assert.match(d.committed, /a\.txt/);
const txt = verifyText(t, bad, d);
assert.match(txt, /FAILED/); assert.match(txt, /Nothing is merged/);

await removeWorktree(repo, t2.dir, t2.branch, { deleteBranch: true });
assert.ok(!fs.existsSync(t2.dir));
assert.ok(!g('branch').includes('fix-the-failing-test-2'));
console.log('code harness tests: passed');
