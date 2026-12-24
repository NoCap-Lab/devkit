# Install DevKit

Install DevKit once so you can run `devkit` from any project directory in your terminal. No AI provider, API key, or paid account is required.

## Prerequisites

- **Node.js 20 or newer** (includes `npm` and `npx`). Check with:

  ```sh
  node -v
  ```

- **Git** for `devkit start` (Git info and branch creation), `devkit commit`, `devkit pr`, and `devkit sync`.
- **GitHub CLI (`gh`)** *(optional)* — only needed if you want `devkit start` or `devkit pr` to read or open pull requests directly on GitHub.

## Install from npm (recommended)

The public package is published as `@nocap-lab/devkit`:

```sh
npm install -g @nocap-lab/devkit
```

The scoped name is intentional. The unscoped `devkit-cli` package on npm is unrelated.

## Install from GitHub source (contributors)

Use the GitHub install when you are intentionally testing unreleased repository changes:

```sh
npm install -g github:NoCap-Lab/devkit
```

## Try it without installing globally

If you want to inspect DevKit once before installing it globally:

```sh
npx @nocap-lab/devkit --help
```

To run it inside a project folder without installing:

```sh
npx @nocap-lab/devkit init --dry-run
```

## Install from a local clone (contributors)

If you cloned the repository to edit or test changes locally:

```sh
git clone https://github.com/NoCap-Lab/devkit.git
cd devkit
npm link
```

Changes you make to the local source take effect immediately whenever you run `devkit` from any folder.

To remove the local link later:

```sh
npm unlink -g @nocap-lab/devkit
```

## Verify the installation

Open a fresh terminal and run:

```sh
devkit --version
devkit --help
```

You should see the installed version number and the list of available commands.

## First run in a project

Move into any project folder and follow this safe, read-first order:

```sh
devkit start
devkit init --dry-run
devkit init
devkit verify
```

- `devkit start` only inspects your project and Git state (unless you choose to create a branch interactively).
- `devkit init --dry-run` previews `devkit.config.mjs` without writing anything.
- `devkit init` creates an editable `devkit.config.mjs` if one does not already exist.
- `devkit verify` runs the checks configured in `devkit.config.mjs`.

## Troubleshooting: `devkit: command not found`

If your terminal cannot find `devkit` after installing:

1. **Open a new terminal window** so your shell reloads `PATH`.
2. **Check where npm installs global commands:**

   ```sh
   npm prefix -g
   ```

3. **Confirm the bin folder is on your `PATH`:**
   - **macOS / Linux:** Add `$(npm prefix -g)/bin` to your shell profile (for example `~/.zshrc` or `~/.bashrc`), then restart the terminal:

     ```sh
     export PATH="$(npm prefix -g)/bin:$PATH"
     ```

   - **Windows (PowerShell):** Check that the folder printed by `npm prefix -g` is listed under your User environment `Path`. If it is missing, add it once:

     ```powershell
     $npmBin = npm prefix -g
     $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
     [Environment]::SetEnvironmentVariable('Path', "$userPath;$npmBin", 'User')
     ```

     Close and reopen PowerShell after changing the User `Path`. Existing
     terminals keep their old environment snapshot.
4. **Check which `devkit` is resolved:**
   - macOS / Linux: `which devkit`
   - Windows: `where devkit`
5. **Repair a stale Windows shim:** If `where devkit` finds a shim but running
   it reports that `node_modules\\devkit-cli\\bin\\devkit.js` cannot be found,
   an old unrelated unscoped package left a stale command behind. Remove the
   stale package and reinstall the scoped DevKit package:

   ```powershell
   npm uninstall -g devkit-cli
   npm install -g @nocap-lab/devkit
   ```

   The generated `devkit.cmd` should point to
   `node_modules\\@nocap-lab\\devkit\\bin\\devkit.js`.
6. **Avoid `sudo` with npm global installs.** If you hit permission errors on macOS or Linux, use a Node version manager (`nvm`, `fnm`, or `volta`) or configure a user-writable npm prefix instead of running `sudo npm install -g`.

## Update DevKit

Re-run the npm global install command to pull the latest published version:

```sh
npm install -g @nocap-lab/devkit
```

For unreleased repository changes, use the GitHub source install shown above.

## Uninstall DevKit

```sh
npm uninstall -g @nocap-lab/devkit
```

Uninstalling removes only the global `devkit` command. It never deletes your repositories or `devkit.config.mjs` files.

## Publishing to npm (maintainers)

Public access is already set in `package.json` (`publishConfig.access: "public"`), and `prepublishOnly` runs `npm run check`. When you are signed in to an npm account with access to the `nocap-lab` scope and ready to release:

```sh
npm pack --dry-run
npm publish
```

## What DevKit touches on install

- It has **zero external runtime dependencies**.
- It installs only `bin/`, `src/`, `templates/`, `package.json`, `README.md`, and `LICENSE`.
- It does not install shell hooks, background daemons, telemetry, or AI SDKs.
- It does not modify any project until you explicitly run a command that creates a config, branch, commit, or PR.
