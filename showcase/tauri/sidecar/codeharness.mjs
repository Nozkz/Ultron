// Code harness: every coding task works on its own git branch in its own worktree, never on the branch the user
// is on. ULTRON (not the agent doing the work) runs the acceptance checks and reports the diff; merging is the
// user's decision. Pure functions over a `git` runner, so the flow is tested against a real temporary repo.
import { execFile } from 'node:child_process';
import path from 'node:path';

export const gitRunner = (cwd) => (args, opts = {}) => new Promise((res) => {
  execFile('git', args, { cwd, timeout: opts.timeout ?? 60_000, maxBuffer: 8 << 20, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
    (err, stdout, stderr) => res({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: String(stdout), err: String(stderr) }));
});

export const slug = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'task';

/** Makes ultron/<date>-<slug> from the repo's current HEAD in <root>/<repo-name>-<slug>. → { repo, branch, dir, base } */
export async function prepareWorktree(repo, title, { root, git = gitRunner, date = new Date() } = {}) {
  const top = await git(repo)(['rev-parse', '--show-toplevel']);
  if (top.code) throw new Error(`${repo} is not inside a git repository.`);
  const repoDir = path.resolve(top.out.trim());
  const base = (await git(repoDir)(['rev-parse', 'HEAD'])).out.trim();
  if (!base) throw new Error('The repository has no commits yet; commit once before starting a code task.');
  const d = date.toISOString().slice(0, 10).replace(/-/g, '');
  let branch = `ultron/${d}-${slug(title)}`, n = 1;
  while (!(await git(repoDir)(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])).code) branch = `ultron/${d}-${slug(title)}-${++n}`;
  const dir = path.join(root ?? path.join(path.dirname(repoDir), '.ultron-worktrees'), `${path.basename(repoDir)}-${branch.split('/')[1]}`);
  const add = await git(repoDir)(['worktree', 'add', '-b', branch, dir, base]);
  if (add.code) throw new Error(`git worktree add failed: ${(add.err || add.out).trim().slice(0, 300)}`);
  return { repo: repoDir, branch, dir, base };
}

/** Runs each acceptance command in the worktree. run(cmd, cwd) → { code, out }. Never throws: a failure is a result. */
export async function runChecks(dir, commands, run) {
  const results = [];
  for (const cmd of commands) {
    const t0 = Date.now();
    let r;
    try { r = await run(cmd, dir); } catch (e) { r = { code: 1, out: e?.message ?? String(e) }; }
    results.push({ command: cmd, passed: r.code === 0, code: r.code, ms: Date.now() - t0, tail: String(r.out ?? '').trim().split('\n').slice(-15).join('\n').slice(-2000) });
  }
  return { passed: results.length > 0 && results.every((x) => x.passed), results };
}

/** What changed on the branch since base, committed or not. */
export async function diffSummary(dir, base, { git = gitRunner } = {}) {
  const g = git(dir);
  const committed = (await g(['diff', '--stat', `${base}...HEAD`])).out.trim();
  const working = (await g(['status', '--porcelain'])).out.trim();
  const commits = (await g(['log', '--oneline', `${base}..HEAD`])).out.trim();
  return { commits: commits ? commits.split('\n') : [], committed, uncommitted: working ? working.split('\n') : [] };
}

export async function removeWorktree(repo, dir, branch, { git = gitRunner, deleteBranch = false } = {}) {
  const r = await git(repo)(['worktree', 'remove', '--force', dir]);
  if (r.code) throw new Error(`git worktree remove failed: ${(r.err || r.out).trim().slice(0, 300)}`);
  if (deleteBranch) await git(repo)(['branch', '-D', branch]);
  return true;
}

export function verifyText(task, checks, diff) {
  const lines = [`Branch ${task.branch} (worktree ${task.dir}).`];
  lines.push(checks.results.length ? `Acceptance checks: ${checks.passed ? 'ALL PASSED' : 'FAILED'}` : 'No acceptance checks were given: nothing is verified.');
  for (const c of checks.results) lines.push(`- ${c.passed ? 'PASS' : `FAIL (exit ${c.code})`} \`${c.command}\` in ${(c.ms / 1000).toFixed(1)} s${c.passed ? '' : `\n${c.tail}`}`);
  lines.push(diff.commits.length ? `Commits:\n${diff.commits.map((c) => `- ${c}`).join('\n')}` : 'No commits on the branch yet.');
  if (diff.committed) lines.push(`Changed:\n${diff.committed}`);
  if (diff.uncommitted.length) lines.push(`Uncommitted in the worktree: ${diff.uncommitted.length} file(s).`);
  lines.push('Nothing is merged: the user reviews the branch and merges it themselves.');
  return lines.join('\n');
}
