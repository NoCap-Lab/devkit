# Understanding Build Errors

A build takes your source code, templates, styles, and dependencies and turns them into the files a browser, server, or runtime actually executes. When a build fails, it means that translation step stopped before producing a valid output.

## Why a project can work locally but fail to build

Development servers often skip strict checks to stay fast while you edit. A production build checks more things:

- Every import must resolve to a real file or installed package.
- Syntax errors cannot be ignored in unused files.
- TypeScript projects may check types across the entire repo.
- Case-sensitive filesystems (like Linux in CI) catch `Header.tsx` vs. `header.tsx` mismatches that macOS or Windows ignore.

That is why running your build command locally before opening a pull request saves so much time.

## Start with the first real error

Build tools often print a wall of text. Scroll up to the **first** error message — later errors are frequently side effects of that first problem.

Look for:

- **Module not found / Cannot resolve** — a file path is misspelled, moved, or a package is not installed.
- **Unexpected token / SyntaxError** — a missing brace, quote, comma, or mismatched JSX tag.
- **Export not found** — importing a named export (`{ foo }`) from a file that uses a default export (or a different name).
- **Out of memory / Killed** — the build process ran out of available RAM in a small container or CI runner.

## Common quick checks

Before rewriting working logic, rule out the simple causes:

1. **Check the exact path and casing.** On Linux, `./utils/Format.js` and `./utils/format.js` are different files.
2. **Confirm dependencies are installed.** If you just pulled new changes, run `npm install` (or your project's package manager install command).
3. **Check whether a generated folder is stale.** Removing temporary build output (`dist/`, `.next/`, or `_site/`) and rebuilding can clear leftover files.
4. **Verify Node.js version.** Check `"engines"` in `package.json` against `node -v`.

## Fix one error, then rebuild

When a build shows ten errors, fix the first one and run the build again. Several of the remaining errors often disappear immediately.

## Next steps

- If the error came from types rather than syntax or paths, read [TypeScript errors in plain language](typescript-errors.md).
- If a package is missing or incompatible, read [Dependency and package-manager problems](dependencies.md).
- For a general troubleshooting checklist, read [Understanding errors](understanding-errors.md).
