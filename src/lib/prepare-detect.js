import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';

const execFileAsync = promisify(execFile);

const LOCKFILES = {
  'package-lock.json': 'npm',
  'npm-shrinkwrap.json': 'npm',
  'pnpm-lock.yaml': 'pnpm',
  'yarn.lock': 'yarn',
  'bun.lock': 'bun',
  'bun.lockb': 'bun',
};

const DOC_PATHS = [
  'README.md',
  'docs',
  'CONTRIBUTING.md',
  'CHANGELOG.md',
];

const EDITOR_PATHS = [
  { path: '.vscode', label: 'VS Code workspace config' },
  { path: '.editorconfig', label: 'EditorConfig' },
  { path: '.prettierrc', label: 'Prettier config' },
  { path: '.prettierrc.json', label: 'Prettier config' },
  { path: '.cursor', label: 'Cursor config' },
  { path: '.windsurfrules', label: 'Windsurf rules' },
];

const AGENT_GUIDANCE_PATHS = [
  { path: '.agents/skills', label: 'Agent skills directory (.agents/skills)' },
  { path: 'AGENTS.md', label: 'AGENTS.md' },
  { path: 'CLAUDE.md', label: 'CLAUDE.md' },
  { path: '.github/copilot-instructions.md', label: 'GitHub Copilot instructions' },
  { path: '.cursorrules', label: 'Cursor rules' },
  { path: '.claude', label: 'Claude configuration' },
];

async function pathKind(filePath) {
  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) return 'directory';
    if (stat.isFile()) return 'file';
    return 'other';
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function runCommand(file, args, cwd) {
  try {
    const result = await execFileAsync(file, args, {
      cwd,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
      timeout: 5_000,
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

async function detectGit(cwd) {
  const root = await runCommand('git', ['rev-parse', '--show-toplevel'], cwd);
  if (!root.ok) {
    const reason = root.code === 'ENOENT'
      ? 'Git is not installed or not available in PATH.'
      : 'This folder is not inside a Git repository.';
    return { available: false, reason };
  }

  const [branchResult, statusResult] = await Promise.all([
    runCommand('git', ['branch', '--show-current'], cwd),
    runCommand('git', ['status', '--porcelain'], cwd),
  ]);

  const statusLines = statusResult.ok && statusResult.stdout
    ? statusResult.stdout.split('\n').filter(Boolean)
    : [];

  return {
    available: true,
    root: root.stdout,
    branch: branchResult.ok ? (branchResult.stdout || '(detached HEAD)') : null,
    clean: statusLines.length === 0,
    changedFiles: statusLines.length,
  };
}

async function detectPackageManifest(cwd) {
  const packagePath = path.join(cwd, 'package.json');
  const kind = await pathKind(packagePath);
  if (kind !== 'file') {
    return {
      found: false,
      name: path.basename(cwd),
      packageManager: 'Not detected',
      packageManagerReason: 'no package.json found',
      scripts: [],
      error: null,
    };
  }

  let parsed = null;
  try {
    const raw = await fs.readFile(packagePath, 'utf8');
    parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) parsed = {};
  } catch (error) {
    return {
      found: true,
      name: path.basename(cwd),
      packageManager: 'Not inspected',
      packageManagerReason: 'invalid package.json',
      scripts: [],
      error: error instanceof SyntaxError
        ? 'package.json contains invalid JSON.'
        : `Could not read package.json: ${error.message}`,
    };
  }

  const declared = typeof parsed.packageManager === 'string' && parsed.packageManager.trim()
    ? parsed.packageManager.trim().split('@')[0]
    : null;

  let packageManager = 'Not detected';
  let packageManagerReason = 'no lockfile found';

  if (declared) {
    packageManager = declared;
    packageManagerReason = 'package.json packageManager field';
  } else {
    const found = [];
    for (const [filename, manager] of Object.entries(LOCKFILES)) {
      if ((await pathKind(path.join(cwd, filename))) === 'file') found.push(manager);
    }
    const unique = [...new Set(found)];
    if (unique.length === 1) {
      packageManager = unique[0];
      packageManagerReason = 'lockfile';
    } else if (unique.length > 1) {
      packageManager = 'ambiguous';
      packageManagerReason = `multiple lockfiles (${unique.join(', ')})`;
    }
  }

  const scripts = parsed.scripts && typeof parsed.scripts === 'object'
    ? Object.entries(parsed.scripts)
      .filter(([, value]) => typeof value === 'string' && value.trim())
      .map(([name]) => name)
    : [];

  return {
    found: true,
    name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : path.basename(cwd),
    packageManager,
    packageManagerReason,
    scripts,
    error: null,
  };
}

async function detectEntries(cwd, specs) {
  const found = [];
  for (const spec of specs) {
    const relPath = typeof spec === 'string' ? spec : spec.path;
    const label = typeof spec === 'string' ? spec : spec.label;
    const kind = await pathKind(path.join(cwd, relPath));
    if (kind) found.push({ path: relPath, kind, label });
  }
  return found;
}

async function listExistingSkills(cwd) {
  const skillsDir = path.join(cwd, '.agents', 'skills');
  if ((await pathKind(skillsDir)) !== 'directory') return [];

  let entries;
  try {
    entries = await fs.readdir(skillsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const skills = [];
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillFile = path.join(skillsDir, entry.name, 'SKILL.md');
    if ((await pathKind(skillFile)) === 'file') {
      skills.push(entry.name);
    }
  }
  return skills;
}

export async function detectRepository(cwd = process.cwd()) {
  const [
    git,
    manifest,
    devkitConfigKind,
    docs,
    editorConfigs,
    agentGuidance,
    existingSkills,
  ] = await Promise.all([
    detectGit(cwd),
    detectPackageManifest(cwd),
    pathKind(path.join(cwd, 'devkit.config.mjs')),
    detectEntries(cwd, DOC_PATHS),
    detectEntries(cwd, EDITOR_PATHS),
    detectEntries(cwd, AGENT_GUIDANCE_PATHS),
    listExistingSkills(cwd),
  ]);

  return {
    root: cwd,
    projectName: manifest.name,
    git,
    manifest,
    hasDevkitConfig: devkitConfigKind === 'file',
    docs,
    editorConfigs,
    agentGuidance,
    existingSkills,
  };
}
