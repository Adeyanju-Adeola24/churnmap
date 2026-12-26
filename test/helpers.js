import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir, devNull } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BIN = fileURLToPath(new URL('../bin/churnmap.js', import.meta.url));

const REPO_ENV_KEYS = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR', 'GIT_NAMESPACE',
  'GIT_CEILING_DIRECTORIES', 'GIT_DISCOVERY_ACROSS_FILESYSTEM'
];

export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of REPO_ENV_KEYS) delete env[key];
  env.GIT_CONFIG_NOSYSTEM = '1';
  env.GIT_CONFIG_GLOBAL = devNull;
  env.GIT_TERMINAL_PROMPT = '0';
  return { ...env, ...extra };
}

export function runGit(cwd, args, opts = {}) {
  const res = spawnSync('git', cwd ? ['-C', cwd, ...args] : args, {
    encoding: 'utf8',
    env: cleanEnv(opts.env || {}),
    maxBuffer: 32 * 1024 * 1024
  });
  if (res.status !== 0 && !opts.allowFail) {
    throw new Error(`git ${args.join(' ')} failed (${res.status}): ${res.stderr}`);
  }
  return res;
}

export function makeTempDir(t, prefix = 'churnmap-test-') {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function initRepo(dir) {
  runGit(null, ['init', '-q', '-b', 'main', dir]);
  return dir;
}

export function commit(dir, message, options = {}) {
  const {
    author = 'Ada Lovelace',
    email = 'ada@example.com',
    date = '2026-01-01T10:00:00Z',
    files = {},
    remove = []
  } = options;

  const written = [];
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    written.push(rel);
  }
  if (written.length) runGit(dir, ['add', '--', ...written]);
  if (remove.length) runGit(dir, ['rm', '-q', '--', ...remove]);

  const env = {
    GIT_AUTHOR_NAME: author,
    GIT_AUTHOR_EMAIL: email,
    GIT_COMMITTER_NAME: author,
    GIT_COMMITTER_EMAIL: email,
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_DATE: date
  };
  runGit(dir, [
    '-c', 'commit.gpgsign=false',
    '-c', 'user.name=' + author,
    '-c', 'user.email=' + email,
    'commit', '-q', '--allow-empty', '-m', message
  ], { env });
}

export function churnmap(args, options = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    encoding: 'utf8',
    cwd: options.cwd,
    env: cleanEnv(options.env || {}),
    maxBuffer: 64 * 1024 * 1024
  });
}

/**
 * Fixture repository shared by CLI and formatting tests.
 *
 * c1 Ada   2026-01-01  +3 src/app.js, +1 README.md, +1 docs/guide.md
 * c2 Grace 2026-01-10  src/app.js (+2 −1), docs/guide.md +1
 * c3 Ada   2026-02-01  assets/logo.bin (binary), README.md removed (−1)
 * c4 Grace 2026-02-05  src/app.js (−1), src/util.js +1
 * c5 Ada   2026-02-06  empty commit
 * c6 Grace 2026-02-10  feature.txt +1 (on branch feature)
 * merge    2026-02-11  feature merged into main (no numstat)
 */
export function buildSampleRepo(t, dirName = 'sample-repo') {
  const root = makeTempDir(t);
  const dir = path.join(root, dirName);
  mkdirSync(dir);
  initRepo(dir);

  commit(dir, 'initial app', {
    files: {
      'src/app.js': 'line1\nline2\nline3\n',
      'README.md': 'hello\n',
      'docs/guide.md': 'guide\n'
    }
  });

  commit(dir, 'change app and guide', {
    author: 'Grace Hopper',
    email: 'grace@example.com',
    date: '2026-01-10T10:00:00Z',
    files: {
      'src/app.js': 'line1\nline2 changed\nline3\nline4\n',
      'docs/guide.md': 'guide\nmore\n'
    }
  });

  commit(dir, 'add logo, drop readme', {
    date: '2026-02-01T10:00:00Z',
    files: { 'assets/logo.bin': Buffer.from([0, 1, 2, 255, 0, 10]) },
    remove: ['README.md']
  });

  commit(dir, 'tidy app, add util', {
    author: 'Grace Hopper',
    email: 'grace@example.com',
    date: '2026-02-05T10:00:00Z',
    files: {
      'src/app.js': 'line1\nline2 changed\nline3\n',
      'src/util.js': 'export const x = 1;\n'
    }
  });

  commit(dir, 'empty maintenance commit', {
    date: '2026-02-06T10:00:00Z'
  });

  runGit(dir, ['checkout', '-q', '-b', 'feature']);
  commit(dir, 'add feature', {
    author: 'Grace Hopper',
    email: 'grace@example.com',
    date: '2026-02-10T10:00:00Z',
    files: { 'feature.txt': 'feature\n' }
  });
  runGit(dir, ['checkout', '-q', 'main']);
  runGit(dir, ['-c', 'commit.gpgsign=false', 'merge', '-q', '--no-ff', '-m', 'Merge feature', 'feature'], {
    env: {
      GIT_AUTHOR_NAME: 'Grace Hopper',
      GIT_AUTHOR_EMAIL: 'grace@example.com',
      GIT_COMMITTER_NAME: 'Grace Hopper',
      GIT_COMMITTER_EMAIL: 'grace@example.com',
      GIT_AUTHOR_DATE: '2026-02-11T10:00:00Z',
      GIT_COMMITTER_DATE: '2026-02-11T10:00:00Z'
    }
  });

  return dir;
}
