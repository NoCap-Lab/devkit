# Error Reference

When a `devkit` command fails, it prints a direct link pointing to a section on this page or to the relevant handbook guide. Every link works both on GitHub Pages and inside `docs/`.

If your team hosts a mirror or local preview of this handbook, set the `DEVKIT_DOCS_URL` environment variable (for example `DEVKIT_DOCS_URL=http://localhost:3000`) to redirect those links.

## Quick index

| Area | Error / situation |
| --- | --- |
| CLI usage | [Unknown command](#unknown-command) · [Unknown option](#unknown-option) · [Interactive terminal required](#non-interactive-terminal) |
| Configuration | [Missing config](#missing-config) · [Invalid config](#invalid-config) · [Invalid `package.json`](#invalid-packagejson) · [Could not create config](#config-create-failed) |
| Verification | [Check failed](#check-failed) · [Check timed out](#check-timed-out) · [Could not start check command](#spawn-error) |
| Git & branches | [Not a Git repository](#not-a-git-repository) · [Detached HEAD](#detached-head) · [Dirty working tree](#dirty-working-tree) · [Invalid branch name](#invalid-branch-name) · [Branch already exists](#branch-already-exists) |
| Pull requests & sync | [On base branch](#on-base-branch) · [No commits ahead](#no-commits-ahead) · [No origin remote](#no-origin-remote) · [Invalid base branch](#invalid-base-branch) · [Remote base missing](#remote-base-missing) · [Fetch failed](#fetch-failed) · [Fast-forward failed](#fast-forward-failed) · [Commit failed](#commit-failed) · [Push failed](#push-failed) · [GitHub CLI unavailable](#github-cli-unavailable) |

---

## CLI usage

### Unknown command

**What it means:** The first argument passed to `devkit` does not match a built-in command (`init`, `start`, `verify`, `commit`, `pr`, `sync`).

**How to fix it:**

1. Run `devkit --help` to see all available commands.
2. Check for typos or make sure you are running the version of `@nocap-lab/devkit` you expect (`devkit --version`).

See also: [CLI Reference](cli.md).

### Unknown option

**What it means:** A flag you passed is not supported by that specific command.

**How to fix it:**

1. Run `devkit <command> --help` to list valid options for that command.
2. Remove or replace the unrecognized flag and run the command again.

See also: [CLI Reference](cli.md#command-summary).

### Non-interactive terminal

**What it means:** Commands like `devkit commit` and `devkit pr` ask you to review changes and explicitly confirm actions, so they require an interactive terminal (TTY). They refuse to run inside piped scripts or CI jobs.

**How to fix it:**

1. Run the command directly from your terminal instead of piping input or running it through a non-interactive runner.
2. For automation or CI, use non-interactive flags like `devkit start --json` or `devkit verify --json`.

See also: [Safety & Control](../SAFETY.md).

---

## Configuration and setup

### Missing config

**What it means:** `devkit verify` looked for `devkit.config.mjs` in the current directory and did not find it.

**How to fix it:**

1. Make sure you are in the project root folder (where `package.json` lives).
2. Preview a config safely with `devkit init --dry-run`.
3. Create it with `devkit init`.

See also: [Create your first verification config](../tutorials/first-verification-config.md).

### Invalid config

**What it means:** `devkit.config.mjs` exists, but it failed validation—for example, it does not export a default object, `checks` is not an array, or a check is missing a non-empty `name` or `command` string.

**How to fix it:**

1. Confirm the file uses `export default { checks: [ ... ] }`.
2. Verify every entry inside `checks` has both `name` and `command` as non-empty strings.
3. Re-run `devkit verify --sequential` after fixing the file.

See also: [Configuration Reference](config.md).

### Invalid package.json

**What it means:** `devkit init` could not read `package.json` or encountered invalid JSON while trying to detect project scripts.

**How to fix it:**

1. Run `devkit init` from your project root folder, or create `devkit.config.mjs` manually using the [Configuration Reference](config.md).
2. Check for trailing commas, missing quotes, or unclosed braces in `package.json`. You can verify syntax with:

   ```bash
   node -e "JSON.parse(require('fs').readFileSync('package.json','utf8')); console.log('OK')"
   ```

See also: [Dependency and package-manager problems](../handbook/dependencies.md).

### Config create failed

**What it means:** `devkit init` could not write `devkit.config.mjs` to disk (often due to folder permissions, a read-only filesystem, or an existing directory with that name).

**How to fix it:**

1. Confirm you have write permission in the current folder.
2. Check whether `devkit.config.mjs` already exists or is locked by another process.
3. Run `devkit init --dry-run` to print the config, then save it manually once permissions are fixed.

---

## Verification checks

### Check failed

**What it means:** A command listed inside `devkit.config.mjs` exited with a non-zero status code. DevKit stopped reporting it as passed because the underlying tool reported an error.

**How to fix it:**

1. Read the **first** clear error message printed above the summary (not just the final line).
2. Identify whether the failure came from tests, linting, type checking, a build tool, or a missing package.
3. Fix the focused issue and run `devkit verify` again (or run that single check command directly while iterating).

See also:

- [Understanding errors](../handbook/understanding-errors.md)
- [Running and understanding tests](../handbook/running-tests.md)
- [Understanding build errors](../handbook/build-errors.md)
- [TypeScript errors in plain language](../handbook/typescript-errors.md)

### Check timed out

**What it means:** A check ran longer than its timeout (default `120000` ms / 2 minutes) and DevKit terminated it so the command would not hang forever.

**How to fix it:**

1. Make sure the configured command exits on its own instead of starting a watch mode (for example, use `vitest run` instead of `vitest`).
2. Run `devkit verify --sequential` to see if parallel checks are competing for CPU or memory.
3. If the check legitimately needs more time, increase `verify.timeout` (or the per-check `timeout` in milliseconds) in `devkit.config.mjs`.

See also: [Configuration Reference](config.md).

### Spawn error

**What it means:** Node.js could not start the check command itself before it even ran.

**How to fix it:**

1. Double-check the `command` string in `devkit.config.mjs` for typos or missing binaries.
2. Make sure project dependencies are installed (`npm install`, `pnpm install`, or `yarn install`) and the required runtime is on your `PATH`.
3. Run the exact `command` manually in your terminal to inspect what fails.

See also: [Troubleshooting local environment issues](../handbook/local-environment.md).

---

## Git and branches

### Not a Git repository

**What it means:** Git could not find a `.git` folder in the current directory or any parent directory.

**How to fix it:**

1. Check that you are inside your project folder (`pwd` / `ls -a`).
2. If this is a brand-new folder, initialize Git with `git init` only when you are ready to track it.

See also: [Git branches, commits, and pull requests](../handbook/git-workflow.md).

### Detached HEAD

**What it means:** Git is checked out directly on a commit hash (or tag) rather than a named branch, so DevKit cannot safely commit or sync onto a branch.

**How to fix it:**

1. Inspect where you are with `git status` and `git log -n 3 --oneline`.
2. Switch back to an existing branch (`git switch main`), or save your current commit on a new branch (`git switch -c feat/my-work`).

See also: [Git branches, commits, and pull requests](../handbook/git-workflow.md).

### Dirty working tree

**What it means:** You have uncommitted or untracked changes. `devkit sync` and `devkit pr` stop here on purpose so they never overwrite, discard, or accidentally publish unfinished work.

**How to fix it:**

1. Inspect changed files with `git status`.
2. Either commit the work with `devkit commit`, stash it temporarily with `git stash push -u`, or remove temporary files you intentionally do not want.
3. Re-run the command once `git status` is clean.

See also: [Safety & Control](../SAFETY.md).

### Invalid branch name

**What it means:** Git rejected the branch name because it contains disallowed characters, spaces, leading/trailing slashes, or reserved patterns.

**How to fix it:**

1. Use lowercase letters, numbers, hyphens, and a single slash prefix such as `feat/add-login` or `fix/empty-state`.
2. Avoid spaces, `..`, `~`, `^`, `:`, or trailing `.lock`.

### Branch already exists

**What it means:** A local branch with that exact name already exists, so `devkit start` refused to overwrite it.

**How to fix it:**

1. Switch to the existing branch with `git switch <branch-name>`, or
2. Choose a different, more specific task branch name.

---

## Pull requests and sync

### On base branch

**What it means:** You ran `devkit pr` while checked out on your base branch (usually `main`). Pull requests should come from a separate task branch.

**How to fix it:**

1. Run `devkit start` to create a task branch, or `git switch -c feat/your-task`.
2. Make at least one commit on that branch, then run `devkit pr` again.

See also: [Work with feature branches and pull requests](../tutorials/feature-branches-and-prs.md).

### No commits ahead

**What it means:** Your current task branch has no new commits compared to the base branch, so there is nothing to open in a pull request yet.

**How to fix it:**

1. Check `git status` and `git log --oneline -n 5`.
2. Commit your changes with `devkit commit` first, then run `devkit pr`.

### No origin remote

**What it means:** Git has no remote named `origin` configured, so `devkit sync` does not know where to fetch updates from.

**How to fix it:**

1. Inspect existing remotes with `git remote -v`.
2. Add your repository remote with `git remote add origin <repository-url>`, then run `devkit sync` again.

### Invalid base branch

**What it means:** The `baseBranch` field in `devkit.config.mjs` is not a valid Git branch name.

**How to fix it:**

1. Open `devkit.config.mjs` and check `baseBranch` (typically `'main'`).
2. Fix any typos or illegal characters and save the file.

See also: [Configuration Reference](config.md).

### Remote base missing

**What it means:** `devkit sync` fetched from `origin`, but `origin/<base>` does not exist.

**How to fix it:**

1. Check which branches exist on the remote with `git branch -r`.
2. If your repository uses a different default branch name (for example `master` or `develop`), set `baseBranch` in `devkit.config.mjs`.

### Fetch failed

**What it means:** `git fetch origin` failed—commonly due to network access, expired credentials, SSH key setup, or a moved repository URL.

**How to fix it:**

1. Check your network connection and verify `git remote -v` points to the right URL.
2. Run `git fetch origin` directly to inspect the full Git authentication or network message.

See also: [Independence & Fallbacks](../INDEPENDENCE.md).

### Fast-forward failed

**What it means:** Your local base branch and `origin/<base>` have diverged (both have commits the other does not). `devkit sync` uses `--ff-only` and never resets or discards local commits.

**How to fix it:**

1. Check the divergence with `git log --oneline --graph --decorate -n 15`.
2. If you made work commits on the base branch by mistake, move them onto a feature branch (`git switch -c feat/my-local-work`) before resetting the base branch.
3. If you intentionally want to reconcile both histories, merge or rebase manually, then run `devkit sync` again.

See also: [Safety & Control](../SAFETY.md).

### Commit failed

**What it means:** `git commit` exited with an error—commonly missing `user.name`/`user.email`, a failing pre-commit hook, or nothing staged.

**How to fix it:**

1. Read the Git error printed above the `Docs:` line.
2. If Git asks who you are, configure your identity:

   ```bash
   git config --global user.name "Your Name"
   git config --global user.email "you@example.com"
   ```

3. If a pre-commit hook failed, fix the issue it reported and re-run `devkit commit`.

### Push failed

**What it means:** `git push` was rejected—commonly because the remote branch has newer commits, permissions are missing, or authentication failed.

**How to fix it:**

1. Read the Git message printed directly above the `Docs:` line.
2. Confirm your GitHub credentials/SSH key work and that you have push access to the repository (or a fork).
3. Avoid force-pushing unless you understand what commits it will replace.

### GitHub CLI unavailable

**What it means:** `gh` is not installed or not authenticated. This is **not** a fatal failure—DevKit still prepares the PR title, description, and manual GitHub compare URL locally.

**How to fix it:**

1. Follow the manual compare URL printed by `devkit pr` to open the PR in your browser, **or**
2. Optionally install GitHub CLI and run `gh auth login` if you want `devkit pr` to submit PRs directly after confirmation.

See also: [Independence & Fallbacks](../INDEPENDENCE.md).
