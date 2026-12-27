# CLI Reference

Complete reference for the `devkit` command-line interface (`@nocap-lab/devkit`). All commands require Node.js 20 or newer and run without mandatory AI services or API keys.

## Synopsis

```sh
devkit <command> [options]
```

## Global options

| Option | Alias | Description |
| --- | --- | --- |
| `--help` | `-h`, `help` | Print general usage, commands, options, and quick-start steps. |
| `--version` | `-v`, `version` | Print the installed version from `package.json` (for example, `devkit 0.1.0`). |
| `--interactive` | `-i`, `shell` | Launch an optional interactive DevKit session that stays open until you type `exit` or `quit`. |

Append `-h` or `--help` to any command to print its command-specific help and exit with code `0`.

## Command summary

| Command | Options | Interactive | Git | `gh` CLI | `devkit.config.mjs` |
| --- | --- | --- | --- | --- | --- |
| `init` | `--dry-run`, `--help` | No | No | No | Creates (never overwrites) |
| `prepare` | `--dry-run`, `--diff`, `--apply`, `--json`, `--pack <name>`, `--help` | Optional | Optional | No | Optional |
| `start` | `--json`, `--help` | Optional | Optional | Optional | Not used |
| `verify` | `--json`, `--sequential`, `--help` | No | No | No | Required |
| `audit` | `--json`, `--fix`, `--help` | Optional | No | No | Optional |
| `commit` | `--help` | Required | Required | No | Optional |
| `pr` | `--help` | Required | Required | Optional | Optional |
| `sync` | `--help` | No | Required | No | Optional |
| `shell` | `-i`, `--interactive`, `--help` | Required | Optional | Optional | Optional |

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success (including user-cancelled interactive flows that left state safe, and `--help` / `--version`). |
| `1` | Runtime error, failed verification check, missing config, invalid Git state, or failed external command. |
| `2` | Invalid CLI usage: unknown command, unknown option, invalid interactive input, or missing TTY for interactive-only commands. |

---

## `devkit init`

Create an editable `devkit.config.mjs` in the current working directory without modifying application code or `package.json`.

```sh
devkit init [--dry-run]
```

### Options

| Option | Description |
| --- | --- |
| `--dry-run` | Print the generated config to `stdout` without creating a file. |
| `-h`, `--help` | Print help for `init`. |

### Detection behavior

1. **Existing config:** If `devkit.config.mjs` already exists, `init` prints a notice and exits `0` without changing it.
2. **Package manager detection (in order):**
   - `package.json` `packageManager` field (supports `npm`, `pnpm`, `yarn`, `bun`; unsupported values fall back to `'auto'`).
   - Single lockfile (`package-lock.json` / `npm-shrinkwrap.json` → `npm`, `pnpm-lock.yaml` → `pnpm`, `yarn.lock` → `yarn`, `bun.lock` / `bun.lockb` → `bun`). Multiple lockfiles fall back to `'auto'`.
   - Default to `npm` if `package.json` exists with no lockfiles; otherwise `'auto'`.
3. **Check detection:** When `package.json` exists and the package manager is resolved, checks are generated for the first matching script in each group:
   - **Tests:** `test`
   - **TypeScript:** `typecheck`, `type-check`, `check:types`
   - **Lint:** `lint`
   - **Build:** `build`
   - **Project checks:** `check` *(only added when none of the groups above matched)*

### Errors

- Exits `1` if `package.json` contains invalid JSON or if writing `devkit.config.mjs` fails.
- Exits `2` if unknown options are supplied.

---

## `devkit prepare`

Inspect the repository and preview portable plain-Markdown skill templates under `.agents/skills/`. Existing files are never overwritten, and Git is never initialized automatically.

```sh
devkit prepare [--dry-run] [--diff] [--apply] [--json] [--pack <name>]
```

### Options

