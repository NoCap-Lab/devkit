import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  detectGitState,
  detectLockfiles,
  inspectPackageManifest,
} from '../src/lib/project-detect.js';

const execFileAsync = promisify(execFile);

async function withTempDir(callback) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'devkit-detect-'));
  try {
    await callback(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('inspectPackageManifest handles missing package.json and no lockfiles', async () => {
  await withTempDir(async (cwd) => {
    const manifest = await inspectPackageManifest(cwd);
    assert.equal(manifest.found, false);
    assert.equal(manifest.name, path.basename(cwd));
    assert.equal(manifest.error, null);
    assert.equal(manifest.declaredPackageManager, null);
    assert.deepEqual(manifest.lockfiles, []);
    assert.deepEqual(manifest.uniqueManagers, []);
    assert.deepEqual(manifest.scripts, {});
  });
});

test('inspectPackageManifest reports invalid JSON cleanly without throwing', async () => {
  await withTempDir(async (cwd) => {
    await fs.writeFile(path.join(cwd, 'package.json'), '{ invalid json');
    const manifest = await inspectPackageManifest(cwd);
    assert.equal(manifest.found, true);
    assert.equal(manifest.parsed, null);
    assert.equal(manifest.error, 'package.json contains invalid JSON.');
    assert.ok(manifest.errorDetail);
  });
});

test('inspectPackageManifest parses packageManager field, scripts, dependencies, and multiple lockfiles', async () => {
  await withTempDir(async (cwd) => {
    await fs.writeFile(path.join(cwd, 'package.json'), JSON.stringify({
      name: '@scope/demo-pkg',
      packageManager: 'pnpm@9.1.0',
      scripts: { test: 'node --test' },
      dependencies: { chalk: '^5.0.0' },
      devDependencies: { eslint: '^9.0.0' },
    }));
    await fs.writeFile(path.join(cwd, 'package-lock.json'), '{}');
    await fs.writeFile(path.join(cwd, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n');

    const lockfiles = await detectLockfiles(cwd);
    assert.deepEqual(lockfiles, [
      { name: 'package-lock.json', manager: 'npm' },
      { name: 'pnpm-lock.yaml', manager: 'pnpm' },
    ]);

    const manifest = await inspectPackageManifest(cwd);
    assert.equal(manifest.found, true);
    assert.equal(manifest.name, '@scope/demo-pkg');
    assert.equal(manifest.error, null);
    assert.equal(manifest.declaredPackageManager, 'pnpm');
    assert.deepEqual(manifest.uniqueManagers, ['npm', 'pnpm']);
    assert.deepEqual(manifest.scripts, { test: 'node --test' });
    assert.deepEqual(manifest.dependencies, { chalk: '^5.0.0' });
    assert.deepEqual(manifest.devDependencies, { eslint: '^9.0.0' });
  });
});

test('detectGitState distinguishes non-Git directories from Git repos with optional upstream info', async () => {
  await withTempDir(async (cwd) => {
    const nonGit = await detectGitState(cwd);
    assert.equal(nonGit.available, false);
    assert.match(nonGit.reason, /not inside a Git repository/i);

    await execFileAsync('git', ['init', '-b', 'main'], { cwd });
    await fs.writeFile(path.join(cwd, 'README.md'), '# Temp\n');

    const basicGit = await detectGitState(cwd);
    assert.equal(basicGit.available, true);
    assert.equal(basicGit.branch, 'main');
    assert.equal(basicGit.clean, false);
    assert.equal(basicGit.changedFiles, 1);
    assert.equal('upstream' in basicGit, false);

    const withUpstream = await detectGitState(cwd, { includeUpstream: true });
    assert.equal(withUpstream.available, true);
    assert.equal(withUpstream.upstream, null);
    assert.equal(withUpstream.note, 'No upstream branch is configured.');
  });
});
