// Project continuity: projects survive a reopen, notes by type, briefs, detection in window titles and requests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openVault, projectBriefText } from '../vault.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ultron-projects-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const F = path.join(TMP, 'v.db');
let v = openVault(F);
assert.throws(() => v.projectNote('nope', { text: 'x y z' }), /No project/);
v.upsertProject({ name: 'Trading Bot', path: 'C:\\Users\\me\\code\\nq-bot', goal: 'Profitable paper trading on NQ' });
v.projectNote('trading bot', { text: 'Use 5-minute bars for entries', type: 'decision' });
v.projectNote('trading bot', { text: 'Backtest the London session', type: 'task' });
v.projectNote('trading bot', { text: 'Slippage model ignores fees', type: 'issue' });
assert.throws(() => v.projectNote('trading bot', { text: 'x y z', type: 'wish' }), /type must be/);
assert.throws(() => v.upsertProject({ name: 'trading bot', status: 'busy' }), /status/);
v.close();

v = openVault(F); // after a restart
const b = v.projectBrief('TRADING BOT');
assert.equal(b.project.goal, 'Profitable paper trading on NQ');
assert.equal(b.notes.decision[0].content, 'Use 5-minute bars for entries');
const txt = projectBriefText(b);
assert.match(txt, /Decisions:\n- Use 5-minute bars/); assert.match(txt, /Open tasks:/); assert.match(txt, /Issues:/);
assert.deepEqual(v.projectsIn('strategy.py — nq-bot — Visual Studio Code').map((p) => p.name), ['trading bot']);
assert.deepEqual(v.projectsIn('continue the trading bot').map((p) => p.name), ['trading bot']);
assert.deepEqual(v.projectsIn('open notepad'), []);
v.upsertProject({ name: 'trading bot', status: 'paused' });
assert.equal(v.getProject('trading bot').path, 'C:\\Users\\me\\code\\nq-bot', 'update keeps what was not given');
assert.equal(v.listProjects({ status: 'paused' }).length, 1);
assert.equal(projectBriefText(null), 'No such project.');
v.close();
console.log('projects tests: passed');
