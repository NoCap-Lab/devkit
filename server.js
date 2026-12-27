import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.join(ROOT_DIR, 'bin', 'devkit.js');
const DOCS_DIR = path.join(ROOT_DIR, 'docs');
const SITE_DIR = path.join(ROOT_DIR, '_site');
const BUILD_SCRIPT = path.join(ROOT_DIR, 'scripts', 'build-docs.js');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const ALLOWED_COMMANDS = {
  help: ['--help'],
  version: ['--version'],
  start: ['start', '--json'],
  'init-dry-run': ['init', '--dry-run'],
  'prepare-dry-run': ['prepare', '--dry-run'],
  'prepare-diff': ['prepare', '--diff'],
  'prepare-json': ['prepare', '--json'],
  verify: ['verify', '--json'],
  audit: ['audit', '--json'],
  'audit-fix-preview': ['audit', '--fix'],
  'audit-fix-json': ['audit', '--fix', '--json'],
};

async function ensureDocsBuilt() {
  try {
    const result = await execFileAsync(process.execPath, [BUILD_SCRIPT], {
      cwd: ROOT_DIR,
      timeout: 30_000,
      windowsHide: true,
    });
    if (result.stdout.trim()) console.log(result.stdout.trim());
  } catch (error) {
    console.error('Could not build docs site:', error.stderr || error.message);
  }
}

function redactRoot(text) {
  if (!text) return text;
  const variants = new Set([
    JSON.stringify(ROOT_DIR).slice(1, -1),
    ROOT_DIR,
    ROOT_DIR.replaceAll('\\', '/'),
  ]);
  let out = text;
  for (const variant of variants) {
    if (variant) out = out.replaceAll(variant, '.');
  }
  return out;
}

async function runDevkit(args) {
  try {
    const result = await execFileAsync(process.execPath, [CLI_PATH, ...args], {
      cwd: ROOT_DIR,
      timeout: 30_000,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    });
    return {
      exitCode: 0,
      stdout: redactRoot(result.stdout),
      stderr: redactRoot(result.stderr),
    };
  } catch (error) {
    return {
      exitCode: typeof error.code === 'number' ? error.code : 1,
      stdout: redactRoot(String(error.stdout || '')),
      stderr: redactRoot(String(error.stderr || error.message || '')),
    };
  }
}

async function listMarkdownDocs(dir = DOCS_DIR, base = 'docs') {
  const results = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return results;
  }

  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = `${base}/${entry.name}`;
    if (entry.isDirectory()) {
      results.push(...await listMarkdownDocs(fullPath, relPath));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(relPath);
    }
  }
  return results;
}

async function getDocList() {
  const docs = await listMarkdownDocs();
  return ['README.md', ...docs];
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(payload, null, 2)}\n`);
}

function sendText(res, statusCode, content, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(statusCode, { 'Content-Type': contentType });
  res.end(content);
}

const CLI_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>devkit runner</title>
  <meta name="description" content="Run non-interactive @nocap-lab/devkit commands locally.">
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/style.css">
  <script>
    (() => {
      const saved = localStorage.getItem('devkit-docs-theme');
      if (saved !== 'light') document.documentElement.classList.add('dark');
    })();
  </script>
</head>
<body>
  <header class="site-header">
    <div class="header-inner">
      <a class="brand-link" href="/">DevKit Handbook</a>
      <nav class="top-nav" aria-label="Primary">
        <a href="/">Docs</a>
        <a href="/getting-started.html">Getting Started</a>
        <a href="/philosophy.html">Philosophy</a>
        <a href="/safety.html">Safety</a>
      </nav>
      <a class="header-cta" href="https://github.com/NoCap-Lab/devkit" target="_blank" rel="noopener noreferrer">GitHub</a>
    </div>
  </header>
  <main class="article-wrap not-found-main" style="max-width:920px;">
    <article class="prose" style="max-width:none;">
      <h1>CLI Runner</h1>
      <p>Interactive commands (<code>devkit shell</code>, <code>devkit commit</code>, <code>devkit pr</code>, and interactive prompts in <code>devkit start</code>) require a terminal TTY. Non-interactive commands and read-only previews run live against this repository below.</p>
      <div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin:1rem 0;">
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="help">devkit --help</button>
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="version">devkit --version</button>
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="start">devkit start --json</button>
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="init-dry-run">devkit init --dry-run</button>
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="prepare-dry-run">devkit prepare --dry-run</button>
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="prepare-diff">devkit prepare --diff</button>
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="prepare-json">devkit prepare --json</button>
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="verify">devkit verify --json</button>
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="audit">devkit audit --json</button>
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="audit-fix-preview">devkit audit --fix (preview)</button>
        <button type="button" class="copy-btn" style="font-family:var(--font-mono);font-size:0.8rem;padding:0.35rem 0.7rem;" data-cmd="audit-fix-json">devkit audit --fix --json</button>
      </div>
      <div class="code-block">
        <div class="code-toolbar"><span class="code-lang" id="output-meta">Ready</span></div>
        <pre style="white-space:pre-wrap;overflow-wrap:anywhere;"><code id="output">Loading devkit --help...</code></pre>
      </div>
    </article>
  </main>
  <script>
    const outputEl = document.getElementById('output');
    const metaEl = document.getElementById('output-meta');
    async function runCommand(key) {
      metaEl.textContent = 'Running ' + key + '...';
      outputEl.textContent = '';
      try {
        const res = await fetch('/api/run/' + encodeURIComponent(key));
        const data = await res.json();
        metaEl.textContent = data.command + ' (exit code ' + data.exitCode + ')';
        outputEl.textContent = [data.stdout, data.stderr].filter(Boolean).join('\\n') || '(no output)';
      } catch (err) {
        metaEl.textContent = 'Error';
        outputEl.textContent = String(err);
      }
    }
    document.querySelectorAll('button[data-cmd]').forEach((btn) => {
      btn.addEventListener('click', () => runCommand(btn.dataset.cmd));
    });
    runCommand('help');
  </script>
</body>
</html>
`;

