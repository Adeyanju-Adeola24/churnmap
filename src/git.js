/** Read a repository's history with git and produce the churn report (read-only). */
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';
import { parseNumstatLog } from './parse.js';
import { analyzeCommits } from './analyze.js';
import { VERSION } from './version.js';

const MAX_BUFFER = 512 * 1024 * 1024;
// 0x1e starts each commit header, 0x1f separates its fields
const LOG_FORMAT = '%x1e%H%x1f%aN%x1f%aE';

function runGit(args) {
  const res = spawnSync('git', args, {
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    windowsHide: true
  });
  if (res.error) {
    if (res.error.code === 'ENOENT') throw new Error('git is not installed or not on PATH');
    throw new Error('could not run git: ' + res.error.message);
  }
  return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
}

function firstGitLine(stderr) {
  const trimmed = String(stderr || '').trim();
  if (!trimmed) return '';
  return trimmed.split('\n')[0].replace(/^fatal:\s*/, '');
}

export function analyzeRepository(repoPath, options = {}) {
  const top = options.top === undefined ? 10 : options.top;
  const since = options.since || null;
  const abs = path.resolve(repoPath || '.');

  let info;
  try {
    info = statSync(abs);
  } catch (err) {
    throw new Error(`repository path not found: ${abs}`);
  }
  if (!info.isDirectory()) throw new Error(`not a directory: ${abs}`);

  const probe = runGit(['-C', abs, 'rev-parse', '--git-dir']);
  if (probe.status !== 0) {
    const detail = firstGitLine(probe.stderr);
    const extra = detail && !/not a git repository/i.test(detail) ? ` (${detail})` : '';
    throw new Error(`not a git repository: ${abs}${extra}`);
  }

  const head = runGit(['-C', abs, 'rev-parse', '--verify', '--quiet', 'HEAD']);
  if (head.status !== 0) throw new Error(`no commits yet in ${abs}`);

  const args = [
    '-C', abs,
    '-c', 'core.quotepath=false',
    'log',
    '--no-renames',
    '--no-color',
    '--no-show-signature',
    '--numstat',
    '-z',
    '--format=' + LOG_FORMAT
  ];
  if (since) args.push('--since=' + since);

  const log = runGit(args);
  if (log.status !== 0) {
    const detail = firstGitLine(log.stderr);
    throw new Error('git log failed' + (detail ? `: ${detail}` : ` (exit ${log.status})`));
  }

  const commits = parseNumstatLog(log.stdout);
  const analysis = analyzeCommits(commits, { top });

  return {
    tool: 'churnmap',
    version: VERSION,
    repo: abs,
    since,
    top,
    commits: analysis.commits,
    files: analysis.files,
    totals: analysis.totals,
    hotspots: analysis.hotspots,
    authors: analysis.authors,
    truncated: analysis.truncated
  };
}
