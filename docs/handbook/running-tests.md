# Running and Understanding Tests

Tests are small, repeatable checks that run your code on purpose and tell you whether the result matches what you expected. You do not need hundreds of tests to get real value — even a handful of focused tests can catch mistakes before your users do.

## Why tests matter

When you change one part of a project, it is easy to accidentally break another part. Tests give you a fast, honest check you can run on your own machine without deploying or clicking through every screen manually.

Tests are especially useful when:

- You fix a bug and want to make sure it stays fixed.
- You refactor or reorganize code.
- You review code written with an AI assistant or copied from an example.
- You upgrade a dependency or Node.js version.

## Common ways projects run tests

Most JavaScript and TypeScript projects define a `test` script in `package.json`:

```sh
npm test
```

Depending on the project, that script might run:

- **Node's built-in test runner** (`node --test`) — no extra packages required.
- **Vitest or Jest** — common for web apps, React components, and TypeScript projects.
- **Playwright or Cypress** — end-to-end tests that open a real browser.

If you are unsure what a project uses, check the `"scripts"` section in `package.json` or run `devkit start` to see available scripts.

## Reading test output calmly

When a test fails, look for three things before changing any code:

1. **The test name** — describes the behavior that failed.
2. **Expected vs. actual** — shows what the test wanted and what your code returned.
3. **The file and line number** — points to the exact assertion or crash site.

Example output from `node --test`:

```text
not ok 3 - returns failure when a check exits unsuccessfully
  error: 'Expected values to be strictly equal:\n\n0 !== 1'
  location: 'test/verify.test.js:42:1'
```

That tells you right away: test #3 expected exit code `1`, got `0`, and failed at line 42 of `test/verify.test.js`.

## A failure can be in the code or in the test

Do not assume automatically that the application code is broken — or that the test is wrong. Ask:

- **Did the app behavior change on purpose?** If yes, update the test to match the new contract.
- **Did the test fail because of the local environment?** Missing files, wrong Node version, or uncommitted test fixtures can cause failures that have nothing to do with app logic.
- **Did a recent edit break real behavior?** Fix the code, then re-run the single test file before running the full suite.

## What passing tests do (and do not) prove

Passing tests confirm that the specific cases covered by those tests behaved as expected in your current environment. They do **not** guarantee there are zero bugs, that visual layouts look right on every screen, or that external services will behave identically in production.

Pair tests with the other checks your project supports — lint, type checks, and a real build — and test important user flows manually when needed.

## Running tests with DevKit

Once `devkit.config.mjs` includes your test command, `devkit verify` runs it locally alongside your other checks:

```js
checks: [
  { name: 'Tests', command: 'npm test' },
]
```

Next: read [Understanding errors](understanding-errors.md) or [Understanding build errors](build-errors.md).
