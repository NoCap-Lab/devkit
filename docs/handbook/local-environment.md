# Troubleshooting Common Local Environment Issues

Sometimes code is completely fine, and the problem is the environment running it — a wrong runtime version, a command missing from `PATH`, a missing environment variable, or a port already in use.

## Check the basics first

Run these quick read-only checks before changing application code:

```sh
node -v
npm -v
git --version
```

If you are checking DevKit itself:

```sh
devkit --version
devkit start
```

## Frequent local issues

### `command not found` (for `devkit`, `node`, `git`, or `gh`)

Your terminal cannot find the program in the folders listed in your `PATH` environment variable.

- Restart your terminal after installing a new tool.
- For globally installed npm tools like DevKit, follow the PATH steps in [Install DevKit](../INSTALL.md).
- Confirm whether optional tools like `gh` are actually required — core DevKit commands work without `gh`.

### Port already in use (`EADDRINUSE`)

Another process (often an earlier dev server still running in another tab) is already listening on that port. Close the old terminal tab or stop the old process before starting a new server.

### Missing environment variables

Apps often read configuration from environment variables (for example, `DATABASE_URL` or API keys).

- Look for a `.env.example` file listing the variable **names** the project expects.
- Create your own local `.env` file with your values — never commit real secrets to Git.
- Do not paste private keys into public issues, screenshots, or chat logs.

### File permission errors (`EACCES`)

Avoid running `sudo npm install -g` on macOS or Linux. Use a Node version manager (`nvm`, `fnm`, or `volta`) or a user-writable npm prefix so global packages live inside your own home directory.

### Line ending or path differences across OSes

Windows uses backslashes (`\`) and `CRLF` line endings, while macOS/Linux use forward slashes (`/`) and `LF`. Use `path.join` / `path.resolve` in Node.js code and verify exact filename capitalization so Linux CI builds behave the same as your laptop.

## Separate environment issues from code bugs

If a command works on one machine or CI runner and fails on yours, compare:

1. Node.js / runtime version
2. Installed dependencies (and lockfile)
3. Required environment variables (names only)
4. Operating system and filesystem casing

## Next steps

- Need help installing `devkit` globally? See [Install DevKit](../INSTALL.md).
- Need help investigating a specific failure message? See [Understanding errors](understanding-errors.md).
