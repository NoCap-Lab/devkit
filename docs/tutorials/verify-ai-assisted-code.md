# Verify Code Produced with an AI Assistant

AI coding tools can help you draft features quickly, but you are still the person responsible for understanding what changed and verifying that it works. You do not need an AI subscription or another AI tool to verify AI-generated code.

## A calm 5-step review loop

### 1. Check the starting state before accepting edits

Run:

```sh
devkit start
```

Know which branch you are on and whether you already have uncommitted changes. Keeping AI-assisted changes on a task branch makes it easy to review or revert without risking `main`.

### 2. Inspect what actually changed

```sh
git status
git diff
```

Look specifically for:

- Unrequested edits to unrelated files.
- New dependencies added to `package.json` when built-in APIs would do.
- Hardcoded secrets, tokens, or personal URLs.
- Placeholder or mock code pretending to be a real integration.

### 3. Run real local checks

```sh
devkit verify
```

A confident explanation is not proof that code works. Run your real test suite, linter, type check, and build on your own machine.

### 4. Investigate failures before re-prompting

Read the first real error message yourself using [Understanding errors](../handbook/understanding-errors.md). Understanding the failure keeps you in control instead of looping blindly on generic prompts.

### 5. Review the final commit before pushing

Use `devkit commit` (or `git add` + `git commit`) to stage only the files that belong to the task, preview the commit message, and confirm explicitly before creating the commit.

## Keep learning as you go

If an AI tool introduces a pattern you do not recognize, pause and ask it (or look it up) until you understand what it owns and how to test it. DevKit exists to keep you capable, not dependent on any single assistant.

Next: [Work with feature branches and pull requests](feature-branches-and-prs.md).
