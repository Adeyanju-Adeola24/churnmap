import { analyzeRepository } from './git.js';
import { renderTable, renderJson } from './format.js';
import { VERSION } from './version.js';

export function usage() {
  return `churnmap ${VERSION} — find a git repository's change hotspots.

Usage:
  churnmap [options] [repo]

Options:
  --since <date>           Only count commits since this date (any git date:
                           "2.weeks", "yesterday", "2026-01-01").
  --top <n>                Show the top n hotspots (default: 10, 0 = all).
  --format <table|json>    Output format (default: table).
  --no-color               Disable ANSI colour in table output.
  --help, -h               Show this help.
  --version                Show the version.

What it does:
  Reads \`git log --numstat\` for the repository (default: the current
  directory) and summarises where change concentrates: per-file commit
  count and added/deleted lines, the top hotspots ranked by lines changed
  (added + deleted), and each author's share of commits. Read-only — it
  never touches the working tree. Merge commits, empty commits and commits
  with no file changes are skipped; renames are counted as a delete plus
  an add.

Exit codes:
  0  report printed (even if no commits matched)
  2  usage, git or repository error

Examples:
  churnmap
  churnmap ~/code/my-app --top 15
  churnmap . --since 2.weeks --format json
  churnmap . --since 2026-01-01 --top 5 --no-color
`;
}

function parseTop(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!/^\d+$/.test(text)) {
    throw new Error(`invalid --top value "${raw}" — use a whole number of 0 or more (0 = all)`);
  }
  const n = Number(text);
  if (!Number.isSafeInteger(n)) {
    throw new Error(`invalid --top value "${raw}" — too large`);
  }
  return n;
}

function parseSince(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) {
    throw new Error('--since needs a non-empty date like 2.weeks or 2026-01-01');
  }
  return text;
}

/**
 * Parse argv into options without touching the filesystem or git.
 * Returns { help, version, repo, since, top, format, color }.
 * Throws Error for bad usage.
 */
export function parseArgs(argv) {
  const opts = {
    help: false,
    version: false,
    repo: '.',
    since: null,
    top: 10,
    format: 'table',
    color: undefined
  };
  const positionals = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--version') {
      opts.version = true;
    } else if (arg === '--no-color') {
      opts.color = false;
    } else if (arg === '--color') {
      opts.color = true;
    } else if (arg === '--since') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new Error('--since needs a date like 2.weeks or 2026-01-01');
      }
      opts.since = parseSince(value);
      i += 1;
    } else if (arg.startsWith('--since=')) {
      opts.since = parseSince(arg.slice('--since='.length));
    } else if (arg === '--top') {
      const value = argv[i + 1];
      if (value === undefined) throw new Error('--top needs a whole number like 10 (0 = all)');
      opts.top = parseTop(value);
      i += 1;
    } else if (arg.startsWith('--top=')) {
      opts.top = parseTop(arg.slice('--top='.length));
    } else if (arg === '--format') {
      const value = argv[i + 1];
      if (value === undefined) throw new Error('--format needs "table" or "json"');
      opts.format = value;
      i += 1;
    } else if (arg.startsWith('--format=')) {
      opts.format = arg.slice('--format='.length);
    } else if (arg === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    } else if (arg.startsWith('-') && arg !== '-') {
      throw new Error(`unknown option "${arg}" — run churnmap --help`);
    } else {
      positionals.push(arg);
    }
  }

  if (!['table', 'json'].includes(opts.format)) {
    throw new Error(`unknown format "${opts.format}" — use table or json`);
  }
  if (positionals.length > 1) {
    throw new Error(`expected one repository path, got ${positionals.length} — churnmap analyses one repository at a time`);
  }
  if (positionals.length === 1) opts.repo = positionals[0];

  return opts;
}

/** Run the CLI. Returns the process exit code (0 ok, 2 error). */
export function run(argv, io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;

  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    stderr.write('churnmap: ' + err.message + '\n');
    return 2;
  }

  if (opts.help) {
    stdout.write(usage());
    return 0;
  }
  if (opts.version) {
    stdout.write(VERSION + '\n');
    return 0;
  }

  let report;
  try {
    report = analyzeRepository(opts.repo, { since: opts.since, top: opts.top });
  } catch (err) {
    stderr.write('churnmap: ' + (err && err.message ? err.message : String(err)) + '\n');
    return 2;
  }

  let color = opts.color;
  if (color === undefined) {
    color = Boolean(stdout.isTTY) && !process.env.NO_COLOR;
  }

  const output = opts.format === 'json'
    ? renderJson(report)
    : renderTable(report, { color });
  stdout.write(output);
  return 0;
}