| Option | Description |
| --- | --- |
| `--dry-run` | Print detection results and the file plan without writing files. |
| `--diff` | Print unified diffs between locally modified (`skip-modified`) files and the current templates without writing files. |
| `--apply` | Write planned new files without an interactive confirmation prompt. |
| `--json` | Print detection results and the file plan as JSON (never writes files; includes `diff` fields when combined with `--diff`). |
| `--pack <name>` | Template pack to plan: `general`, `accessibility`, or `all` (default: `all`). |
| `-h`, `--help` | Print help for `prepare`. |

### Starter packs

| Pack | Files planned |
| --- | --- |
| `general` | `.agents/skills/repo-workflow/SKILL.md`, `.agents/skills/safe-changes/SKILL.md` |
| `accessibility` | `.agents/skills/accessibility-review/SKILL.md` |

Each `SKILL.md` file is plain Markdown readable without DevKit or an editor plugin and includes an **Environment boundaries** section stating what to skip and report when a capability is unavailable.

### Safety and non-Git folders

- **Preview-first:** Running non-interactively without `--apply` prints the plan and exits `0` without writing any files.
- **Skip existing files:** Files matching the current template are marked `skip-unchanged`; files with local edits are marked `skip-modified` and left untouched.
- **Outside Git:** DevKit never runs `git init` automatically. In an interactive terminal, it offers three explicit choices: prepare files without Git, initialize Git first (branch `main`), or cancel with no changes.

### Errors

- Exits `1` if an unknown `--pack` value is provided, if `git init` fails after confirmation, or if writing a file fails.
- Exits `2` if unknown options are supplied or `--pack` is missing a value.

---

## `devkit start`

Print a project briefing covering detected stack clues, package manager, scripts, Git status, upstream sync counts, and optional pull request status. In an interactive terminal inside a Git repository, it also offers to create and switch to a task branch.

```sh
devkit start [--json]
```

### Options

| Option | Description |
| --- | --- |
| `--json` | Print the briefing as JSON and skip interactive prompts. |
| `-h`, `--help` | Print help for `start`. |

### Stack clues detected

Checks `dependencies` and `devDependencies` in `package.json` for `react`, `vue`, `svelte`, `next`, `vite`, `astro`, `express`, `tailwindcss`, `typescript`, and `@types/node`, plus presence of `tsconfig.json`.

### Interactive branch menu

When `stdin` and `stdout` are both TTYs and `--json` is not set:

| Choice | Prefix / behavior |
| --- | --- |
| `1` | Feature (`feat/<slug>`) |
| `2` | Bug fix (`fix/<slug>`) |
| `3` | Maintenance / refactor (`chore/<slug>`) |
| `4` | Documentation (`docs/<slug>`) |
| `5` | Custom branch name |
| `6` | Cancel (no branch created) |

Branch names are validated with `git check-ref-format --branch` and checked against existing local branches before asking `[y/N]` confirmation. Uncommitted changes are warned about and preserved.

### JSON output schema (`--json`)

```json
{
  "project": {
    "name": "my-app",
    "packageManager": "npm",
    "stack": ["React", "Vite", "TypeScript"],
    "scripts": [{ "name": "test", "command": "node --test" }],
    "packageJsonFound": true
  },
  "git": {
    "available": true,
    "root": "/path/to/repo",
    "branch": "main",
    "clean": true,
    "changedFiles": 0,
    "upstream": "origin/main",
    "ahead": 0,
    "behind": 0,
    "note": null
  },
  "pullRequest": {
    "available": false,
    "reason": "GitHub CLI (gh) is not installed."
  }
}
```

When GitHub CLI (`gh`) is installed, authenticated, and finds a PR for the current branch, `pullRequest` contains `available: true`, `number`, `title`, `url`, `status`, `base`, `head`, and `mergeState`. When a folder is outside Git, `git` contains `{ available: false, reason }`.

---

## `devkit verify`

Run checks defined in `devkit.config.mjs` locally in the current project directory and environment.

```sh
devkit verify [--json] [--sequential]
```

### Options

