# Work with Feature Branches and Pull Requests

Using a short-lived branch and a pull request for each change keeps `main` dependable and gives you (or teammates) a clean diff to review before merging.

## End-to-end workflow

### 1. Start from an up-to-date base branch

```sh
devkit start
```

Check that your working tree is clean and see whether your local branch is ahead of or behind its upstream.

### 2. Create a task branch

In an interactive terminal, `devkit start` offers a guided branch menu (feature, bug fix, maintenance, documentation, or custom name). It validates the name, checks that it does not already exist locally, and asks before creating and switching to it.

Example branch names:

- `feat/install-guide`
- `fix/verify-timeout`
- `docs/handbook-updates`

### 3. Make focused edits and verify locally

Keep the branch focused on one clear goal. Run your project checks before committing:

```sh
devkit verify
```

### 4. Commit with a clear message

```sh
devkit commit
```

Choose which files to stage, pick a conventional commit type, review the final message preview, and confirm. Unstaged files stay untouched in your working tree.

### 5. Prepare and open the pull request

```sh
devkit pr
```

DevKit checks that you are not on `main` and that your working tree is clean. Choose a built-in PR template (`feature`, `bugfix`, `maintenance`, or `docs`), review the title and description, and choose whether to mark it as a draft.

- With GitHub CLI (`gh`) installed and authenticated, DevKit checks for existing PRs first and asks before pushing and creating the PR.
- Without `gh`, DevKit still prepares the PR title/description and gives you the GitHub compare URL so you can open it manually.

DevKit never merges pull requests automatically.

### 6. Sync after merging

Once your PR is merged on GitHub:

```sh
devkit sync
```

DevKit verifies your working tree is clean, fetches `origin`, switches to `main` (or your configured `baseBranch`), and updates with `--ff-only`. Your task branch is kept until you decide to delete it.

Next: [Git branches, commits, and pull requests](../handbook/git-workflow.md) for the underlying concepts.
