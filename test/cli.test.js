import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from '../src/cli.js';
import { VERSION } from '../src/version.js';
import { BIN, buildSampleRepo, churnmap, initRepo, makeTempDir } from './helpers.js';

/* ------------------------------------------------------------------ */
/* argument parsing                                                    */
/* ------------------------------------------------------------------ */

test('parseArgs defaults: current directory, table, top 10, no since', () => {
  assert.deepEqual(parseArgs([]), {
    help: false,
    version: false,
    repo: '.',
    since: null,
    top: 10,
    format: 'table',
    color: undefined
  });
});

test('parseArgs parses flags in separate-value form', () => {
  assert.deepEqual(parseArgs(['my repo', '--since', '2.weeks', '--top', '5', '--format', 'json', '--no-color']), {
    help: false,
    version: false,
    repo: 'my repo',
    since: '2.weeks',
    top: 5,
    format: 'json',
    color: false
  });
});

test('parseArgs parses --flag=value form', () => {
  assert.deepEqual(parseArgs(['--since=2026-01-01', '--top=0', '--format=json', '--color', 'repo']), {
    help: false,
    version: false,
    repo: 'repo',
    since: '2026-01-01',
    top: 0,
    format: 'json',
    color: true
  });
});

test('parseArgs handles help, version and --', () => {
  assert.equal(parseArgs(['--help']).help, true);
  assert.equal(parseArgs(['-h']).help, true);
  assert.equal(parseArgs(['--version']).version, true);
  assert.equal(parseArgs(['--', '--not-an-option']).repo, '--not-an-option');
  assert.equal(parseArgs(['-']).repo, '-');
});

test('parseArgs rejects bad usage with readable messages', () => {
  assert.throws(() => parseArgs(['--bogus']), /unknown option "--bogus" — run churnmap --help/);
  assert.throws(() => parseArgs(['-x']), /unknown option "-x"/);
  assert.throws(() => parseArgs(['--format', 'xml']), /unknown format "xml" — use table or json/);
  assert.throws(() => parseArgs(['--format']), /--format needs "table" or "json"/);
  assert.throws(() => parseArgs(['--top', 'abc']), /invalid --top value "abc"/);
  assert.throws(() => parseArgs(['--top', '-1']), /invalid --top value "-1"/);
  assert.throws(() => parseArgs(['--top', '1.5']), /invalid --top value "1.5"/);
  assert.throws(() => parseArgs(['--top', '']), /invalid --top value ""/);
  assert.throws(() => parseArgs(['--top']), /--top needs a whole number/);
  assert.throws(() => parseArgs(['--top', '999999999999999999999']), /too large/);
  assert.throws(() => parseArgs(['--since']), /--since needs a date/);
  assert.throws(() => parseArgs(['--since', '--top', '5']), /--since needs a date/);
  assert.throws(() => parseArgs(['--since=']), /--since needs a non-empty date/);
  assert.throws(() => parseArgs(['--since=   ']), /--since needs a non-empty date/);
  assert.throws(() => parseArgs(['a', 'b']), /expected one repository path, got 2/);
});

/* ------------------------------------------------------------------ */
/* help / version                                                      */
/* ------------------------------------------------------------------ */

test('--help prints usage and exits 0 without touching a repo', () => {
  const res = churnmap(['--help', '/definitely/missing']);
  assert.equal(res.status, 0);
  assert.equal(res.stderr, '');
  assert.ok(res.stdout.includes(`churnmap ${VERSION}`));
  assert.ok(res.stdout.includes('Usage:'));
  assert.ok(res.stdout.includes('churnmap [options] [repo]'));
  for (const flag of ['--since <date>', '--top <n>', '--format <table|json>', '--no-color', '--help, -h', '--version']) {
    assert.ok(res.stdout.includes(flag), 'usage mentions ' + flag);
  }
  assert.ok(res.stdout.includes('Exit codes:'));
});

test('-h prints the same usage as --help', () => {
  assert.equal(churnmap(['-h']).stdout, churnmap(['--help']).stdout);
});

test('--version prints the version', () => {
  const res = churnmap(['--version']);
  assert.equal(res.status, 0);
  assert.equal(res.stdout, VERSION + '\n');
  assert.equal(res.stderr, '');
});

/* ------------------------------------------------------------------ */
/* sample repository: table output                                     */
/* ------------------------------------------------------------------ */

