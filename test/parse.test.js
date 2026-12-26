import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNumstatLog } from '../src/parse.js';

const RS = '\x1e';
const US = '\x1f';
const header = (hash, name, email) => RS + hash + US + name + US + email;

test('parses commits, file stats, binary entries and empty commits', () => {
  const output = [
    header('h1', 'Ada Lovelace', 'ada@example.com'),
    '\n3\t1\tsrc/app.js',
    '\n-\t-\tassets/logo.png',
    header('h2', 'Grace Hopper', 'grace@example.com'),
    header('h3', 'Ada Lovelace', 'ada@example.com'),
    '\n0\t2\tdocs/old name.md'
  ].join('\0') + '\0';

  const commits = parseNumstatLog(output);
  assert.equal(commits.length, 3);

  assert.deepEqual(commits[0], {
    hash: 'h1',
    authorName: 'Ada Lovelace',
    authorEmail: 'ada@example.com',
    files: [
      { path: 'src/app.js', added: 3, deleted: 1, binary: false },
      { path: 'assets/logo.png', added: 0, deleted: 0, binary: true }
    ]
  });
  assert.deepEqual(commits[1], {
    hash: 'h2',
    authorName: 'Grace Hopper',
    authorEmail: 'grace@example.com',
    files: []
  });
  assert.deepEqual(commits[2].files, [
    { path: 'docs/old name.md', added: 0, deleted: 2, binary: false }
  ]);
});

test('keeps tabs and newlines inside paths', () => {
  const output = [
    header('h1', 'Ada', 'ada@example.com'),
    '\n1\t0\ttab\tname.txt',
    '\n2\t3\tline\nbreak.txt',
    '\n1\t1\tdir with space/file name.txt'
  ].join('\0');

  const commits = parseNumstatLog(output);
  assert.deepEqual(commits[0].files, [
    { path: 'tab\tname.txt', added: 1, deleted: 0, binary: false },
    { path: 'line\nbreak.txt', added: 2, deleted: 3, binary: false },
    { path: 'dir with space/file name.txt', added: 1, deleted: 1, binary: false }
  ]);
});

test('accepts file tokens with or without the leading newline', () => {
  const withNewline = header('h1', 'Ada', 'ada@example.com') + '\0\n4\t2\ta.txt\0';
  const without = header('h1', 'Ada', 'ada@example.com') + '\x004\t2\ta.txt\0';
  const expected = [{ path: 'a.txt', added: 4, deleted: 2, binary: false }];
  assert.deepEqual(parseNumstatLog(withNewline)[0].files, expected);
  assert.deepEqual(parseNumstatLog(without)[0].files, expected);
});

test('an empty output means no commits', () => {
  assert.deepEqual(parseNumstatLog(''), []);
  assert.deepEqual(parseNumstatLog('\0\0'), []);
});

test('a commit with no file tokens keeps an empty files array', () => {
  const commits = parseNumstatLog(header('only', 'Ada', 'ada@example.com') + '\0');
  assert.equal(commits.length, 1);
  assert.deepEqual(commits[0].files, []);
});

test('rejects numstat entries before any commit header', () => {
  assert.throws(
    () => parseNumstatLog('\n1\t0\ta.txt\0'),
    /numstat entry before a commit header/
  );
});

test('rejects malformed numstat entries', () => {
  const prefix = header('h', 'Ada', 'ada@example.com') + '\0';
  assert.throws(() => parseNumstatLog(prefix + '\n1 0 a.txt\0'), /malformed numstat entry/);
  assert.throws(() => parseNumstatLog(prefix + '\n1\t0\t\0'), /without a path/);
  assert.throws(() => parseNumstatLog(prefix + '\n\t0\ta.txt\0'), /malformed numstat entry/);
});

test('rejects non-numeric and negative line counts', () => {
  const prefix = header('h', 'Ada', 'ada@example.com') + '\0';
  assert.throws(() => parseNumstatLog(prefix + '\nx\t0\ta.txt\0'), /non-numeric line counts/);
  assert.throws(() => parseNumstatLog(prefix + '\n-3\t0\ta.txt\0'), /non-numeric line counts/);
  assert.throws(() => parseNumstatLog(prefix + '\n1\t1.5\ta.txt\0'), /non-numeric line counts/);
});

test('rejects non-string input', () => {
  assert.throws(() => parseNumstatLog(null), TypeError);
  assert.throws(() => parseNumstatLog(Buffer.from('')), TypeError);
});
