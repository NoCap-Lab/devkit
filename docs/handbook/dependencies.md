# Dependency and Package-Manager Problems

Dependencies are external packages your project relies on. Most dependency headaches come from mismatched lockfiles, missing installs, Node.js version differences, or mixing package managers in the same repository.

## Stick to one package manager per project

Common Node.js package managers leave different lockfiles:

| Lockfile | Package manager |
| --- | --- |
| `package-lock.json` | npm |
| `pnpm-lock.yaml` | pnpm |
| `yarn.lock` | yarn |
| `bun.lock` / `bun.lockb` | bun |

If a repository has more than one lockfile, installs can produce different dependency trees on different machines. Notice that `devkit init` intentionally refuses to guess when multiple lockfiles are present — pick the one the project actually uses and remove accidental extras after checking with your team.

## Common dependency errors

### Missing package (`Cannot find package` / `MODULE_NOT_FOUND`)

1. Run your project's install command (`npm install`, `pnpm install`, etc.) after pulling changes.
2. Confirm the package is listed in `package.json` under `dependencies` or `devDependencies`.
3. Check for a typo in the import path or package name.

### Peer dependency conflicts (`ERESOLVE`)

One package expects a different major version of a shared library (for example, React 18 vs. React 19).

- Read which two packages disagree in the error output.
- Prefer aligning the package versions rather than blindly passing `--force`.
- If you temporarily need `--legacy-peer-deps`, note why and test thoroughly.

### Engine mismatch (`EBADENGINE` or unsupported Node version)

Your local Node.js version does not match the project's `"engines"` field. Check `node -v`, and consider a version manager (`nvm`, `fnm`, or `volta`) if you work across multiple projects.

### Broken lockfile or corrupted `node_modules/`

When local state looks inconsistent:

1. Check `git status` first so you do not lose intentional edits.
2. Remove `node_modules/` and reinstall cleanly from the existing lockfile (`npm ci` for npm).
3. Avoid deleting the lockfile unless you intentionally want to re-resolve versions.

## Check package names before installing

Before installing or publishing a package globally, double-check that the package name is the exact project you intend. Two unrelated projects can have similar names — for example, this toolkit uses the scoped package name `@nocap-lab/devkit` on npm and lives at `NoCap-Lab/devkit` on GitHub.

## Keep dependencies lean

Every dependency adds download size, update work, and potential breakage. Before adding a new package, ask whether a built-in Node.js or browser API already solves the problem cleanly.

## Next steps

- Check your Node version and setup with [Troubleshooting local environment issues](local-environment.md).
- Read [Independence and fallbacks](../INDEPENDENCE.md) to understand which parts of your project depend on external tools.