test('table report on the sample repo (exact counts, ranking, authors)', (t) => {
  const dir = buildSampleRepo(t);
  const res = churnmap([dir]);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stderr, '');
  assert.ok(!res.stdout.includes('\x1b['), 'piped output has no ANSI colour');

  const lines = res.stdout.split('\n');
  assert.equal(lines[0], 'churnmap · ' + dir);
  assert.equal(lines[1], '5 commits · 6 files · +10 −3 · 13 lines changed');

  assert.ok(res.stdout.includes('Change hotspots — ranked by lines changed (added + deleted)'));
  assert.match(res.stdout, /^\s+1\s+src\/app\.js\s+3\s+\+5\s+−2\s+7\s+53\.8%$/m);
  assert.match(res.stdout, /^\s+2\s+README\.md\s+2\s+\+1\s+−1\s+2\s+15\.4%$/m);
  assert.match(res.stdout, /^\s+3\s+docs\/guide\.md\s+2\s+\+2\s+−0\s+2\s+15\.4%$/m);
  assert.match(res.stdout, /^\s+4\s+feature\.txt\s+1\s+\+1\s+−0\s+1\s+7\.7%$/m);
  assert.match(res.stdout, /^\s+5\s+src\/util\.js\s+1\s+\+1\s+−0\s+1\s+7\.7%$/m);
  assert.match(res.stdout, /^\s+6\s+assets\/logo\.bin\s+1\s+\+0\s+−0\s+0\s+0\.0%$/m);

  assert.ok(res.stdout.includes('Authors — ranked by commits'));
  assert.match(res.stdout, /^\s+1\s+Grace Hopper <grace@example\.com>\s+3\s+60\.0%\s+\+5\s+−2$/m);
  assert.match(res.stdout, /^\s+2\s+Ada Lovelace <ada@example\.com>\s+2\s+40\.0%\s+\+5\s+−1$/m);

  assert.ok(res.stdout.includes('Binary file changes count as a commit with 0 added/deleted lines.'));
  assert.ok(res.stdout.includes('Source: git log --numstat · merges and empty commits skipped · renames counted as delete + add'));
  assert.ok(res.stdout.endsWith('\n'));
});

test('hotspot rows appear in ranked order in the table', (t) => {
  const dir = buildSampleRepo(t);
  const out = churnmap([dir]).stdout;
  const order = ['src/app.js', 'README.md', 'docs/guide.md', 'feature.txt', 'src/util.js', 'assets/logo.bin'];
  let prev = -1;
  for (const p of order) {
    const idx = out.indexOf(p);
    assert.ok(idx > prev, p + ' is out of order');
    prev = idx;
  }
});

/* ------------------------------------------------------------------ */
/* sample repository: JSON output                                      */
/* ------------------------------------------------------------------ */

test('JSON report has the documented shape and counts', (t) => {
  const dir = buildSampleRepo(t);
  const res = churnmap([dir, '--format', 'json']);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stderr, '');
  assert.ok(res.stdout.endsWith('\n'));

  const report = JSON.parse(res.stdout);
  assert.equal(report.tool, 'churnmap');
  assert.equal(report.version, VERSION);
  assert.equal(report.repo, dir);
  assert.equal(report.since, null);
  assert.equal(report.top, 10);
  assert.equal(report.commits, 5);
  assert.equal(report.files, 6);
  assert.deepEqual(report.totals, { added: 10, deleted: 3, churn: 13 });
  assert.equal(report.truncated, false);

  assert.deepEqual(report.hotspots.map((h) => h.path), [
    'src/app.js', 'README.md', 'docs/guide.md', 'feature.txt', 'src/util.js', 'assets/logo.bin'
  ]);
  assert.deepEqual(report.hotspots[0], {
    rank: 1,
    path: 'src/app.js',
    commits: 3,
    added: 5,
    deleted: 2,
    churn: 7,
    binary: 0,
    share: 53.8,
    commitShare: 60
  });
  assert.deepEqual(report.hotspots[5], {
    rank: 6,
    path: 'assets/logo.bin',
    commits: 1,
    added: 0,
    deleted: 0,
    churn: 0,
    binary: 1,
    share: 0,
    commitShare: 20
  });

  assert.deepEqual(report.authors, [
    { name: 'Grace Hopper', email: 'grace@example.com', commits: 3, share: 60, added: 5, deleted: 2 },
    { name: 'Ada Lovelace', email: 'ada@example.com', commits: 2, share: 40, added: 5, deleted: 1 }
  ]);
});

