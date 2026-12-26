# churnmap

A zero-dependency Node.js CLI that summarises a git repository's change hotspots from `git log --numstat`. It reports per-file commit counts and added/deleted lines, ranks the top hotspots by churn, and shows each author's share of commits and lines changed.

**Live docs:** https://adeyanju-adeola24.github.io/churnmap/

Read-only: it only runs `git log` and never touches the working tree.

## Requirements

Node.js 20 or newer and `git` on your PATH. No npm install needed — zero dependencies.

## Run it

```bash
# straight from this repo
node bin/churnmap.js ~/code/my-app

# or install the command globally from a clone
npm install -g .
churnmap ~/code/my-app
```

## Usage

```
churnmap [options] [repo]

Options:
  --since <date>           Only count commits since this date (any git date:
                           "2.weeks", "yesterday", "2026-01-01").
  --top <n>                Show the top n hotspots (default: 10, 0 = all).
  --format <table|json>    Output format (default: table).
  --no-color               Disable ANSI colour in table output.
  --help, -h               Show this help.
  --version                Show the version.
```

`repo` defaults to the current directory. Exit code `0` means the report was printed (even when no commits matched); exit code `2` means a usage, git or repository error.

## Sample output

Running against this project's history (`node bin/churnmap.js ~/code/my-app --since 2026-12-01 --top 5 --no-color`):

```
churnmap · ~/code/my-app
48 commits · 112 files · +29,751 −976 · 30,727 lines changed · since 2026-12-01

Change hotspots — ranked by lines changed (added + deleted)
  #  File                                       Commits   Added  Deleted  Churn  Share
  1  AGENT_BRIEF.md                                  24  +1,773     −768  2,541   8.3%
  2  projects/2026-12-17-schemascope/script.js        1  +1,931       −0  1,931   6.3%
  3  projects/2026-12-23-posbook/script.js            1  +1,358       −0  1,358   4.4%
  4  projects/2026-12-13-apidocs/script.js            1  +1,237       −0  1,237   4.0%
  5  projects/2026-12-09-spendscope/script.js         1  +1,122       −0  1,122   3.7%
Showing top 5 of 112 files — raise --top to see more (0 = all).

Authors — ranked by commits
  #  Author                                                                  Commits   Share    Added  Deleted
  1  Adeyanju Adeola <168910717+Adeyanju-Adeola24@users.noreply.github.com>       48  100.0%  +29,751     −976

Source: git log --numstat · merges and empty commits skipped · renames counted as delete + add
```

JSON output (`--format json`) includes `repo`, `since`, `top`, `commits`, `files`, `totals`, `hotspots` (rank, path, commits, added, deleted, churn, binary, share, commitShare), `authors` (name, email, commits, share, added, deleted) and `truncated`.

## How it counts

- **Read-only** — only invokes `git log`; never modifies the working tree.
- **Skips merge commits and empty commits** — commits with no file changes do not inflate any count.
- **Per-file totals** — each numstat row adds one commit count and its added/deleted lines for that path.
- **Hotspots** are ranked by churn (added + deleted), then commits, then path. `share` is a percentage of total churn, rounded to one decimal. `truncated` is true when `--top` hides files.
- **Binary files** count as a change with zero line churn and are flagged per file.
- **Renames** are counted as a delete plus an add, as git's `--numstat` reports them.
- **Authors** aggregate by lower-cased email — the same name with different emails stays separate, and rows without an email aggregate by name.
- **`--since`** is passed straight to `git log`, so any date git accepts works (`2.weeks`, `yesterday`, `2026-01-01`).

## Project layout

```
bin/churnmap.js   executable entry point
src/cli.js        argument parsing and run loop
src/git.js        runs git log --numstat and validates the repository
src/parse.js      parses NUL-delimited numstat output (paths with tabs/newlines)
src/analyze.js    per-file, hotspot and author aggregation
src/format.js     table and JSON renderers, colours, number formatting
src/version.js    version string
test/             node:test suite (65 tests, real fixture git repos)
docs/index.html   static landing page for GitHub Pages
```

## Tests

```bash
npm test
```

65 checks across `test/parse.test.js`, `test/analyze.test.js`, `test/format.test.js` and `test/cli.test.js`, including real temporary git repositories and the installed executable:

- NUL-delimited numstat parsing, paths with tabs and newlines, binary entries, malformed lines
- hotspots ranking and ties, `--top` truncation, empty history, binary-only history, share rounding
- author aggregation by email and by name, table and JSON rendering, singular/plural wording
- argument parsing, bad usage messages, `--help`, `--version`, colour only on a TTY without `NO_COLOR`
- end-to-end CLI runs against fixture git repos: commits, additions, deletions, `--since`, `--top`, JSON output, exit codes

## License

MIT — see [LICENSE](LICENSE).
