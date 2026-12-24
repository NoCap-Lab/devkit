# TypeScript Errors in Plain Language

TypeScript checks that the values moving through your code match the shapes your code expects **before** anyone runs the program. Its error messages can look dense at first, but almost all of them follow the same simple pattern.

## How to read a TypeScript error

Take a typical error:

```text
src/user.ts(14,7): error TS2322: Type 'string | undefined' is not assignable to type 'string'.
```

Read it in four parts:

1. **Where:** `src/user.ts`, line `14`, column `7`.
2. **Code:** `TS2322` (handy if you want to look it up).
3. **What you have:** `string | undefined` (a value that might be missing).
4. **What is expected:** `string` (a value that must always exist).

Most TypeScript errors boil down to: *"this value might be a different shape than what this line expects."*

## Common errors and what they actually mean

| Error message | Plain-language meaning | Typical safe fix |
| --- | --- | --- |
| `Type 'X \| undefined' is not assignable to type 'X'` | This value might be missing at runtime. | Guard with `if (!value) return;`, provide a fallback (`value ?? ''`), or handle the empty state. |
| `Property 'foo' does not exist on type 'Bar'` | You accessed a field TypeScript does not know exists on that object. | Check for a typo, narrow a union type, or update the type definition if the field is real. |
| `Cannot find module '...' or its corresponding type declarations` | Either the import path is wrong, the package is missing, or its `@types/...` package is not installed. | Verify the path/package name first; only install `@types/...` if the package itself exists without built-in types. |
| `Parameter 'x' implicitly has an 'any' type` | TypeScript cannot tell what type this function argument should be. | Add an explicit parameter type matching how the function is called. |
| `Object is possibly 'null'` | Something (like a DOM lookup) may return `null`. | Check `if (el)` before using it. |

## Avoid hiding real problems

It can be tempting to silence an error with `any`, `as unknown as ...`, or `@ts-ignore`. Doing that removes the safety net without fixing the possible runtime crash.

Use those escapes only when you genuinely understand why TypeScript cannot prove a safe runtime invariant — and leave a short comment explaining why.

## Running type checks locally

Many projects expose a dedicated script in `package.json`:

```sh
npx tsc --noEmit
```

Adding that command (or your project's existing `typecheck` script) to `devkit.config.mjs` lets `devkit verify` catch type problems right alongside tests and linting.

## Next steps

- Return to [Understanding errors](understanding-errors.md) for the broader debugging workflow.
- See [Understanding build errors](build-errors.md) when type checks fail during a production build.