| Option | Description |
| --- | --- |
| `--json` | Print machine-readable JSON output (`summary` and `checks`). On config errors, writes `{ "error": "<message>" }` to `stdout`. |
| `--sequential` | Run checks one at a time instead of in parallel (overrides `verify.parallel`). |
| `-h`, `--help` | Print help for `verify`. |

### Execution details

- **Concurrency:** Runs checks in parallel by default when `verify.parallel` is not `false` and `--sequential` is not passed.
- **Timeouts:** Defaults to `120000` ms (2 minutes) per check. Override globally with `verify.timeout` or per check with `check.timeout`. Timed-out checks receive `SIGTERM`, followed by `SIGKILL` after 2 seconds.
- **Output cap:** Captures up to `1 MB` per stream (`stdout` and `stderr`) for each check; sets `outputTruncated: true` when truncated.

### JSON output schema (`--json`)

```json
{
  "summary": {
    "total": 2,
    "passed": 2,
    "failed": 0,
    "durationMs": 412
  },
  "checks": [
    {
      "name": "Tests",
      "command": "npm test",
      "status": "passed",
      "exitCode": 0,
      "signal": null,
      "durationMs": 280,
      "stdout": "...",
      "stderr": "",
      "error": null,
      "outputTruncated": false
    }
  ]
}
```

`status` is one of `"passed"`, `"failed"`, or `"timeout"`. When `status` is `"failed"` or `"timeout"`, the check entry also includes a `docsUrl` string pointing to the matching [Error Reference](errors.md) section or handbook guide. If configuration loading fails under `--json`, stdout contains `{ "error": "...", "docsUrl": "..." }`. Exit code is `0` only when `summary.failed === 0`; otherwise `1`.

---

## `devkit audit`

Run the read-only Technical Debt Resolver v1 against the current project. It inventories manifests, scripts, configs, and environment variable **names only** (never values), traces relative imports, `tsconfig.json` / `jsconfig.json` path aliases, and declared dependencies, and prints evidence-based findings plus a prioritized remediation plan.

```bash
devkit audit [--json] [--fix]
```

### Options

| Flag | Effect |
| --- | --- |
| `--json` | Print the full audit report as machine-readable JSON (never writes files) |
| `--fix` | Preview safe deterministic fixes (starting with undocumented env key names in `.env.example`), ask `[y/N]` before writing, and run `devkit verify` automatically when `devkit.config.mjs` exists |
| `-h`, `--help` | Print `audit` help and exit `0` |

### Safety guarantees

- **Read-only by default:** Without `--fix`, `devkit audit` never edits, creates, deletes, or reorganizes files.
- **Preview & confirm (`--fix`):** Non-interactive runs (or `--fix --json`) print the proposed diff/plan and exit `0` without writing. Interactive runs require explicit `[y/N]` confirmation before applying edits, then run `devkit verify` automatically when configured.
- **Never leaks secrets:** Never prints or writes secret values from `.env` files — only extracts key names (appending `KEY=` lines with blank values), ignores standard runtime/Vite built-in flags (`NODE_ENV`, `import.meta.env.{PROD,DEV,MODE,SSR,BASE_URL}`), and warns if a non-example `.env` file is missing from `.gitignore`.
- Respects default exclusions (`node_modules`, `.git`, `dist`, `build`, `_site`, `.next`, `coverage`, caches) and basic `.gitignore` rules, and skips symlinks.
- Static tracing does not evaluate runtime expressions or virtual bundler modules; uncertain findings are labeled `needs-review` rather than asserted as defects.

### Findings schema

Each finding includes `id`, `severity` (`blocker`, `high-risk`, `maintenance`, `cleanup`, `needs-context`), `confidence` (`confirmed`, `likely`, `needs-review`), `title`, `what`, `why`, `evidence` (`{ file, line, detail }[]`), `nextStep`, and `docsUrl`.

Top-level JSON output (`--json`):

