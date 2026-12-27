# DevKit Prepare Roadmap

This roadmap describes a possible future direction for a `devkit prepare`
command. It is not a promise that every item is scheduled or implemented.

## Purpose

`devkit prepare` would help make a new or existing repository ready for
consistent work across editors and optional AI assistants.

Core DevKit workflows must remain usable without an AI service, API key,
editor plugin, or paid subscription. Plain repository files are the
fallback when AI tools are unavailable or limited.

## Principles

- Inspect before writing.
- Preview proposed changes without modifying files.
- Ask for permission before applying changes.
- Do not overwrite project-specific files automatically.
- Keep editor-specific configuration optional.
- Keep starter packs small and focused.
- Skip and report skills that an environment does not support.

## Phase 1: Repository detection

- [x] Detect Git state, package manifest, documentation, editor
      configuration, and existing agent guidance.
- [x] Report findings in plain language.
- [x] Support machine-readable output for verification, such as
      `devkit prepare --json`.
- [x] Validate detection in new, existing, and non-Git disposable
      repositories.

### Folders without local Git

- [x] Detect when the target folder is not inside a Git repository.
- [x] Report this clearly before proposing any files.
- [x] Do not run `git init` automatically.
- [x] Offer separate, permission-based choices:
      prepare files without Git, initialize Git first, or cancel with
      no changes.
- [x] If Git initialization is approved, explain the initial branch and
      files that would be created before writing.
- [x] Validate this path in a disposable non-Git folder.

## Phase 2: Preview plan

- [x] Generate a plan listing files that would be added, skipped, or left
      unchanged.
- [x] Explain why each file is proposed.
- [x] Default to preview or confirmation before writing.
- [x] Support safe cancellation with no files changed.

## Phase 3: Agent guidance templates

- [x] Define a documented repository location, `.agents/skills/`.
- [x] Create a small general starter pack (`repo-workflow`, `safe-changes`).
- [x] Create an accessibility starter pack (`accessibility-review`).
- [x] Add environment boundaries to each skill: if a required capability
      is unavailable, skip the skill and report that clearly.
- [x] Keep templates as Markdown so they remain readable without DevKit.

## Phase 4: Optional tool configuration (deferred)

Deferred intentionally while editor and MCP config formats continue to churn;
plain Markdown under `.agents/skills/` stays the portable anchor.

- [ ] Explore optional MCP configuration templates.
- [ ] Explore optional editor configuration templates.
- [ ] Document what each configuration enables, what it does not enable,
      and how to remove it.
- [ ] Confirm DevKit remains fully usable when these files are absent.

## Phase 5: Safe updates (lightweight skip-first approach)

- [x] Detect DevKit-provided files that have local edits (`skip-modified`).
- [x] Leave modified files untouched without overwriting local changes.
- [ ] Optionally print an inline diff against the current template.
- [x] Validate update and cancellation paths in disposable repositories.

## Architecture notes

Prepare is implemented as a separate command module, not added to an existing
large command file:

- `src/commands/prepare.js` — Command flow and confirmation handling
- `src/lib/prepare-detect.js` — Repository detection
- `src/lib/prepare-plan.js` — File planning
- `src/lib/prepare-templates.js` — Template and starter-pack definitions

Existing commands may reuse these modules later during refactoring, but
that refactoring is not required to validate Prepare.

## Non-goals

- Replacing an editor or plugin system.
- Requiring an AI assistant.
- Installing dependencies automatically.
- Rewriting existing project documentation.
- Applying fixes without review.

## Validation gate

Automated tests in `test/prepare.test.js` validate Prepare in disposable
repositories covering:

- A new empty directory
- A folder that is not inside a local Git repository
- An existing Git repository
- A repository with existing agent guidance
- A repository with local edits to proposed template files
- Preview, confirmation, and safe-cancellation paths
- Use without AI services or editor plugins