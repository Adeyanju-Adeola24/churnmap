import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCommits } from '../src/analyze.js';

const file = (path, added, deleted, binary = false) => ({ path, added, deleted, binary });

const synthetic = [
  {
    authorName: 'Ada',
    authorEmail: 'Ada@Example.com',
    files: [file('a.js', 10, 0), file('b.js', 1, 1)]
  },
  {
    authorName: 'A. Lovelace',
    authorEmail: 'ada@example.com',
    files: [file('a.js', 5, 2)]
  },
  {
    authorName: 'Grace',
    authorEmail: 'grace@example.com',
    files: [file('c.js', 0, 0, true)]
  },
  { authorName: 'Ada', authorEmail: 'ada@example.com', files: [] },
  { authorName: '', authorEmail: '', files: [file('z.js', 2, 0)] }
];

test('totals ignore empty commits', () => {
  const report = analyzeCommits(synthetic);
  assert.equal(report.commits, 4);
  assert.equal(report.files, 4);
  assert.deepEqual(report.totals, { added: 18, deleted: 3, churn: 21 });
  assert.equal(report.truncated, false);
});

test('hotspots are ranked by churn, then commits, then path', () => {
  const report = analyzeCommits(synthetic);
  assert.deepEqual(report.hotspots.map((h) => h.path), ['a.js', 'b.js', 'z.js', 'c.js']);
  assert.deepEqual(report.hotspots.map((h) => h.rank), [1, 2, 3, 4]);

  assert.deepEqual(report.hotspots[0], {
    rank: 1,
    path: 'a.js',
    commits: 2,
    added: 15,
    deleted: 2,
    churn: 17,
    binary: 0,
    share: 81,
    commitShare: 50
  });
  assert.deepEqual(report.hotspots[1], {
    rank: 2,
    path: 'b.js',
    commits: 1,
    added: 1,
    deleted: 1,
    churn: 2,
    binary: 0,
    share: 9.5,
    commitShare: 25
  });
  assert.deepEqual(report.hotspots[2], {
    rank: 3,
    path: 'z.js',
    commits: 1,
    added: 2,
    deleted: 0,
    churn: 2,
    binary: 0,
    share: 9.5,
    commitShare: 25
  });
  assert.deepEqual(report.hotspots[3], {
    rank: 4,
    path: 'c.js',
    commits: 1,
    added: 0,
    deleted: 0,
    churn: 0,
    binary: 1,
    share: 0,
    commitShare: 25
  });
});

test('authors are aggregated by email and ranked by commits then churn', () => {
  const report = analyzeCommits(synthetic);
  assert.deepEqual(report.authors, [
    { name: 'Ada', email: 'Ada@Example.com', commits: 2, share: 50, added: 16, deleted: 3 },
    { name: '(unknown)', email: '', commits: 1, share: 25, added: 2, deleted: 0 },
    { name: 'Grace', email: 'grace@example.com', commits: 1, share: 25, added: 0, deleted: 0 }
  ]);
});

test('same name with different emails stays as separate authors', () => {
  const report = analyzeCommits([
    { authorName: 'Ada', authorEmail: 'ada@one.test', files: [file('a', 1, 0)] },
    { authorName: 'Ada', authorEmail: 'ada@two.test', files: [file('b', 1, 0)] },
    { authorName: 'Ada', authorEmail: 'ada@one.test', files: [file('c', 1, 0)] }
  ]);
  assert.equal(report.authors.length, 2);
  assert.deepEqual(report.authors.map((a) => [a.email, a.commits, a.share]), [
    ['ada@one.test', 2, 66.7],
    ['ada@two.test', 1, 33.3]
  ]);
});

test('rows with no email but the same name aggregate', () => {
  const report = analyzeCommits([
    { authorName: 'Ada', authorEmail: '', files: [file('a', 1, 0)] },
    { authorName: 'ada', authorEmail: '', files: [file('b', 1, 0)] }
  ]);
  assert.equal(report.authors.length, 1);
  assert.equal(report.authors[0].commits, 2);
  assert.equal(report.authors[0].name, 'Ada');
});

test('--top limits hotspots and sets truncated', () => {
  const report = analyzeCommits(synthetic, { top: 2 });
  assert.deepEqual(report.hotspots.map((h) => h.path), ['a.js', 'b.js']);
  assert.equal(report.truncated, true);
  assert.equal(report.files, 4);
  assert.equal(report.commits, 4);
});

test('top 0 means all files', () => {
  const report = analyzeCommits(synthetic, { top: 0 });
  assert.equal(report.hotspots.length, 4);
  assert.equal(report.truncated, false);
});

test('top larger than the file count is not truncated', () => {
  const report = analyzeCommits(synthetic, { top: 100 });
  assert.equal(report.hotspots.length, 4);
  assert.equal(report.truncated, false);
});

test('empty history produces a zeroed report', () => {
  const report = analyzeCommits([]);
  assert.deepEqual(report, {
    commits: 0,
    files: 0,
    totals: { added: 0, deleted: 0, churn: 0 },
    hotspots: [],
    authors: [],
    truncated: false
  });
});

test('binary-only history has zero churn and no division errors', () => {
  const report = analyzeCommits([
    { authorName: 'Ada', authorEmail: 'ada@x.test', files: [file('img.png', 0, 0, true)] }
  ]);
  assert.deepEqual(report.totals, { added: 0, deleted: 0, churn: 0 });
  assert.equal(report.hotspots[0].share, 0);
  assert.equal(report.hotspots[0].commitShare, 100);
  assert.equal(report.authors[0].share, 100);
});

test('invalid top values throw', () => {
  assert.throws(() => analyzeCommits([], { top: -1 }), /whole number of 0 or more/);
  assert.throws(() => analyzeCommits([], { top: 1.5 }), /whole number of 0 or more/);
  assert.throws(() => analyzeCommits([], { top: '3' }), /whole number of 0 or more/);
});

test('share percentages round to one decimal place', () => {
  const commits = ['a', 'b', 'c'].map((name) => ({
    authorName: name === 'a' ? 'Ada' : 'Grace',
    authorEmail: name === 'a' ? 'ada@x.test' : 'grace@x.test',
    files: [file(name + '.txt', 1, 0)]
  }));
  const report = analyzeCommits(commits);
  assert.deepEqual(report.hotspots.map((h) => h.share), [33.3, 33.3, 33.3]);
  assert.deepEqual(report.authors.map((a) => a.share), [66.7, 33.3]);
});
