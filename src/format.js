/** Formatting for churnmap's table and JSON output. */

export function formatCount(n) {
  return String(Number(n) || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function padStart(text, width) {
  const s = String(text);
  return s.length >= width ? s : ' '.repeat(width - s.length) + s;
}

function padEnd(text, width) {
  const s = String(text);
  return s.length >= width ? s : s + ' '.repeat(width - s.length);
}

function maxLength(values) {
  let max = 0;
  for (const value of values) {
    const len = String(value).length;
    if (len > max) max = len;
  }
  return max;
}

function plural(n, one, many) {
  return formatCount(n) + ' ' + (n === 1 ? one : (many || one + 's'));
}

function palette(color) {
  if (!color) {
    const id = (s) => s;
    return { bold: id, dim: id, yellow: id, green: id, red: id };
  }
  return {
    bold: (s) => `\x1b[1m${s}\x1b[0m`,
    dim: (s) => `\x1b[2m${s}\x1b[0m`,
    yellow: (s) => `\x1b[33m${s}\x1b[0m`,
    green: (s) => `\x1b[32m${s}\x1b[0m`,
    red: (s) => `\x1b[31m${s}\x1b[0m`
  };
}

function authorLabel(author) {
  return author.email ? `${author.name} <${author.email}>` : author.name;
}

export function renderTable(report, options = {}) {
  const c = palette(Boolean(options.color));
  const lines = [];
  const totals = report.totals;

  lines.push(c.bold('churnmap') + c.dim(' · ' + report.repo));

  const summary = c.bold(plural(report.commits, 'commit') + ' · ' + plural(report.files, 'file') + ' · ') +
    c.green('+' + formatCount(totals.added)) + ' ' +
    c.red('−' + formatCount(totals.deleted)) +
    c.bold(' · ' + formatCount(totals.churn) + ' lines changed');
  lines.push(summary + (report.since ? c.dim(' · since ' + report.since) : ''));

  if (report.commits === 0) {
    lines.push('');
    lines.push(c.dim(
      report.since
        ? `No commits with file changes found since ${report.since}.`
        : 'No commits with file changes found.'
    ));
    return lines.join('\n') + '\n';
  }

  /* ---------- hotspots ---------- */
  lines.push('');
  lines.push(c.bold('Change hotspots') + c.dim(' — ranked by lines changed (added + deleted)'));

  const hot = report.hotspots;
  const rankW = Math.max(1, maxLength(hot.map((h) => h.rank)));
  const pathW = Math.max('File'.length, maxLength(hot.map((h) => h.path)));
  const commitsW = Math.max('Commits'.length, maxLength(hot.map((h) => formatCount(h.commits))));
  const addedW = Math.max('Added'.length, maxLength(hot.map((h) => '+' + formatCount(h.added))));
  const deletedW = Math.max('Deleted'.length, maxLength(hot.map((h) => '−' + formatCount(h.deleted))));
  const churnW = Math.max('Churn'.length, maxLength(hot.map((h) => formatCount(h.churn))));
  const shareW = Math.max('Share'.length, maxLength(hot.map((h) => h.share.toFixed(1) + '%')));

  const hotHeader = '  ' +
    padStart('#', rankW) + '  ' +
    padEnd('File', pathW) + '  ' +
    padStart('Commits', commitsW) + '  ' +
    padStart('Added', addedW) + '  ' +
    padStart('Deleted', deletedW) + '  ' +
    padStart('Churn', churnW) + '  ' +
    padStart('Share', shareW);
  lines.push(c.dim(hotHeader));

  for (const h of hot) {
    const row = '  ' +
      c.yellow(padStart(h.rank, rankW)) + '  ' +
      padEnd(h.path, pathW) + '  ' +
      padStart(formatCount(h.commits), commitsW) + '  ' +
      c.green(padStart('+' + formatCount(h.added), addedW)) + '  ' +
      c.red(padStart('−' + formatCount(h.deleted), deletedW)) + '  ' +
      padStart(formatCount(h.churn), churnW) + '  ' +
      padStart(h.share.toFixed(1) + '%', shareW);
    lines.push(row);
  }

  if (report.truncated) {
    lines.push(c.dim(
      `Showing top ${hot.length} of ${plural(report.files, 'file')} — raise --top to see more (0 = all).`
    ));
  }
  const binaryShown = hot.filter((h) => h.binary > 0).length;
  if (binaryShown > 0) {
    lines.push(c.dim('Binary file changes count as a commit with 0 added/deleted lines.'));
  }

  /* ---------- authors ---------- */
  lines.push('');
  lines.push(c.bold('Authors') + c.dim(' — ranked by commits'));

  const authors = report.authors;
  const aRankW = Math.max(1, maxLength(authors.map((a, i) => i + 1)));
  const aNameW = Math.max('Author'.length, maxLength(authors.map(authorLabel)));
  const aCommitsW = Math.max('Commits'.length, maxLength(authors.map((a) => formatCount(a.commits))));
  const aShareW = Math.max('Share'.length, maxLength(authors.map((a) => a.share.toFixed(1) + '%')));
  const aAddedW = Math.max('Added'.length, maxLength(authors.map((a) => '+' + formatCount(a.added))));
  const aDeletedW = Math.max('Deleted'.length, maxLength(authors.map((a) => '−' + formatCount(a.deleted))));

  const authorHeader = '  ' +
    padStart('#', aRankW) + '  ' +
    padEnd('Author', aNameW) + '  ' +
    padStart('Commits', aCommitsW) + '  ' +
    padStart('Share', aShareW) + '  ' +
    padStart('Added', aAddedW) + '  ' +
    padStart('Deleted', aDeletedW);
  lines.push(c.dim(authorHeader));

  authors.forEach((a, index) => {
    const row = '  ' +
      c.yellow(padStart(index + 1, aRankW)) + '  ' +
      padEnd(authorLabel(a), aNameW) + '  ' +
      padStart(formatCount(a.commits), aCommitsW) + '  ' +
      padStart(a.share.toFixed(1) + '%', aShareW) + '  ' +
      c.green(padStart('+' + formatCount(a.added), aAddedW)) + '  ' +
      c.red(padStart('−' + formatCount(a.deleted), aDeletedW));
    lines.push(row);
  });

  lines.push('');
  lines.push(c.dim('Source: git log --numstat · merges and empty commits skipped · renames counted as delete + add'));

  return lines.join('\n') + '\n';
}

export function renderJson(report) {
  return JSON.stringify(report, null, 2) + '\n';
}
