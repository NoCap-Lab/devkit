import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runAudit } from '../src/commands/audit.js';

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