async function serveStatic(pathname, res) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return sendJson(res, 400, { error: 'Invalid path' });
  }

  let relPath = decodedPath.replace(/^\/+/, '');
  if (!relPath || relPath.endsWith('/')) {
    relPath = `${relPath}index.html`;
  }

  let target = path.resolve(SITE_DIR, relPath);
  if (!target.startsWith(`${SITE_DIR}${path.sep}`) && target !== SITE_DIR) {
    return sendJson(res, 403, { error: 'Forbidden' });
  }

  try {
    const stat = await fs.stat(target);
    if (stat.isDirectory()) {
      target = path.join(target, 'index.html');
    }
    const data = await fs.readFile(target);
    const ext = path.extname(target).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') {
      return sendJson(res, 500, { error: 'Could not read static asset' });
    }
  }

  try {
    const notFound = await fs.readFile(path.join(SITE_DIR, '404.html'));
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(notFound);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

await ensureDocsBuilt();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  if (pathname === '/health') {
    return sendJson(res, 200, { status: 'ok', service: '@nocap-lab/devkit' });
  }

  if (pathname === '/cli') {
    return sendText(res, 200, CLI_HTML, 'text/html; charset=utf-8');
  }

  if (pathname === '/api/docs') {
    const docs = await getDocList();
    return sendJson(res, 200, { docs });
  }

  if (pathname === '/api/doc') {
    const requested = url.searchParams.get('file') || '';
    const allowedDocs = await getDocList();
    if (!allowedDocs.includes(requested)) {
      return sendJson(res, 404, { error: 'Document not found' });
    }
    const resolved = path.resolve(ROOT_DIR, requested);
    if (!resolved.startsWith(`${ROOT_DIR}${path.sep}`)) {
      return sendJson(res, 403, { error: 'Forbidden' });
    }
    const content = await fs.readFile(resolved, 'utf8');
    return sendText(res, 200, content, 'text/markdown; charset=utf-8');
  }

  if (pathname.startsWith('/api/run/')) {
    const key = pathname.slice('/api/run/'.length);
    if (!Object.hasOwn(ALLOWED_COMMANDS, key)) {
      return sendJson(res, 404, { error: `Unknown command key: ${key}` });
    }
    const args = ALLOWED_COMMANDS[key];
    const result = await runDevkit(args);
    return sendJson(res, 200, {
      command: `devkit ${args.join(' ')}`,
      ...result,
    });
  }

  return serveStatic(pathname, res);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Could not start DevKit server: ${HOST}:${PORT} is already in use. Set PORT to use another port.`);
    process.exitCode = 1;
    return;
  }
  console.error(`Could not start DevKit server: ${error.message}`);
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  console.log(`DevKit documentation preview listening on http://${HOST}:${PORT}`);
  console.log(`CLI runner available at http://${HOST}:${PORT}/cli`);
});
