# DevKit Documentation

Welcome. You do not need to know everything about software development before you start building. You need a place to begin, tools that help you work carefully, and room to learn as you go.

**We don't gatekeep building.**

This handbook is written for beginners, experienced developers, and people returning to development after time away. If the tooling has changed faster than you could keep up, you are not alone. You do not need to catch up with the entire industry before making something useful.

## Start here

- [Install DevKit](INSTALL.md) — install `devkit` globally, run it with `npx`, or troubleshoot `PATH`.
- [Getting started](GETTING-STARTED.md) — understand what DevKit is and how to try the workflow.
- [Our philosophy](PHILOSOPHY.md) — the principles behind the project.
- [Independence and fallbacks](INDEPENDENCE.md) — keep working when a service, subscription, or automation is unavailable.
- [Safety](SAFETY.md) — how DevKit should treat your code and your decisions.

## Handbook

- [Understanding errors](handbook/understanding-errors.md) — a calm, practical way to investigate failures.
- [Running and understanding tests](handbook/running-tests.md) — read test output and know what passing tests prove.
- [Understanding build errors](handbook/build-errors.md) — find the first real error when a build stops.
- [TypeScript errors in plain language](handbook/typescript-errors.md) — translate common type messages without hiding bugs.
- [Dependency and package-manager problems](handbook/dependencies.md) — handle lockfiles, `ERESOLVE`, and Node versions.
- [Git branches, commits, and pull requests](handbook/git-workflow.md) — the core mental model and safe everyday loop.
- [Troubleshooting local environment issues](handbook/local-environment.md) — separate setup problems from code bugs.

## Practical tutorials

- [Create your first verification config](tutorials/first-verification-config.md) — preview, tailor, and run `devkit.config.mjs`.
- [Verify code produced with an AI assistant](tutorials/verify-ai-assisted-code.md) — a 5-step review loop that keeps you in control.
- [Work with feature branches and pull requests](tutorials/feature-branches-and-prs.md) — from `devkit start` to `devkit sync`.
- [Run checks locally when hosted CI is unavailable](tutorials/local-checks-without-ci.md) — use local verification as an honest fallback.
- [Understand deployment options](tutorials/deployment-options.md) — compare hosting options and their remaining dependencies.

## Reference

- [CLI Reference](reference/cli.md) — every command, option, exit code, JSON schema, and module export.
- [Configuration Reference](reference/config.md) — all `devkit.config.mjs` fields and validation rules.
- [Error Reference](reference/errors.md) — direct troubleshooting anchors printed when `devkit` commands fail.

## Project and design

- [Documentation roadmap](ROADMAP.md) — what is complete and what may come next.
- [Technical Debt Resolver](TECHNICAL-DEBT-RESOLVER.md) — future design direction and safety boundaries.

## How to use this handbook

You can read these pages in any order. Each guide explains unfamiliar terms, shows practical steps, and points to the next useful concept. You can follow every guide with ordinary tools and without an AI subscription.

The documentation is Markdown-first. It is readable directly on GitHub and also builds into a static website via GitHub Pages. The website is a presentation layer, not a requirement for learning or using DevKit.

## A note about learning

You are allowed to ask basic questions. You are allowed to look things up. You are allowed to use AI as a helper, or not use it at all. What matters is understanding enough of the work to make responsible decisions.

DevKit should make you more capable, not more dependent on DevKit.