```json
{
  "mode": "read-only",
  "inventory": { "root": "...", "filesScanned": 0, "sourceFiles": 0, "packageManager": "npm", "scripts": [], "configFiles": [], "envKeys": { "documented": [], "referencedInCode": [] } },
  "trace": { "importsTraced": 0, "dynamicImports": 0, "brokenRelativeImports": 0, "brokenAliasImports": 0, "declaredDependencies": 0, "unlistedImports": 0, "unreferencedCandidates": 0, "tsconfig": null },
  "summary": { "total": 0, "bySeverity": { "blocker": 0, "high-risk": 0, "maintenance": 0, "cleanup": 0, "needs-context": 0 } },
  "findings": [],
  "plan": [],
  "limits": []
}
```

When `--fix --json` is passed, `mode` is `"fix-preview"` and `fixes` lists the proposed fix items (`applied: false`, `diff`, `filePath`, `summary`) without modifying disk.

Exit code is `0` when the audit (and any confirmed `--fix` + `devkit verify` run) completes cleanly, `1` on runtime failure or if post-fix `devkit verify` checks fail, and `2` on unknown options.

---

## `devkit commit`

Interactive workflow to inspect changed files, choose what to stage, build a conventional commit message, preview it, and commit only after confirmation.

```sh
devkit commit
```

### Requirements

- Must run in an interactive TTY (`stdin.isTTY && stdout.isTTY`); otherwise exits `2`.
- Must run inside a Git repository on a named branch (detached HEAD exits `1`).
- Clean working trees print a message and exit `0` without prompting.
- Reads `baseBranch` (default `'main'`) and `commits.scopes` from `devkit.config.mjs` when present; continues safely without a config file.

### Staging options

| Choice | Behavior |
| --- | --- |
| `1` | Stage all changed files (`git add -A`). |
| `2` | Stage specific comma-separated file paths (`git add -- <paths>`). Paths containing commas are not supported. |
| `3` | Commit already-staged changes only *(shown only when at least one path is already staged)*. |
| `4` | Cancel without staging or committing. |

### Commit types and validation

