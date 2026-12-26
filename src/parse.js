/**
 * Parse `git log --numstat -z --format=%x1e%H%x1f%aN%x1f%aE` output.
 *
 * With -z, git separates every record with NUL:
 *   - a commit header starts with 0x1e, fields separated by 0x1f
 *   - file records start with "\n", then "added\tdeleted\tpath"
 *     (tabs inside the path are preserved; binary entries use "-" for both counts)
 */
const RECORD = '\x1e';
const FIELD = '\x1f';

export function parseNumstatLog(output) {
  if (typeof output !== 'string') throw new TypeError('git log output must be a string');
  const commits = [];
  let current = null;

  for (const token of output.split('\0')) {
    if (token === '') continue;

    if (token[0] === RECORD) {
      const fields = token.slice(1).split(FIELD);
      current = {
        hash: (fields[0] || '').trim(),
        authorName: (fields[1] || '').trim(),
        authorEmail: (fields[2] || '').trim(),
        files: []
      };
      commits.push(current);
      continue;
    }

    if (!current) {
      throw new Error('unexpected git log output: numstat entry before a commit header');
    }

    // git writes a newline between the commit header and its first numstat line
    let entry = token;
    if (entry[0] === '\n') entry = entry.slice(1);
    if (entry === '') continue;

    const firstTab = entry.indexOf('\t');
    const secondTab = firstTab === -1 ? -1 : entry.indexOf('\t', firstTab + 1);
    if (firstTab <= 0 || secondTab === -1) {
      throw new Error('unexpected git log output: malformed numstat entry');
    }

    const addedRaw = entry.slice(0, firstTab);
    const deletedRaw = entry.slice(firstTab + 1, secondTab);
    const filePath = entry.slice(secondTab + 1);
    if (!filePath) {
      throw new Error('unexpected git log output: numstat entry without a path');
    }

    const binary = addedRaw === '-' || deletedRaw === '-';
    let added = 0;
    let deleted = 0;
    if (!binary) {
      if (!/^\d+$/.test(addedRaw) || !/^\d+$/.test(deletedRaw)) {
        throw new Error('unexpected git log output: non-numeric line counts');
      }
      added = Number(addedRaw);
      deleted = Number(deletedRaw);
      if (!Number.isSafeInteger(added) || !Number.isSafeInteger(deleted)) {
        throw new Error('unexpected git log output: line counts out of range');
      }
    }

    current.files.push({ path: filePath, added, deleted, binary });
  }

  return commits;
}