test('JSON output is deterministic across runs (no timestamps)', (t) => {
  const dir = buildSampleRepo(t);
  const a = churnmap([dir, '--format=json']).stdout;
  const b = churnmap([dir, '--format=json']).stdout;
  assert.equal(a, b);
  const report = JSON.parse(a);
  for (const key of Object.keys(report)) {
    assert.ok(!/time|date|generated/i.test(key), 'unexpected timestamp-like key: ' + key);
  }
});

/* ------------------------------------------------------------------ */
/* --top                                                               */
/* ------------------------------------------------------------------ */

test('--top 2 limits hotspots, sets truncated and leaves totals intact', (t) => {
  const dir = buildSampleRepo(t);
  const res = churnmap([dir, '--top', '2', '--format', 'json']);
  assert.equal(res.status, 0, res.stderr);
  const report = JSON.parse(res.stdout);
  assert.equal(report.top, 2);
  assert.equal(report.hotspots.length, 2);
  assert.deepEqual(report.hotspots.map((h) => h.path), ['src/app.js', 'README.md']);
  assert.equal(report.truncated, true);
  assert.equal(report.files, 6);
  assert.equal(report.commits, 5);
  assert.deepEqual(report.totals, { added: 10, deleted: 3, churn: 13 });
  assert.equal(report.authors.length, 2);

  const table = churnmap([dir, '--top=2']).stdout;
  assert.ok(table.includes('Showing top 2 of 6 files — raise --top to see more (0 = all).'));
  assert.ok(table.includes('src/app.js'));
  assert.ok(table.includes('README.md'));
  assert.ok(!table.split('Authors — ranked by commits')[0].includes('docs/guide.md'));
});

test('--top 0 shows every file and is not truncated', (t) => {
  const dir = buildSampleRepo(t);
  const report = JSON.parse(churnmap([dir, '--top=0', '--format=json']).stdout);
  assert.equal(report.top, 0);
  assert.equal(report.hotspots.length, 6);
  assert.equal(report.truncated, false);
  const table = churnmap([dir, '--top=0']).stdout;
  assert.ok(!table.includes('Showing top'));
  assert.ok(table.includes('assets/logo.bin'));
});

/* ------------------------------------------------------------------ */
/* --since                                                             */
/* ------------------------------------------------------------------ */

test('--since filters commits and recomputes totals, shares and authors', (t) => {
  const dir = buildSampleRepo(t);
  const res = churnmap([dir, '--since=2026-01-15', '--format', 'json']);
  assert.equal(res.status, 0, res.stderr);
  const report = JSON.parse(res.stdout);

  assert.equal(report.since, '2026-01-15');
  assert.equal(report.commits, 3);
  assert.equal(report.files, 5);
  assert.deepEqual(report.totals, { added: 2, deleted: 2, churn: 4 });
  assert.deepEqual(report.hotspots.map((h) => h.path), [
    'README.md', 'feature.txt', 'src/app.js', 'src/util.js', 'assets/logo.bin'
  ]);
  assert.ok(report.hotspots.every((h) => h.share === 25 || h.share === 0));
  assert.deepEqual(report.authors, [
    { name: 'Grace Hopper', email: 'grace@example.com', commits: 2, share: 66.7, added: 2, deleted: 1 },
    { name: 'Ada Lovelace', email: 'ada@example.com', commits: 1, share: 33.3, added: 0, deleted: 1 }
  ]);
});

test('--since works with the separate-value form and shows in the table', (t) => {
  const dir = buildSampleRepo(t);
  const res = churnmap([dir, '--since', '2026-01-15']);
  assert.equal(res.status, 0, res.stderr);
  const lines = res.stdout.split('\n');
  assert.equal(lines[1], '3 commits · 5 files · +2 −2 · 4 lines changed · since 2026-01-15');
  assert.match(res.stdout, /^\s+1\s+README\.md\s+1\s+\+0\s+−1\s+1\s+25\.0%$/m);
  assert.match(res.stdout, /^\s+1\s+Grace Hopper <grace@example\.com>\s+2\s+66\.7%\s+\+2\s+−1$/m);
});