Built-in choices `1`–`9`: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`, `style`, `revert`. Choice `10` prompts for a custom type matching `^[a-z][a-z0-9-]*$`.

- **Scope:** Optional. If exactly one file is staged and matches a prefix in `commits.scopes`, the longest matching prefix is suggested. Must match `^[a-z0-9][a-z0-9-]*$`.
- **Description:** Required non-empty string.
- **Format:** `<type>(<scope>): <description>` (or `<type>: <description>` without scope).
- **Safety:** Declining confirmation leaves already-staged changes staged and unstaged files untouched. Warns if committing directly on `baseBranch`.

---

## `devkit pr`

Interactive workflow to inspect the current branch, prepare a pull request using a built-in template, and optionally push and create the PR after explicit confirmation.

```sh
devkit pr
```

### Requirements and preflight checks

- Must run in an interactive TTY; otherwise exits `2`.
- Requires a Git repository, named branch, and an `origin` remote.
- Refuses to run on the base branch (`baseBranch` in `devkit.config.mjs`, default `'main'`).
- If GitHub CLI (`gh`) is installed and authenticated, checks for an existing PR first and displays it instead of creating a duplicate (with prompts to view checks and open in browser).
- Refuses to push uncommitted changes.
- Requires at least 1 commit ahead of `origin/<base>` (or local `<base>` if no remote base ref exists).

### Built-in templates

| Choice | Template file | Purpose |
| --- | --- | --- |
| `1` | `templates/pull-requests/feature.md` | Feature or improvement |
| `2` | `templates/pull-requests/bugfix.md` | Bug fix |
| `3` | `templates/pull-requests/maintenance.md` | Maintenance or refactor |
| `4` | `templates/pull-requests/docs.md` | Documentation |
| `0` | — | Cancel |

DevKit suggests the latest commit subject as the PR title, lets you keep (`K`), edit (`e`, terminated by a line containing `.`), or cancel (`c`) the template body, and asks whether to open the PR as a draft.

### With vs. without GitHub CLI

- **With authenticated `gh`:** Prompts `Push this branch and create the PR? [y/N]`, pushes the branch, and runs `gh pr create` (with `--draft` if selected).
- **Without `gh`:** Prompts `Would you like DevKit to push this branch with Git? [y/N]`, then prints the GitHub compare URL so you can open the PR manually with the prepared title and description.

DevKit never merges a pull request automatically.

---

## `devkit sync`

Fetch `origin` and safely fast-forward the local base branch after a merge, while preserving task branches.

```sh
devkit sync
```

### Preflight checks and behavior

1. Requires a Git repository on a named branch, a clean working tree (no modified or untracked files), and an `origin` remote.
2. Reads `baseBranch` from `devkit.config.mjs` (default `'main'`) and validates it with `git check-ref-format --branch`.
3. Runs `git fetch origin` and verifies `origin/<base>` exists.
4. If the local base branch does not exist, creates a local tracking branch (`git switch --track -c <base> origin/<base>`).
5. Otherwise switches to `<base>` and runs `git pull --ff-only origin <base>`.

If fast-forwarding fails because histories diverged, `sync` exits `1` without resetting, stashing, merging, or deleting any commits or branches.

---

## `devkit shell`

Optional interactive DevKit session that keeps running across commands until you type `exit` (or `quit`). Useful when running multiple DevKit workflows in sequence (`start`, `verify`, `audit --fix`, `prepare`, `commit`, `pr`, `sync`) without re-invoking the binary each time.

```sh
devkit shell
devkit -i
devkit --interactive
```

### Session behavior

- Requires an interactive TTY (`stdin.isTTY && stdout.isTTY`); otherwise exits `2`.
- Accepts any DevKit command with flags (with or without a leading `devkit ` prefix) or numbered shortcuts `1`–`9`.
- Subcommand failures or non-zero exit codes print their status and keep the session open.
- Built-in session commands: `help` (`?`), `clear`, and `exit` (`quit`, `q`).

---

## Programmatic module exports

DevKit is designed as a CLI first, but its internal command modules can also be imported in Node.js 20+ (used by the test suite and automation):

| Module | Export | Options |
| --- | --- | --- |
| `src/cli.js` | `runCli(args)` | `string[]` CLI argument list. Returns exit code `number`. |
| `src/lib/config.js` | `loadConfig(cwd)` | Loads and validates `devkit.config.mjs`. Returns normalized config object. |
| `src/lib/docs.js` | `DOC_LINKS`, `docsUrl(key)`, `formatDocHint(key)`, `docKeyForCheckFailure(result)` | Resolves canonical Error Reference and handbook URLs (respects `DEVKIT_DOCS_URL`). |
| `src/commands/init.js` | `runInit(options)` | `{ cwd, dryRun, stdout }` |
| `src/commands/prepare.js` | `runPrepare(options)` | `{ cwd, dryRun, diff, apply, json, pack, interactive, stdin, stdout, stderr }` |
| `src/commands/start.js` | `runStart(options)` | `{ cwd, json, interactive, stdin, stdout, stderr }` |
| `src/commands/verify.js` | `runVerify(options)` | `{ cwd, json, sequential, stdout, stderr }` |
| `src/commands/audit.js` | `runAudit(options)` | `{ cwd, json, fix, maxFiles, interactive, stdin, stdout, stderr }` |
| `src/commands/commit.js` | `runCommit(options)` | `{ cwd, interactive, stdin, stdout, stderr }` |
| `src/commands/pr.js` | `runPr(options)` | `{ cwd, interactive, stdin, stdout, stderr, commandRunner }` |
| `src/commands/sync.js` | `runSync(options)` | `{ cwd, stdout, stderr, commandRunner }` |
| `src/commands/shell.js` | `runShell(options)` | `{ cwd, interactive, stdin, stdout, stderr, commandRunner }` |

See [Configuration Reference](config.md) for all `devkit.config.mjs` options and [Error Reference](errors.md) for direct troubleshooting anchors.
