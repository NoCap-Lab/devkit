# Git Branches, Commits, and Pull Requests

Git records the history of your project so you can experiment safely, undo mistakes, and review changes before they become part of the main version. You do not need to memorize dozens of Git commands to work cleanly every day.

## The core mental model

- **Main branch (`main`)** — the trusted, working version of your project.
- **Task branch (`feat/...`, `fix/...`, `docs/...`)** — a separate line of work for one focused change.
- **Working tree** — files you edited on disk that are not committed yet.
- **Staging area (index)** — the exact changes you selected for the next commit.
- **Commit** — a saved snapshot with a short message describing why the change exists.
- **Pull request (PR)** — a review page on GitHub comparing your task branch against `main`.

## A safe everyday loop

1. **Inspect where you are:** run `devkit start` (or `git status` and `git branch`).
2. **Create a task branch** for the change you are making — avoid committing straight to `main`.
3. **Make small, focused changes** and run `devkit verify` to catch issues locally.
4. **Stage and commit** what belongs together using `devkit commit` (or `git add` + `git commit`).
5. **Push and open a pull request** using `devkit pr` (or GitHub's web interface), then review the diff yourself.
6. **Sync after merge** using `devkit sync` so your local `main` fast-forwards cleanly without discarding your task branch.

## Writing clear commit messages

DevKit uses the conventional commit style because it is easy to scan:

```text
feat(docs): add handbook guide for running tests
fix(verify): handle missing config error message
docs: explain PATH troubleshooting on Windows
```

Keep the first line short and describe the purpose of the change, not every single line you touched.

## What to do when Git stops you

Git often refuses an action to protect your work:

- **Uncommitted changes blocking a branch switch or sync:** review them with `git status` and `git diff`, then commit them on your task branch or decide intentionally how to handle them.
- **Fast-forward not possible:** your local `main` has commits that `origin/main` does not (or histories diverged). Inspect with `git log --oneline -n 10` before taking any action.
- **Detached HEAD:** you are inspecting a specific commit instead of a branch. Switch back to your branch (or create a new branch to keep any commits).

DevKit never force-pushes, auto-merges, resets commits, or deletes your task branches.

## Next steps

- Walk through a complete example in [Work with feature branches and pull requests](../tutorials/feature-branches-and-prs.md).
- Review [Safety and user control](../SAFETY.md) for how DevKit protects existing work.
