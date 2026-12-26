/**
 * Turn parsed commits into a churn report:
 *   - per-file commits, added/deleted lines and churn
 *   - top hotspots (ranked by churn, then commits, then path)
 *   - authors ranked by commits, with their share of commits
 *
 * Commits with no file entries (merges, empty commits) are skipped.
 */

function pct(part, whole) {
  if (!whole) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function analyzeCommits(commits, options = {}) {
  const top = options.top === undefined ? 10 : options.top;
  if (!Number.isInteger(top) || top < 0) {
    throw new Error('top must be a whole number of 0 or more');
  }

  const fileMap = new Map();
  const authorMap = new Map();
  let totalCommits = 0;
  let totalAdded = 0;
  let totalDeleted = 0;

  for (const commit of commits) {
    const files = Array.isArray(commit.files) ? commit.files : [];
    if (files.length === 0) continue;
    totalCommits += 1;

    const name = String(commit.authorName || '').trim() || '(unknown)';
    const email = String(commit.authorEmail || '').trim();
    const authorKey = email ? email.toLowerCase() : 'name:' + name.toLowerCase();
    let author = authorMap.get(authorKey);
    if (!author) {
      author = { name, email, commits: 0, added: 0, deleted: 0 };
      authorMap.set(authorKey, author);
    }
    author.commits += 1;

    for (const file of files) {
      const filePath = String(file.path);
      const added = Number(file.added) || 0;
      const deleted = Number(file.deleted) || 0;

      let entry = fileMap.get(filePath);
      if (!entry) {
        entry = { path: filePath, commits: 0, added: 0, deleted: 0, binary: 0 };
        fileMap.set(filePath, entry);
      }
      entry.commits += 1;
      entry.added += added;
      entry.deleted += deleted;
      if (file.binary) entry.binary += 1;

      author.added += added;
      author.deleted += deleted;
      totalAdded += added;
      totalDeleted += deleted;
    }
  }

  const totalChurn = totalAdded + totalDeleted;
  const totalFiles = fileMap.size;

  const fileRows = [];
  for (const entry of fileMap.values()) {
    fileRows.push({
      path: entry.path,
      commits: entry.commits,
      added: entry.added,
      deleted: entry.deleted,
      churn: entry.added + entry.deleted,
      binary: entry.binary
    });
  }
  fileRows.sort((a, b) =>
    (b.churn - a.churn) ||
    (b.commits - a.commits) ||
    compareText(a.path, b.path)
  );

  const shown = top === 0 ? fileRows : fileRows.slice(0, top);
  const hotspots = shown.map((file, index) => ({
    rank: index + 1,
    path: file.path,
    commits: file.commits,
    added: file.added,
    deleted: file.deleted,
    churn: file.churn,
    binary: file.binary,
    share: pct(file.churn, totalChurn),
    commitShare: pct(file.commits, totalCommits)
  }));

  const authorRows = [];
  for (const author of authorMap.values()) {
    authorRows.push({
      name: author.name,
      email: author.email,
      commits: author.commits,
      added: author.added,
      deleted: author.deleted
    });
  }
  authorRows.sort((a, b) =>
    (b.commits - a.commits) ||
    ((b.added + b.deleted) - (a.added + a.deleted)) ||
    compareText(a.name, b.name) ||
    compareText(a.email, b.email)
  );
  const authors = authorRows.map((author) => ({
    name: author.name,
    email: author.email,
    commits: author.commits,
    share: pct(author.commits, totalCommits),
    added: author.added,
    deleted: author.deleted
  }));

  return {
    commits: totalCommits,
    files: totalFiles,
    totals: { added: totalAdded, deleted: totalDeleted, churn: totalChurn },
    hotspots,
    authors,
    truncated: shown.length < fileRows.length
  };
}
