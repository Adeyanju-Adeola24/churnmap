import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCommits } from '../src/analyze.js';
import { renderTable, renderJson, formatCount } from '../src/format.js';
import { VERSION } from '../src/version.js';

const ANSI = /\x1b\[[0-9;]*m/g;

function makeReport(commits, options = {}) {
  const analysis = analyzeCommits(commits, { top: options.top === undefined ? 10 : options.top });
  return {
    tool: 'churnmap',
    version: VERSION,
    repo: options.repo || '/tmp/demo-repo',
    since: options.since === undefined ? null : options.since,
    top: options.top === undefined ? 10 : options.top,
    ...analysis
  };
}

const richCommits = [
  {
    authorName: 'Ada Lovelace',
    authorEmail: 'ada@example.com',
    files: [
      { path: 'src/app.js', added: 10, deleted: 2, binary: false },
      { path: 'b.txt', added: 1, deleted: 0, binary: false }
    ]
  },
  {
    authorName: 'Grace Hopper',
    authorEmail: 'grace@example.com',
    files: [
      { path: 'src/app.js', added: 1000, deleted: 3, binary: false },
      { path: 'b.txt', added: 0, deleted: 0, binary: true }
    ]
  }
];

test('formatCount adds thousands separators without locale dependence', () => {
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(999), '999');
  assert.equal(formatCount(1000), '1,000');
  assert.equal(formatCount(1234567), '1,234,567');
  assert.equal(formatCount(-1234), '-1,234');
});

test('table shows repo, summary, hotspots and authors', () => {
  const out = renderTable(makeReport(richCommits));
  const lines = out.split('\n');

  assert.equal(lines[0], 'churnmap · /tmp/demo-repo');
  assert.equal(lines[1], '2 commits · 2 files · +1,011 −5 · 1,016 lines changed');
  assert.ok(lines.includes('Change hotspots — ranked by lines changed (added + deleted)'));
  assert.ok(lines.includes('Authors — ranked by commits'));
  assert.ok(out.endsWith('\n'));
  assert.ok(!out.includes('\x1b['), 'no ANSI codes without color');

  // ranks, files, numbers and shares
  assert.match(out, /^\s+1\s+src\/app\.js\s+2\s+\+1,010\s+−5\s+1,015\s+99\.9%$/m);
  assert.match(out, /^\s+2\s+b\.txt\s+2\s+\+1\s+−0\s+1\s+0\.1%$/m);
  assert.match(out, /^\s+1\s+Grace Hopper <grace@example\.com>\s+1\s+50\.0%\s+\+1,000\s+−3$/m);
  assert.match(out, /^\s+2\s+Ada Lovelace <ada@example\.com>\s+1\s+50\.0%\s+\+11\s+−2$/m);

  assert.ok(out.includes('Binary file changes count as a commit with 0 added/deleted lines.'));
  assert.ok(out.includes('Source: git log --numstat · merges and empty commits skipped · renames counted as delete + add'));
});

test('table rows align to the column widths without trailing spaces', () => {
  const out = renderTable(makeReport(richCommits));
  const lines = out.split('\n');
  for (const line of lines) {
    assert.equal(line, line.replace(/[ \t]+$/, ''), 'line has trailing whitespace: ' + JSON.stringify(line));
  }

  const hotStart = lines.findIndex((l) => l.startsWith('  #  File'));
  const hotHeader = lines[hotStart];
  const hotRows = lines.slice(hotStart + 1, hotStart + 3);
  for (const row of hotRows) assert.equal(row.length, hotHeader.length);

  const authorStart = lines.findIndex((l) => l.startsWith('  #  Author'));
  const authorHeader = lines[authorStart];
  const authorRows = lines.slice(authorStart + 1, authorStart + 3);
  for (const row of authorRows) assert.equal(row.length, authorHeader.length);
});

test('long paths are printed in full', () => {
  const longPath = 'packages/very-long-directory-name/src/components/deeply/nested/feature/component.tsx';
  const report = makeReport([
    { authorName: 'Ada', authorEmail: 'ada@example.com', files: [{ path: longPath, added: 3, deleted: 1, binary: false }] }
  ]);
  const out = renderTable(report);
  assert.ok(out.includes(longPath));
  assert.ok(out.includes('Change hotspots'));
});

test('table with since includes it in the summary', () => {
  const out = renderTable(makeReport(richCommits, { since: '2.weeks' }));
  assert.ok(out.split('\n')[1].endsWith(' · since 2.weeks'));
});

test('truncated table names the shown/total counts', () => {
  const report = makeReport(richCommits, { top: 1 });
  const out = renderTable(report);
  assert.ok(out.includes('src/app.js'));
  assert.ok(!/^\s+2\s+b\.txt/m.test(out), 'second hotspot hidden by --top');
  assert.ok(out.includes('Showing top 1 of 2 files — raise --top to see more (0 = all).'));
  assert.ok(out.includes('Authors — ranked by commits'));
});

test('no truncation note when all files are shown', () => {
  const out = renderTable(makeReport(richCommits, { top: 2 }));
  assert.ok(!out.includes('Showing top'));
  const all = renderTable(makeReport(richCommits, { top: 0 }));
  assert.ok(!all.includes('Showing top'));
});

test('binary note is omitted when no shown hotspot has binary changes', () => {
  const out = renderTable(makeReport(richCommits, { top: 1 }));
  assert.ok(!out.includes('Binary file changes'));
});

test('empty report prints a readable message', () => {
  const out = renderTable(makeReport([]));
  const lines = out.split('\n');
  assert.equal(lines[0], 'churnmap · /tmp/demo-repo');
  assert.equal(lines[1], '0 commits · 0 files · +0 −0 · 0 lines changed');
  assert.equal(lines[3], 'No commits with file changes found.');
  assert.ok(!out.includes('Change hotspots'));
  assert.ok(!out.includes('Authors'));
});

test('empty report with since mentions the date filter', () => {
  const out = renderTable(makeReport([], { since: '2027-01-01' }));
  assert.ok(out.includes('No commits with file changes found since 2027-01-01.'));
});

test('color output adds ANSI codes and matches plain text once stripped', () => {
  const report = makeReport(richCommits);
  const plain = renderTable(report, { color: false });
  const colored = renderTable(report, { color: true });
  assert.notEqual(colored, plain);
  assert.ok(colored.includes('\x1b['));
  assert.equal(colored.replace(ANSI, ''), plain);
  assert.ok(colored.includes('\x1b[1mchurnmap\x1b[0m'));
  assert.ok(colored.includes('\x1b[32m'));
  assert.ok(colored.includes('\x1b[31m'));
  assert.ok(colored.includes('\x1b[33m'));
});

test('JSON output round-trips the report', () => {
  const report = makeReport(richCommits, { top: 1, since: '2026-01-01' });
  const json = renderJson(report);
  assert.ok(json.endsWith('\n'));
  assert.ok(json.includes('\n  "tool": "churnmap"'));
  assert.deepEqual(JSON.parse(json), report);
});

test('JSON output for an empty report keeps the full shape', () => {
  const report = makeReport([]);
  const parsed = JSON.parse(renderJson(report));
  assert.equal(parsed.commits, 0);
  assert.equal(parsed.files, 0);
  assert.deepEqual(parsed.totals, { added: 0, deleted: 0, churn: 0 });
  assert.deepEqual(parsed.hotspots, []);
  assert.deepEqual(parsed.authors, []);
  assert.equal(parsed.truncated, false);
});
