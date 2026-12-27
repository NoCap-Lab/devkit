import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';

const execFileAsync = promisify(execFile);

export const SUPPORTED_PACKAGE_MANAGERS = ['npm', 'pnpm', 'yarn', 'bun'];

export const LOCKFILES = [
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
];

export async function pathKind(targetPath) {
  try {
    const stat = await fs.stat(targetPath);
    if (stat.isDirectory()) return 'directory';
    if (stat.isFile()) return 'file';
    return 'other';
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function fileExists(targetPath) {
  return (await pathKind(targetPath)) === 'file';
}

export async function dirExists(targetPath) {
  return (await pathKind(targetPath)) === 'directory';
}

export async function readTextSafe(targetPath) {
  try {
    return await fs.readFile(targetPath, 'utf8');
  } catch {
    return null;
  }
}

export async function runCommand(file, args, cwd, timeout = 5_000) {
  try {
    const result = await execFileAsync(file, args, {
      cwd,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
      timeout,
    });
    return { ok: true, stdout: result.stdout.trim(), stderr: result.stderr.trim() };
  } catch (error) {
    return {
      ok: false,
      code: error.code,
      stdout: String(error.stdout || '').trim(),
      stderr: String(error.stderr || error.message || '').trim(),
    };
  }
}

export async function detectGitState(cwd, { includeUpstream = false } = {}) {
  const root = await runCommand('git', ['rev-parse', '--show-toplevel'], cwd);
  if (!root.ok) {
    const reason = root.code === 'ENOENT'
      ? 'Git is not installed or not available in PATH.'
      : 'This folder is not inside a Git repository.';
    return { available: false, reason };
  }

  const queries = [
    runCommand('git', ['branch', '--show-current'], cwd),
    runCommand('git', ['status', '--porcelain'], cwd),
  ];
  if (includeUpstream) {
    queries.push(runCommand('git', ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], cwd));
  }

  const [branchResult, statusResult, upstreamResult] = await Promise.all(queries);

  if (!branchResult.ok) {
    return {
      available: true,
      root: root.stdout,
      error: 'Could not determine the current branch.',
    };
  }

  const statusLines = statusResult.ok && statusResult.stdout
    ? statusResult.stdout.split('\n').filter(Boolean)
    : [];

  const base = {
    available: true,
    root: root.stdout,
    branch: branchResult.stdout || '(detached HEAD)',
    clean: statusLines.length === 0,
    changedFiles: statusLines.length,
  };

  if (!includeUpstream) return base;

  let sync = { upstream: null, ahead: null, behind: null, note: 'No upstream branch is configured.' };
  if (upstreamResult?.ok) {
    const counts = await runCommand('git', ['rev-list', '--left-right', '--count', `HEAD...${upstreamResult.stdout}`], cwd);
    if (counts.ok) {
      const [ahead, behind] = counts.stdout.split(/\s+/).map(Number);
      sync = { upstream: upstreamResult.stdout, ahead, behind, note: null };
    } else {
      sync = { upstream: upstreamResult.stdout, ahead: null, behind: null, note: 'Could not compare with upstream.' };
    }
  }

  return { ...base, ...sync };
}

export async function detectLockfiles(cwd) {
  const found = [];
  for (const [filename, manager] of LOCKFILES) {
    if (await fileExists(path.join(cwd, filename))) {
      found.push({ name: filename, manager });
    }
  }
  return found;
}

export async function inspectPackageManifest(cwd) {
  const packagePath = path.join(cwd, 'package.json');
  const lockfiles = await detectLockfiles(cwd);
  const uniqueManagers = [...new Set(lockfiles.map((item) => item.manager))];

  if (!(await fileExists(packagePath))) {
    return {
      found: false,
      name: path.basename(cwd),
      parsed: null,
      error: null,
      declaredPackageManager: null,
      lockfiles,
      uniqueManagers,
      scripts: {},
      dependencies: {},
      devDependencies: {},
    };
  }

  let raw;
  try {
    raw = await fs.readFile(packagePath, 'utf8');
  } catch (error) {
    return {
      found: true,
      name: path.basename(cwd),
      parsed: null,
      error: `Could not read package.json: ${error.message}`,
      errorDetail: error.message,
      declaredPackageManager: null,
      lockfiles,
      uniqueManagers,
      scripts: {},
      dependencies: {},
      devDependencies: {},
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) parsed = {};
  } catch (error) {
    return {
      found: true,
      name: path.basename(cwd),
      parsed: null,
      error: 'package.json contains invalid JSON.',
      errorDetail: error.message,
      declaredPackageManager: null,
      lockfiles,
      uniqueManagers,
      scripts: {},
      dependencies: {},
      devDependencies: {},
    };
  }

  const declaredRaw = typeof parsed.packageManager === 'string' && parsed.packageManager.trim()
    ? parsed.packageManager.trim()
    : null;
  const declaredPackageManager = declaredRaw ? declaredRaw.split('@')[0] : null;

  const scripts = parsed.scripts && typeof parsed.scripts === 'object' ? parsed.scripts : {};
  const dependencies = parsed.dependencies && typeof parsed.dependencies === 'object' ? parsed.dependencies : {};
  const devDependencies = parsed.devDependencies && typeof parsed.devDependencies === 'object' ? parsed.devDependencies : {};

  return {
    found: true,
    name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : path.basename(cwd),
    parsed,
    error: null,
    errorDetail: null,
    declaredPackageManager,
    lockfiles,
    uniqueManagers,
    scripts,
    dependencies,
    devDependencies,
  };
}