test('--since with no matching commits succeeds with an empty report', (t) => {
  const dir = buildSampleRepo(t);

  const table = churnmap([dir, '--since', '2027-01-01']);
  assert.equal(table.status, 0, table.stderr);
  assert.ok(table.stdout.includes('0 commits · 0 files · +0 −0 · 0 lines changed · since 2027-01-01'));
  assert.ok(table.stdout.includes('No commits with file changes found since 2027-01-01.'));
  assert.ok(!table.stdout.includes('Change hotspots'));

  const json = churnmap([dir, '--since', '2027-01-01', '--format', 'json']);
  assert.equal(json.status, 0);
  const report = JSON.parse(json.stdout);
  assert.equal(report.commits, 0);
  assert.equal(report.files, 0);
  assert.deepEqual(report.totals, { added: 0, deleted: 0, churn: 0 });
  assert.deepEqual(report.hotspots, []);
  assert.deepEqual(report.authors, []);
  assert.equal(report.truncated, false);
  assert.equal(report.since, '2027-01-01');
});

/* ------------------------------------------------------------------ */
/* repo resolution and everyday usage                                  */
/* ------------------------------------------------------------------ */

test('defaults to the current directory', (t) => {
  const dir = buildSampleRepo(t);
  const res = churnmap(['--format', 'json'], { cwd: dir });
  assert.equal(res.status, 0, res.stderr);
  const report = JSON.parse(res.stdout);
  assert.equal(report.repo, dir);
  assert.equal(report.commits, 5);
});

test('a subdirectory of a repo analyses the whole repository with root-relative paths', (t) => {
  const dir = buildSampleRepo(t);
  const sub = path.join(dir, 'src');
  const res = churnmap([], { cwd: sub });
  assert.equal(res.status, 0, res.stderr);
  const lines = res.stdout.split('\n');
  assert.equal(lines[0], 'churnmap · ' + sub);
  assert.equal(lines[1], '5 commits · 6 files · +10 −3 · 13 lines changed');
  assert.match(res.stdout, /^\s+1\s+src\/app\.js\s+3\s+\+5\s+−2\s+7\s+53\.8%$/m);
  assert.ok(res.stdout.includes('feature.txt'), 'root-level files are still included');
});

test('works when the repository path contains spaces', (t) => {
  const dir = buildSampleRepo(t, 'project with spaces');
  const res = churnmap([dir, '--format', 'json']);
  assert.equal(res.status, 0, res.stderr);
  const report = JSON.parse(res.stdout);
  assert.equal(report.repo, dir);
  assert.equal(report.commits, 5);
});

test('-- ends option parsing so a repo name starting with a dash works', (t) => {
  const root = makeTempDir(t);
  const dashed = path.join(root, '-dash-repo');
  mkdirSync(dashed);
  initRepo(dashed);
  const res = churnmap(['--', '-dash-repo', '--wait'], { cwd: root });
  // '--wait' after -- is a second positional, so check the single-positional case instead
  assert.equal(res.status, 2);
  assert.match(res.stderr, /expected one repository path/);

  const onlyDash = churnmap(['--top', '3', '--', '-dash-repo'], { cwd: root });
  assert.equal(onlyDash.status, 2);
  assert.ok(onlyDash.stderr.includes('no commits yet in'));
});

test('--no-color keeps piped output free of ANSI codes', (t) => {
  const dir = buildSampleRepo(t);
  const plain = churnmap([dir]);
  const noColor = churnmap([dir, '--no-color']);
  assert.equal(noColor.status, 0);
  assert.equal(noColor.stdout, plain.stdout);
  assert.ok(!noColor.stdout.includes('\x1b['));
});

/* ------------------------------------------------------------------ */
/* error handling                                                      */
/* ------------------------------------------------------------------ */

test('missing repository path exits 2 with a readable message', (t) => {
  const root = makeTempDir(t);
  const res = churnmap([path.join(root, 'nope')]);
  assert.equal(res.status, 2);
  assert.equal(res.stdout, '');
  assert.equal(res.stderr, `churnmap: repository path not found: ${path.join(root, 'nope')}\n`);
});

test('a file instead of a directory exits 2', (t) => {
  const root = makeTempDir(t);
  const file = path.join(root, 'file.txt');
  writeFileSync(file, 'hi\n');
  const res = churnmap([file]);
  assert.equal(res.status, 2);
  assert.equal(res.stdout, '');
  assert.equal(res.stderr, `churnmap: not a directory: ${file}\n`);
});

