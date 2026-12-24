# Understand Deployment Options and Their Remaining Dependencies

Deploying means making your project reachable to other people (or installing it on their machines). Every hosting option trades convenience against what external accounts, quotas, and infrastructure you depend on.

## Common options by project type

| Project type | Common low-friction options | Remaining dependencies |
| --- | --- | --- |
| Static docs or marketing site | GitHub Pages, Cloudflare Pages, Netlify | Git repository host, build workflow minutes, DNS (if using a custom domain). |
| Web app with server/API routes | Render, Fly.io, Railway, Vercel | Account quotas/billing, environment variables, database hosting, runtime limits. |
| Command-line tool (`npm` package) | GitHub (`npm install -g github:...`), npm registry | Node.js on the user's machine, unique package name, npm account for publishing. |
| Self-hosted / local-only tool | Local machine, Docker, VPS | Your own updates, backups, uptime, and security patches. |

## What GitHub Pages powers for DevKit

This documentation site is built from plain Markdown files in `docs/` using a zero-dependency Node.js script (`scripts/build-docs.js`).

- **Primary hosting:** GitHub Actions validates links, builds `_site/`, and deploys to GitHub Pages on pushes to `main`.
- **Fallback reading:** every page remains plain Markdown readable directly on GitHub, even if the website workflow is turned off.
- **Local preview:** anyone can run `npm run docs:build` with Node.js 20+ and open `_site/index.html` without any hosting account.

## Questions to ask before choosing a host

1. **Can I run and verify it locally without the host?**
2. **Where do secrets and environment variables live?** (Keep them out of Git.)
3. **What happens if I hit the free tier limit or lose access?**
4. **How hard is it to export my data or move to another provider later?**

Good tooling makes hosting a **presentation or distribution layer**, not a lock-in trap.

## Next steps

- Review [Independence and fallbacks](../INDEPENDENCE.md) for how DevKit separates local workflows from hosted services.
- Follow [Install DevKit](../INSTALL.md) to see how the CLI itself is distributed without hosted backend services.
