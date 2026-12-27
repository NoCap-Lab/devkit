import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { PassThrough } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runAudit } from '../src/commands/audit.js';
import { buildSafeFixCandidates } from '../src/lib/audit-fix.js';

const execFileAsync = promisify(execFile);

async function makeFixture(files) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'devkit-audit-'));
  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(dir, relPath);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
  }
  return dir;
}

async function captureAudit(cwd, options = {}) {
  let output = '';
  const code = await runAudit({
    cwd,
    stdout: { write: (chunk) => { output += String(chunk); } },
    ...options,
  });
  return { code, output };
}

test('runs read-only inventory without modifying files or exposing .env values', async () => {
  const secretValue = 'super-secret-token-should-never-appear-12345';
  const cwd = await makeFixture({
    'package.json': JSON.stringify({
      name: 'demo-app',
      type: 'module',
      scripts: { test: 'node --test' },
      dependencies: {},
    }, null, 2),
    'devkit.config.mjs': 'export default { checks: [{ name: "Tests", command: "npm test" }] };\n',
    'package-lock.json': '{}\n',
    '.env': `API_TOKEN=${secretValue}\n`,
    '.env.example': 'API_TOKEN=\n',
    'src/index.js': 'export const token = process.env.API_TOKEN;\n',
  });

  try {
    const before = await fs.readdir(cwd);
    const { code, output } = await captureAudit(cwd, { json: true });
    assert.equal(code, 0);
    assert.equal(output.includes(secretValue), false, 'Secret value must never appear in audit output');

    const report = JSON.parse(output);
    assert.equal(report.mode, 'read-only');
    assert.equal(report.inventory.packageManager, 'npm');
    assert.equal(report.inventory.hasDevkitConfig, true);
    assert.deepEqual(report.inventory.envKeys.documented, ['API_TOKEN']);
    assert.deepEqual(report.inventory.envKeys.referencedInCode, ['API_TOKEN']);
    assert.ok(report.findings.some((f) => f.id === 'untracked-env-file' && f.severity === 'high-risk'));

    const after = await fs.readdir(cwd);
    assert.deepEqual(after, before);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('traces broken relative imports, tsconfig path aliases, and manifest entry points', async () => {
  const cwd = await makeFixture({
    'package.json': JSON.stringify({
      name: 'alias-demo',
      type: 'module',
      main: 'src/missing-entry.js',
      scripts: { build: 'echo build' },
    }, null, 2),
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        baseUrl: '.',
        paths: {
          '@/*': ['src/*'],
        },
      },
    }),
    'src/helper.ts': 'export const ok = true;\n',
    'src/app.ts': [
      "import { ok } from '@/helper';",
      "import { nope } from '@/does-not-exist';",
      "import './missing-relative.js';",
      "export const ready = ok && nope;",
    ].join('\n'),
  });

  try {
    const { code, output } = await captureAudit(cwd, { json: true });
    assert.equal(code, 0);
    const report = JSON.parse(output);

    assert.equal(report.trace.brokenRelativeImports, 1);
    assert.equal(report.trace.brokenAliasImports, 1);
    assert.ok(report.findings.some((f) => f.id === 'broken-relative-import' && f.severity === 'blocker' && f.confidence === 'confirmed'));
    assert.ok(report.findings.some((f) => f.id === 'broken-alias-import' && f.severity === 'high-risk' && f.confidence === 'likely'));
    assert.ok(report.findings.some((f) => f.id === 'missing-manifest-entry' && f.severity === 'blocker'));
    assert.equal(report.plan[0].severity, 'blocker');
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('distinguishes imported, script-used, unlisted, and unreferenced dependencies', async () => {
  const cwd = await makeFixture({
    'package.json': JSON.stringify({
      name: 'deps-demo',
      type: 'module',
      scripts: { lint: 'eslint .' },
      dependencies: {
        usedPkg: '^1.0.0',
        unusedLooking: '^1.0.0',
      },
      devDependencies: {
        eslint: '^9.0.0',
      },
    }, null, 2),
    'node_modules/.keep': '',
    'src/index.js': [
      "import a from 'usedPkg';",
      "import b from '@scope/unlisted';",
      "import path from 'node:path';",
      '// import fake from "commented-out-pkg";',
      'console.log(a, b, path);',
    ].join('\n'),
  });

  try {
    const { code, output } = await captureAudit(cwd, { json: true });
    assert.equal(code, 0);
    const report = JSON.parse(output);

    const unlisted = report.findings.find((f) => f.id === 'unlisted-package-import');
    assert.ok(unlisted);
    assert.match(unlisted.evidence[0].detail, /@scope\/unlisted/);
    assert.equal(unlisted.evidence.some((e) => e.detail.includes('commented-out-pkg')), false);

    const unused = report.findings.find((f) => f.id === 'possibly-unused-dependency');
    assert.ok(unused);
    assert.equal(unused.confidence, 'needs-review');
    assert.ok(unused.evidence.some((e) => e.detail.includes('unusedLooking')));
    assert.equal(unused.evidence.some((e) => e.detail.includes('eslint')), false);
    assert.equal(unused.evidence.some((e) => e.detail.includes('usedPkg')), false);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('flags large files as needs-context review signals and runs cleanly via CLI', async () => {
  const bigFile = Array.from({ length: 520 }, (_, i) => `export const line${i} = ${i};`).join('\n');
  const cwd = await makeFixture({
    'package.json': JSON.stringify({ name: 'big-demo', type: 'module' }, null, 2),
    'package-lock.json': '{}\n',
    'yarn.lock': '\n',
    'src/big.js': bigFile,
  });

  try {
    const { code, output } = await captureAudit(cwd, { json: false });
    assert.equal(code, 0);
    assert.match(output, /DEVKIT — PROJECT AUDIT \(READ-ONLY\)/);
    assert.match(output, /Multiple package-manager lockfiles detected/);
    assert.match(output, /not proof of a bug/i);

    const cliResult = await execFileAsync(process.execPath, ['bin/devkit.js', 'audit', '--json']);
    const parsed = JSON.parse(cliResult.stdout);
    assert.equal(parsed.mode, 'read-only');
    assert.equal(parsed.trace.brokenRelativeImports, 0);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

function createInteractiveIo(answers) {
  const queue = [...answers];
  const stdin = new PassThrough();
  const output = [];
  const errors = [];
  const stdout = {
    write: (chunk) => {
      const text = String(chunk);
      output.push(text);
      if (queue.length && /:\s$/.test(text)) {
        const next = queue.shift();
        setImmediate(() => stdin.write(`${next}\n`));
      }
    },
  };
  const stderr = { write: (chunk) => errors.push(String(chunk)) };
  return { stdin, stdout, stderr, output, errors };
}

test('buildSafeFixCandidates proposes .env.example key names only and skips already-documented keys', async () => {
  const cwd = await makeFixture({
    '.env.example': 'EXISTING_KEY=\n',
  });

  try {
    const candidates = await buildSafeFixCandidates({
      cwd,
      undocumentedEnvKeys: ['EXISTING_KEY', 'NEW_API_URL', 'NEW_AUTH_SECRET'],
    });
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].filePath, '.env.example');
    assert.equal(candidates[0].isNewFile, false);
    assert.deepEqual(candidates[0].keysAdded, ['NEW_API_URL', 'NEW_AUTH_SECRET']);
    assert.equal(candidates[0].afterText, 'EXISTING_KEY=\nNEW_API_URL=\nNEW_AUTH_SECRET=\n');
    assert.match(candidates[0].diff, /^\+NEW_API_URL=$/m);
    assert.match(candidates[0].diff, /^\+NEW_AUTH_SECRET=$/m);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('audit --fix previews without writing in non-interactive and --json modes, and respects cancel', async () => {
  const secretValue = 'do-not-leak-secret-9876';
  const cwd = await makeFixture({
    'package.json': JSON.stringify({ name: 'fix-preview-demo', type: 'module' }, null, 2),
    '.env': `API_KEY=${secretValue}\n`,
    '.gitignore': '.env\n',
    'src/app.js': 'export const cfg = [process.env.API_KEY, process.env.PUBLIC_URL];\n',
  });

  try {
    const nonInteractive = await captureAudit(cwd, { fix: true, interactive: false });
    assert.equal(nonInteractive.code, 0);
    assert.match(nonInteractive.output, /FIX PREVIEW/);
    assert.match(nonInteractive.output, /\+API_KEY=/);
    assert.match(nonInteractive.output, /\+PUBLIC_URL=/);
    assert.match(nonInteractive.output, /Preview only \(non-interactive terminal\)\. No files were changed\./);
    assert.equal(nonInteractive.output.includes(secretValue), false);
    await assert.rejects(fs.access(path.join(cwd, '.env.example')), { code: 'ENOENT' });

    const jsonCli = await execFileAsync(
      process.execPath,
      [path.resolve('bin/devkit.js'), 'audit', '--fix', '--json'],
      { cwd },
    );
    const report = JSON.parse(jsonCli.stdout);
    assert.equal(report.mode, 'fix-preview');
    assert.equal(report.fixes.length, 1);
    assert.equal(report.fixes[0].applied, false);
    assert.equal(jsonCli.stdout.includes(secretValue), false);
    await assert.rejects(fs.access(path.join(cwd, '.env.example')), { code: 'ENOENT' });

    const cancelIo = createInteractiveIo(['n']);
    const cancelCode = await runAudit({
      cwd,
      fix: true,
      interactive: true,
      stdin: cancelIo.stdin,
      stdout: cancelIo.stdout,
      stderr: cancelIo.stderr,
    });
    cancelIo.stdin.end();
    assert.equal(cancelCode, 0);
    assert.match(cancelIo.output.join(''), /Cancelled\. No files were changed\./);
    await assert.rejects(fs.access(path.join(cwd, '.env.example')), { code: 'ENOENT' });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('audit --fix applies confirmed edits and runs devkit verify automatically', async () => {
  const secretValue = 'secret-token-value-never-written';
  const passDir = await makeFixture({
    'package.json': JSON.stringify({ name: 'fix-verify-pass', type: 'module' }, null, 2),
    'devkit.config.mjs': 'export default { checks: [{ name: "Pass", command: "node -e \\"process.exit(0)\\"" }] };\n',
    '.env': `SERVICE_TOKEN=${secretValue}\n`,
    '.gitignore': '.env\n',
    'src/app.js': 'export const token = process.env.SERVICE_TOKEN;\n',
  });

  const failDir = await makeFixture({
    'package.json': JSON.stringify({ name: 'fix-verify-fail', type: 'module' }, null, 2),
    'devkit.config.mjs': 'export default { checks: [{ name: "Fail", command: "node -e \\"process.exit(2)\\"" }] };\n',
    '.env.example': 'EXISTING=1\n',
    'src/app.js': 'export const endpoint = process.env.WEBHOOK_URL;\n',
  });

  try {
    const passIo = createInteractiveIo(['y']);
    const passCode = await runAudit({
      cwd: passDir,
      fix: true,
      interactive: true,
      stdin: passIo.stdin,
      stdout: passIo.stdout,
      stderr: passIo.stderr,
    });
    passIo.stdin.end();

    assert.equal(passCode, 0);
    const passOut = passIo.output.join('');
    assert.match(passOut, /APPLIED FIXES/);
    assert.match(passOut, /Running devkit verify to validate changes/);
    assert.match(passOut, /\[PASS\] Pass/);
    assert.match(passOut, /Verify:\s+Passed/);
    const createdEnvExample = await fs.readFile(path.join(passDir, '.env.example'), 'utf8');
    assert.match(createdEnvExample, /^SERVICE_TOKEN=$/m);
    assert.equal(createdEnvExample.includes(secretValue), false);

    const failIo = createInteractiveIo(['y']);
    const failCode = await runAudit({
      cwd: failDir,
      fix: true,
      interactive: true,
      stdin: failIo.stdin,
      stdout: failIo.stdout,
      stderr: failIo.stderr,
    });
    failIo.stdin.end();

    assert.equal(failCode, 1);
    const failOut = failIo.output.join('');
    assert.match(failOut, /\[FAILED\] Fail/);
    assert.match(failOut, /Verify:\s+Failed \(exit code 1\)/);
    const updatedEnvExample = await fs.readFile(path.join(failDir, '.env.example'), 'utf8');
    assert.equal(updatedEnvExample, 'EXISTING=1\nWEBHOOK_URL=\n');
  } finally {
    await fs.rm(passDir, { recursive: true, force: true });
    await fs.rm(failDir, { recursive: true, force: true });
  }
});

test('ignores Vite built-in import.meta.env properties while still flagging custom variables', async () => {
  const cwd = await makeFixture({
    'package.json': JSON.stringify({ name: 'vite-env-demo', type: 'module' }, null, 2),
    'src/main.tsx': [
      'if (import.meta.env.PROD && !import.meta.env.DEV && !import.meta.env.SSR) {',
      '  console.log(import.meta.env.MODE, import.meta.env.BASE_URL, import.meta.env.VITE_API_BASE);',
      '}',
    ].join('\n'),
  });

  try {
    const { code, output } = await captureAudit(cwd, { json: true });
    assert.equal(code, 0);
    const report = JSON.parse(output);
    assert.deepEqual(report.inventory.envKeys.referencedInCode, ['VITE_API_BASE']);
    const envFinding = report.findings.find((f) => f.id === 'undocumented-env-var');
    assert.ok(envFinding);
    assert.equal(envFinding.evidence.length, 1);
    assert.match(envFinding.evidence[0].detail, /^VITE_API_BASE /);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});


