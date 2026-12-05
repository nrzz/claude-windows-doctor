# Changelog

All notable changes to claude-windows-doctor are written here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.7.3] - 2026-12-05

- The debug line of Claude Code for a `CLAUDE_CODE_GIT_BASH_PATH` it does not take changed at 2.1.333, and so did what is taken. Up to 2.1.332 a value whose file is named `bash.exe`, `sh.exe`, `bash` or `sh` was looked up as written, a relative path from the project folder: `bin\bash.exe`, `.\bin\bash.exe`, `bin/bash.exe`, a bare `bash.exe`, `..\x\bash.exe` and the drive-relative `C:bash.exe`, each with its file in the project folder, were used (the binary printed `Using bash path:` with the value as written). From 2.1.333 the value must first pass `path.win32.isAbsolute`: those six are refused whether or not the file is there, and the debug line for a name that is right reads `... not found, or not a fixed absolute path; falling back to auto-detection` where it read `... not found; falling back to auto-detection` (the line for `git-bash.exe` and the like, `is not a bash/sh binary`, did not change). Found by putting twelve spellings (six that were taken on every version, six relative ones) to Claude Code 2.1.332, 2.1.333 and 2.1.337 installed side by side, through the harness of the e2e tests (fake API on 127.0.0.1, a throwaway home), and by reading the code of the binaries: 2.1.333 adds `isAbsolute` to the condition, and there is no `..` rule on Windows, so an absolute path with `..` in it, a path with no drive, a UNC path and a `\\?\` path are taken on all three. The e2e on windows-latest (5 December, Claude Code 2.1.337) was red on the words in tests 22 and 26.
- The prediction follows it: `checkBashValue` and `predictShell` take the version of the Claude Code (`check` reads it from the one that runs first, `check --live` from the binary; with none they assume 2.1.333 or later) and look a relative value up from the project folder only for a version before 2.1.333. The finding `git-bash-path-ignored` says "it is not an absolute path" with the version in its hint, the `explain` page says both readings and both debug lines by version, and the README says them. The table of cases has six more rows (five relative spellings with an answer for Claude Code before 2.1.333, one absolute path with `..`), 135 in all; `test/e2e-shell.test.mjs` has a test of its own that puts twelve spellings to the binary (the UNC one only where the administrative share of the drive is reachable), and expects the words of the debug line by the version it runs.
- Claude Code 2.1.336 added a warning to `claude plugin validate`: claude.ai refuses a plugin with files in its `bin/` folder, where this plugin's command is. Claude Code still loads the plugin and `validate` still passes, now with that warning; `--strict`, which treats a warning as an error, fails on it. The real-binary check and the README say so from 2.1.336 and keep the old answer for 2.1.335 and earlier (found with side-by-side installs of 2.1.333 to 2.1.337). Nothing in the tool changed.
- 210 automated tests (217 with the 7 helper files), two more than in 1.7.2.

## [1.7.2] - 2026-11-19

- The real-binary check of the skill's hand-off follows Claude Code 2.1.318: a skill whose command is not allowed still ends the turn with no request to the model and `num_turns` 0, but the result is no longer empty. It names the skill's command line and the part of it that needs approval (`Shell command permission check failed for pattern ...`). Side-by-side installs of 2.1.316 to 2.1.328 put the change at 2.1.318; the weekly run had been red on Windows since 9 November (2.1.319). The check now holds 2.1.302 to 2.1.317 to an empty result and 2.1.318 and later to that sentence, and the README records it. The tool itself is unchanged.

## [1.7.1] - 2026-10-28

- `check --live`: the fake API reads each request as UTF-8 across its chunks, so a character that a chunk boundary splits in two, such as an em dash of Claude Code's system prompt, is recorded whole instead of as replacement characters. No verdict depended on it: the check reads only the tool names of the request, and finds the request by an ASCII word of its own prompt. The tests' copy of the fake API had the same fix in fe464e7.
- A test sends the fake API a request in two chunks cut inside an em dash. The README's test count is the runner's: 208 automated tests (215 with the 7 helper files), 180 passing on Windows and 172 on Linux and macOS without a binary.

## [1.7.0] - 2026-10-28

- `check` reads the project's ignore list from `.claude/windows-doctor.json` (`{ "ignore": ["<id>", ...] }`) in the project folder (`--project <dir>`, the current folder by default). The ids from the file and from `--ignore` are joined without duplicates and left out of the report, counts and exit code. The text report shows where each came from (`Ignored: autocrlf, user-env-differs (.claude\windows-doctor.json), long-paths (--ignore).`); JSON adds `ignoreFile: "<path>"` when a file was read. A missing file is not an error; a file that is not JSON, whose `ignore` is not a list of strings, or that contains an unknown finding id is a usage error (exit 2).
- Contributed by [@yoreva-01](https://github.com/yoreva-01) in [#16](https://github.com/nrzz/claude-windows-doctor/pull/16), for the good first issue [#15](https://github.com/nrzz/claude-windows-doctor/issues/15).
- The README's test count is the runner's again: 207 automated tests (214 with the 7 helper files), 179 passing on Windows and 171 on Linux and macOS without a binary. It had said 206 since 1.6.0, before the pull request's new test.

## [1.6.0] - 2026-10-19

- `check --ignore <id,...>` leaves the named findings out of the report, the exit code and the JSON (`ignored: [...]`). Finding ids are comma-separated and case-insensitive, with surrounding whitespace ignored. When an unknown id is given, it exits 2 with a suggestion when close to an existing finding id. Giving `--ignore` more than once or with an empty list is a usage error (exit 2).
- Contributed by [@yoreva-01](https://github.com/yoreva-01) in [#14](https://github.com/nrzz/claude-windows-doctor/pull/14), for the good first issue [#13](https://github.com/nrzz/claude-windows-doctor/issues/13).
- The README's test count is the runner's again: 206 automated tests (213 with the 7 helper files), 178 passing on Windows and 170 on Linux and macOS without a binary. It had said 199 since 1.0.0 while the releases since added tests.

## [1.5.0] - 2026-10-19

- `check --markdown --max <n>` sets how many errors and warnings the short report holds (12 without it, the skill's cap; 1 or more): `--max 3` prints three and says how many more there are, `--max 40` prints up to 40. `--max` without `--markdown` is a usage error (`--max goes with --markdown`), and anything but a whole number of 1 or more is refused with `--max needs a whole number, 1 or more` (exit 2). The skill is unchanged.
- Contributed by [@yoreva-01](https://github.com/yoreva-01) in [#12](https://github.com/nrzz/claude-windows-doctor/pull/12), for the good first issue [#11](https://github.com/nrzz/claude-windows-doctor/issues/11).

## [1.4.0] - 2026-10-19

- `explain <id> --markdown` prints a finding page as Markdown: a `## <id>: <title>` heading, the paragraph, "What Claude Code does" with each line's mark as `*(verified)*`, `*(documented)*` or `*(not verified)*`, the fix, and the issue threads as links (or `**The issue threads:** none found for this`). `explain --list --markdown`, with or without a part, prints the list as a `| id | title |` table. `--markdown` with `--json` is a usage error (exit 2); an unknown id or an ambiguous part is refused in text as before.
- Contributed by [@yoreva-01](https://github.com/yoreva-01) in [#10](https://github.com/nrzz/claude-windows-doctor/pull/10), for the good first issue [#9](https://github.com/nrzz/claude-windows-doctor/issues/9).

## [1.3.0] - 2026-10-19

- `explain --list <part>` prints the finding ids that contain the part, with their titles, in page order, in any case and with surrounding whitespace ignored (`explain --list git-bash` prints the four); `--json` gives the same document as `explain --list --json`, filtered. A part that no id contains exits 1 with `no finding id contains "<part>"` and, in JSON, every id and the nearest ids. `explain --list` with a part was a usage error before.
- Contributed by [@yoreva-01](https://github.com/yoreva-01) in [#8](https://github.com/nrzz/claude-windows-doctor/pull/8), for the good first issue [#7](https://github.com/nrzz/claude-windows-doctor/issues/7).

## [1.2.1] - 2026-10-18

- `explain` tells an ambiguous part from an unknown id: a part that several ids contain is refused with every id that contains it, in page order (`explain git-bash` names the four and says "Give one of them"), in text and in JSON (`ids` holds those ids and `near` is empty); an unknown id keeps its message with the nearest ids. Both exit 1.
- Contributed by [@Plastic-time](https://github.com/Plastic-time) in [#6](https://github.com/nrzz/claude-windows-doctor/pull/6), for the good first issue [#5](https://github.com/nrzz/claude-windows-doctor/issues/5).

## [1.2.0] - 2026-10-18

- `explain` takes a part of a finding id when exactly one id contains it: `explain long` prints `long-paths`, `explain distro` prints `wsl-no-distro`. A whole id still wins, and a part that several ids contain is refused like an unknown id, with the nearest ids (`explain git-bash` names the four). `--json` is unchanged: the page's `id` is the full id.
- Contributed by [@Doomguy-BFG9000](https://github.com/Doomguy-BFG9000) in [#4](https://github.com/nrzz/claude-windows-doctor/pull/4), for the good first issue [#3](https://github.com/nrzz/claude-windows-doctor/issues/3).

## [1.1.0] - 2026-10-17

- `explain --list` prints every finding id with its title, in the order of the pages, the id padded to the longest; `--json` gives `{ ok, findings: [ { id, title } ] }`. `explain` with neither an id nor `--list` is still a usage error (exit 2), and `--list` together with an id is one too.
- Contributed by [@Doomguy-BFG9000](https://github.com/Doomguy-BFG9000) in [#2](https://github.com/nrzz/claude-windows-doctor/pull/2), the first outside pull request, for the good first issue [#1](https://github.com/nrzz/claude-windows-doctor/issues/1).
- The real-binary check of the skill's hand-off accepts what Claude Code 2.1.302 does: a skill whose command is not allowed ends the turn with no request to the model, an empty result and `num_turns` 0, where 2.1.301 and earlier handed the model the command line as "run this first". The README records it.

## [1.0.0] - 2026-10-16

- First release. A CLI and a Claude Code plugin with one user-only skill, `/windows-doctor:check`.
- `check` says, on Windows, which shell tools Claude Code gives the model and why: the three places Claude Code looks for Git Bash in its order and what each answered, `CLAUDE_CODE_GIT_BASH_PATH`, `CLAUDE_CODE_USE_POWERSHELL_TOOL`, the whole-tool deny rules and `defaultShell` (which changes nothing in the model's tools), and the edition of PowerShell the tool runs. It lists every `claude` on PATH and in the places the installers use (the native installer, npm, WinGet, the desktop app's bundles, an editor's extension) with its version and which one a terminal runs first, and finds the setup problems behind common Windows issues: Node and npm, long paths, `core.autocrlf`, the PowerShell execution policy, the console code page, a stale `.git\index.lock`, `CLAUDE_*` and `ANTHROPIC_*` variables that are in the user environment and not in the terminal (or the other way round), and WSL. Inside a WSL distribution it checks the WSL side. On Linux and macOS it says there is nothing to check and exits 0. 27 findings, each with an id, a severity, what Claude Code does about it, and a fix.
- `check --live` proves the answer with the real `claude`: it starts the binary against a fake Messages API on 127.0.0.1 in a throwaway folder, reads the tools of the first request and the `bash.exe` the binary says it took, and compares them with the prediction. No token is spent.
- `check --markdown` is the short report of the skill: at most 12 findings, 500 characters a line, 16 lines; it always exits 0, because Claude Code drops a skill whose command fails.
- `fix --git-bash` sets `CLAUDE_CODE_GIT_BASH_PATH` in the Windows user environment for a Git Bash that Claude Code does not find, after recording what was there, and `undo` puts it back. Both take `--dry-run` and refuse off Windows. They change that one value and nothing else.
- `explain <finding-id>` prints what a finding means, what Claude Code does in that case (each line marked verified, documented or not verified), the fix and the issue threads.
- What Claude Code does is what the real binary did: `test/shell-table.mjs` holds 129 cases (fake Git trees, PATH orders, spellings of the two variables, settings files, deny rules, `defaultShell`) that were put to Claude Code 2.1.295 and 2.1.299 on Windows 11 and, in CI, to the newest release (2.1.301) on `windows-latest`, and the same table is held against the prediction on a pretend Windows machine on every system. Git Bash is looked for in `CLAUDE_CODE_GIT_BASH_PATH`, then `C:\Program Files\Git` and `C:\Program Files (x86)\Git`, then two folders up from the first `git.exe` that `where.exe` prints; a variable that points at a missing file is ignored and the search goes on.
- Zero tokens for the tool. The skill is user-only, adds nothing to a request that does not use it, and hands the model a report of at most 12 findings.

[1.7.3]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.7.3
[1.7.2]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.7.2
[1.7.1]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.7.1
[1.7.0]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.7.0
[1.6.0]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.6.0
[1.5.0]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.5.0
[1.4.0]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.4.0
[1.3.0]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.3.0
[1.2.1]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.2.1
[1.2.0]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.2.0
[1.1.0]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.1.0
[1.0.0]: https://github.com/nrzz/claude-windows-doctor/releases/tag/v1.0.0

[Unreleased]: https://github.com/nrzz/claude-windows-doctor/compare/v1.7.3...HEAD
