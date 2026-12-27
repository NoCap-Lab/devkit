# Manual npm Publish Guide (Windows)

Use this when publishing `@nocap-lab/devkit` interactively from your Windows terminal (avoids `EOTP` errors from CI tokens since npm restricts 2FA-bypass tokens).

## Quick way (batch script)

From the repository root (`C:\Users\johnw\devkit`), run:

```bat
npm run publish:npm
```

(Or directly: `.\.lab\publish-npm.bat`)

The script:
1. Checks `npm whoami` and runs `npm login` if needed.
2. Runs `npm run check`, `npm test`, and `npm run docs:check`.
3. Runs `npm pack --dry-run` so you can inspect the tarball.
4. Asks `[y/N]` confirmation before running `npm publish` (which opens your browser/OTP prompt for 2FA).
5. Prints `npm view @nocap-lab/devkit version`.

## Step-by-step commands (PowerShell)

1. Bump and tag (if GPG signing isn't set up on Windows, skip tag signing):

   ```powershell
   npm version minor
   git -c tag.gpgSign=false tag -a vX.Y.Z -m "X.Y.Z"
   git push origin main --follow-tags
   ```

2. Sign in and publish:

   ```powershell
   npm login
   npm whoami
   npm publish
   ```

   *(Do not pass `--provenance` locally — that flag is only for GitHub Actions.)*

3. Verify and update your local global CLI:

   ```powershell
   npm view @nocap-lab/devkit version
   npm install -g @nocap-lab/devkit@latest
   devkit --version
   ```
