# Create Your First Verification Config

A `devkit.config.mjs` file tells DevKit which local commands verify your project and what conventions you prefer. Everything stays in plain JavaScript inside your repository — no hidden dashboard or cloud settings.

## Step 1: Preview what DevKit detects

From the root of your project, run:

```sh
devkit init --dry-run
```

DevKit checks `package.json` for a declared `packageManager` or a single lockfile, then looks for common scripts (`test`, `typecheck`, `lint`, `build`, or `check`). Because of `--dry-run`, no file is created yet.

## Step 2: Create the config file

When the preview looks right, run:

```sh
devkit init
```

This creates `devkit.config.mjs` without editing `package.json` or installing packages. If the file already exists, `devkit init` leaves it untouched.

## Step 3: Tailor it to your project

Open `devkit.config.mjs` and review every command. A simple example looks like this:

```js
export default {
  baseBranch: 'main',
  packageManager: 'npm',
  verify: {
    parallel: true,
    timeout: 120_000,
  },
  checks: [
    { name: 'Tests', command: 'npm test' },
    { name: 'Lint', command: 'npm run lint' },
    { name: 'Build', command: 'npm run build' },
  ],
  commits: {
    defaultType: 'chore',
    scopes: {
      'src/': 'core',
      'docs/': 'docs',
    },
  },
};
```

Tips:

- Start with **one or two checks you already trust**, then add more as your project grows.
- Set `parallel: false` if two checks write to the same output folder and interfere with each other.
- Give slower builds a longer per-check `timeout` (in milliseconds) instead of raising the global timeout for everything.

## Step 4: Run your checks locally

```sh
devkit verify
```

Use `--sequential` to run checks one at a time when reading logs, or `--json` when piping results into another tool.

## Step 5: Commit the config

Commit `devkit.config.mjs` to your repository so collaborators (and your future self) get the exact same local checks.

Next: try [Verify code produced with an AI assistant](verify-ai-assisted-code.md) or [Run checks locally when hosted CI is unavailable](local-checks-without-ci.md).