test('a plain directory that is not a git repo exits 2', (t) => {
  const root = makeTempDir(t);
  const res = churnmap([root]);
  assert.equal(res.status, 2);
  assert.equal(res.stdout, '');
  assert.ok(res.stderr.startsWith(`churnmap: not a git repository: ${root}`), res.stderr);
});

test('a repo with no commits exits 2', (t) => {
  const root = makeTempDir(t);
  initRepo(root);
  const res = churnmap([root]);
  assert.equal(res.status, 2);
  assert.equal(res.stdout, '');
  assert.equal(res.stderr, `churnmap: no commits yet in ${root}\n`);
});

test('usage errors exit 2, write to stderr only and do not need a repo', (t) => {
  const root = makeTempDir(t);
  const cases = [
    [['--bogus'], /unknown option "--bogus"/],
    [['--format', 'yaml'], /unknown format "yaml"/],
    [['--top', 'ten'], /invalid --top value "ten"/],
    [['--since'], /--since needs a date/],
    [['a', 'b'], /expected one repository path/]
  ];
  for (const [args, pattern] of cases) {
    const res = churnmap([...args], { cwd: root });
    assert.equal(res.status, 2, 'args: ' + args.join(' '));
    assert.equal(res.stdout, '', 'args: ' + args.join(' '));
    assert.match(res.stderr, /^churnmap: /);
    assert.match(res.stderr, pattern);
  }
});

test('missing git on PATH exits 2 with a clear message', (t) => {
  const dir = buildSampleRepo(t);
  const emptyPath = makeTempDir(t, 'empty-path-');
  const res = churnmap([dir], { env: { PATH: emptyPath } });
  assert.equal(res.status, 2);
  assert.equal(res.stdout, '');
  assert.equal(res.stderr, 'churnmap: git is not installed or not on PATH\n');
});

test('the bin entry is executable and points at src/cli.js', async (t) => {
  const { readFileSync, statSync } = await import('node:fs');
  const text = readFileSync(BIN, 'utf8');
  assert.ok(text.startsWith('#!/usr/bin/env node\n'));
  assert.ok(text.includes("from '../src/cli.js'"));
  assert.ok((statSync(BIN).mode & 0o111) !== 0, 'bin/churnmap.js should be executable');
});

/* ------------------------------------------------------------------ */
/* CLI unit-level run() with injected streams                          */
/* ------------------------------------------------------------------ */

test('run() writes help to the injected stdout and returns 0', async () => {
  const { run } = await import('../src/cli.js');
  let out = '';
  let err = '';
  const io = {
    stdout: { write: (s) => { out += s; }, isTTY: false },
    stderr: { write: (s) => { err += s; } }
  };
  assert.equal(run(['--help'], io), 0);
  assert.ok(out.includes('Usage:'));
  assert.equal(err, '');
});

test('run() uses colour only when stdout is a TTY and NO_COLOR is unset', async (t) => {
  // The host shell may export NO_COLOR; this test defines the environment itself
  // and restores the original value when it finishes.
  const originalNoColor = process.env.NO_COLOR;
  delete process.env.NO_COLOR;
  t.after(() => {
    if (originalNoColor === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = originalNoColor;
  });
  const { run } = await import('../src/cli.js');
  const dir = buildSampleRepo(t);
  const collect = (isTTY) => {
    let out = '';
    const code = run([dir], {
      stdout: { write: (s) => { out += s; }, isTTY },
      stderr: { write: () => {} }
    });
    return { code, out };
  };
  const tty = collect(true);
  assert.equal(tty.code, 0);
  assert.ok(tty.out.includes('\x1b['), 'TTY output should be coloured');
  const piped = collect(false);
  assert.ok(!piped.out.includes('\x1b['), 'non-TTY output should be plain');
  assert.equal(tty.out.replace(/\x1b\[[0-9;]*m/g, ''), piped.out);

  const previous = process.env.NO_COLOR;
  process.env.NO_COLOR = '1';
  try {
    assert.equal(collect(true).out.replace(/\x1b\[[0-9;]*m/g, ''), piped.out);
    assert.ok(!collect(true).out.includes('\x1b['), 'NO_COLOR disables colour on a TTY');
  } finally {
    if (previous === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = previous;
  }
});
