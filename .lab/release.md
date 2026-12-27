# Release Guide (`@nocap-lab/devkit`)

Quick copy-paste checklist for cutting a new release and publishing to npm via `.github/workflows/publish.yml`.

## 1. Pre-release checks

Run from a clean `main` branch:

```sh
git status
npm run check
npm test
npm run docs:check
npm pack --dry-run
```

If releasing `devkit prepare` (for `0.2.0`), update the *unreleased* markers first in:

- `README.md` (`Unreleased` → `Available`)
- `docs/GETTING-STARTED.md` (remove `*(unreleased)*`)
- `docs/reference/cli.md` (remove `*(unreleased)*` and update the status note)
- `docs/ROADMAP.md` (update status note to published version)

Then rebuild and check docs:

```sh
npm run docs:build && npm run docs:check
```

## 2. Bump version, tag, and push

Choose the bump type (`patch`, `minor`, or `major`):

```sh
npm version minor
git push origin main --follow-tags
```

This updates `package.json`, creates a commit, and pushes the `vX.Y.Z` tag. Pushing a `v*` tag triggers `.github/workflows/publish.yml`.

## 3. Verify npm publish & docs

1. Watch the **Publish Package to npm** workflow in GitHub Actions.
2. Confirm the live version on npm and test via `npx`:

```sh
npm view @nocap-lab/devkit version
npx @nocap-lab/devkit@latest --version
npx @nocap-lab/devkit@latest --help
```

## 4. GitHub Release notes template (optional)

Copy and adjust for GitHub → **Releases → Draft a new release** using tag `vX.Y.Z`:

```markdown
## What's New in vX.Y.Z

- **New:** `devkit prepare` — inspects a repository and previews plain-Markdown `.agents/skills/` starter templates (`general` and `accessibility`) without overwriting local edits or running `git init` automatically.
- **Docs & Runner:** Added `devkit prepare` CLI reference and local `/cli` runner preview.

## Install / Update

```sh
npm install -g @nocap-lab/devkit@latest
```

Verify with `devkit --version`.
```

## 5. Token rotation reminder

- Granular npm tokens expire (currently `NPM_TOKEN` in **Repository secrets**).
- If a publish fails with an auth error, generate a fresh token scoped to `@nocap-lab/devkit` (**Read and write (publish and stage)**) or link **Trusted Publisher** on npmjs.com (`NoCap-Lab/devkit`, workflow `publish.yml`).
