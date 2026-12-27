# Documentation Roadmap

This roadmap describes possible documentation improvements. It is not a promise that every item is scheduled or implemented.

## Foundation

- [x] Establish a Markdown-first documentation home.
- [x] Document the project's philosophy and beginner-friendly approach.
- [x] Explain independence, fallbacks, and safe automation.
- [x] Add a practical guide to investigating errors.

## Next handbook topics

- [x] Running and understanding tests.
- [x] Understanding build errors.
- [x] TypeScript errors in plain language.
- [x] Dependency and package-manager problems.
- [x] Git branches, commits, and pull requests.
- [x] Troubleshooting common local environment issues.

## Practical tutorials

- [x] Create your first project verification config.
- [x] Verify code produced with an AI assistant.
- [x] Work with feature branches and pull requests.
- [x] Run checks locally when hosted CI is unavailable.
- [x] Understand deployment options and their remaining dependencies.

## Terminal installation and first-run experience

Make DevKit straightforward to install and call from any project directory, without requiring users to clone the repository or understand its internals first.

- [x] Prepare package metadata, executable entry point, and release configuration for npm distribution.
- [x] Support a simple global installation flow (`npm install -g @nocap-lab/devkit`) and verify the `devkit` command works in a fresh terminal after publishing.
- [x] Document prerequisites, installation, PATH troubleshooting, updating, and uninstalling in plain language.
- [x] Provide a clear first-run path through `devkit --help` and the existing project commands.
- [x] Explain what each command inspects or changes, what success and failure look like, and what users can do next.
- [x] Keep the core installation and command workflows free of mandatory AI services, API keys, or paid subscriptions.
- [x] Publish only after the core commands have completed disposable-repository validation and release checks.

### Validation evidence and release gate

The ZeroTrace smoke test confirms that the local CLI loads, reports its version,
handles `start --json` outside Git, performs a read-only `audit --json`,
previews initialization without writing, and runs project-local static checks.
The disposable todo repository validation covers `init`, `start`, `audit`,
`verify`, `commit`, `sync`, PR preparation, and the local Git push fallback.
The release checks also passed, and `@nocap-lab/devkit@0.1.0` is published
publicly on npm.

The release candidate was validated in a
disposable repository that includes a package manifest and Git history:

- exercise every core command, including the confirmation and safe-cancellation
  paths for `commit`, `pr`, and `sync`;
- verify the packed artifact and install it globally in a fresh terminal;
- confirm `devkit --help`, `devkit --version`, and the documented first-run flow
  work without repository internals or hidden setup;
- run the repository test, syntax, documentation, and package/release checks;
- record the exact version and validation results before publishing.

Release result: `@nocap-lab/devkit@0.1.0` is the current public `latest`
package. The documented install command is `npm install -g @nocap-lab/devkit`.

The goal is one easy entry point in the terminal, with transparent behavior and no hidden setup. Installation should be simple, but users should still understand where DevKit operates and what a command will change.

## Future product direction: Technical Debt Resolver

- [x] Read-only project inventory (`devkit audit`).
- [x] Configuration, path, import, and dependency tracing (`devkit audit`).
- [x] Evidence-based findings with confidence and severity (`devkit audit --json` and terminal output).
- [x] Plain-language explanations and prioritized remediation plans (`devkit audit`).
- [ ] Guided, permission-based fixes followed by configured verification (planned next — apply diffs safely in VS Code / locally after review).

See [Technical Debt Resolver](./TECHNICAL-DEBT-RESOLVER.md) for the design direction, safety boundaries, and possible implementation phases, and [CLI Reference](./reference/cli.md#devkit-audit) for the full `devkit audit` output format.

This capability should help developers understand the project they have, regardless of how it was created. It must not assume that AI-assisted code is inherently broken, mistake unfamiliar patterns for defects, or make destructive changes automatically. The first implementation inspects and explains before it ever attempts to edit.

## Repository preparation (`devkit prepare`, unreleased)

> **Status:** Implemented on source (Phases 1–3 MVP) and tagged *unreleased* — not yet published in `@nocap-lab/devkit@0.1.0` on npm.

- [x] Read-only detection of Git state, package manifest, `devkit.config.mjs`, docs, editor configs, and existing agent guidance (`devkit prepare --json`).
- [x] Preview-first file plan with non-Git confirmation choices and safe skip-first handling for locally edited files.
- [x] Plain-Markdown `.agents/skills/` starter packs (`general` and `accessibility`) with explicit environment boundaries.
- [ ] Optional inline diff preview for locally modified template files.
- [ ] Optional editor / MCP templates (deferred while tool formats continue to change).

See [CLI Reference](./reference/cli.md#devkit-prepare-unreleased) for usage and options.

## Documentation automation

A zero-dependency build script (`scripts/build-docs.js`) and GitHub Actions workflow (`.github/workflows/docs.yml`) are in place to:

1. Validate Markdown links and documentation structure on pull requests.
2. Build the documentation site from the Markdown source.
3. Publish the site to GitHub Pages when approved changes reach the default branch.

The source of truth should remain the Markdown files in this repository. Automation should validate and publish reviewed content; it should not silently rewrite documentation or make unreviewed changes.

The handbook must remain readable directly on GitHub even if the website or its deployment workflow is unavailable. Any publishing setup should be optional presentation infrastructure, not a requirement for using DevKit.
