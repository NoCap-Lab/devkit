# Run Checks Locally When Hosted CI Is Unavailable

Hosted continuous integration (CI) such as GitHub Actions can be paused, rate-limited, over quota, or temporarily down. When that happens, you do not have to stop working or merge blindly.

## Run your verification suite locally

```sh
devkit verify
```

Every check in `devkit.config.mjs` runs on your own computer using your existing runtime and tools. It consumes zero CI minutes and requires no GitHub authentication.

If you want cleaner, sequential output to read one failure at a time:

```sh
devkit verify --sequential
```

If you want a machine-readable report to save or attach to a PR note:

```sh
devkit verify --json > verify-report.json
```

(Remember not to commit temporary report files unless your project intentionally tracks them.)

## Be honest about what local checks bypass

Running checks locally is a strong fallback, not a 100% clone of hosted CI:

- **Different OS / casing:** macOS and Windows are usually case-insensitive; Linux CI runners are case-sensitive.
- **Different runtime versions:** your laptop might run Node 22 while CI tests Node 20.
- **Clean install differences:** CI usually runs `npm ci` from scratch, catching missing packages you still had installed locally.
- **Shared visibility:** collaborators cannot see your local terminal output unless you share a concise summary in the PR description.

## Optional: note your local run in the PR

When hosted CI is unavailable, a short note in your PR helps reviewers trust the change:

```text
Local verification (Node v22.x):
- devkit verify: Tests, Lint, and Build passed
- Hosted CI: unavailable (rate limit / quota)
```

## Next steps

- Read [Independence and fallbacks](../INDEPENDENCE.md) for more local-first alternatives.
- See [Understand deployment options](deployment-options.md) to map out which other services your project relies on.
