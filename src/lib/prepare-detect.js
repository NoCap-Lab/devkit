import fs from 'node:fs/promises';
import path from 'node:path';
import {
  detectGitState,
  inspectPackageManifest,
  pathKind,
} from './project-detect.js';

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

async function summarizeManifest(cwd) {
  const manifest = await inspectPackageManifest(cwd);
  if (!manifest.found) {
    return {
      found: false,
      name: manifest.name,
      packageManager: 'Not detected',
      packageManagerReason: 'no package.json found',
      scripts: [],
      error: null,
    };
  }

  if (manifest.error) {
    return {
      found: true,
      name: manifest.name,
      packageManager: 'Not inspected',
      packageManagerReason: 'invalid package.json',
      scripts: [],
      error: manifest.error,
    };
  }

  let packageManager = 'Not detected';
  let packageManagerReason = 'no lockfile found';

  if (manifest.declaredPackageManager) {
    packageManager = manifest.declaredPackageManager;
    packageManagerReason = 'package.json packageManager field';
  } else if (manifest.uniqueManagers.length === 1) {
    packageManager = manifest.uniqueManagers[0];
    packageManagerReason = 'lockfile';
  } else if (manifest.uniqueManagers.length > 1) {
    packageManager = 'ambiguous';
    packageManagerReason = `multiple lockfiles (${manifest.uniqueManagers.join(', ')})`;
  }

  const scripts = Object.entries(manifest.scripts)
    .filter(([, value]) => typeof value === 'string' && value.trim())
    .map(([name]) => name);

  return {
    found: true,
    name: manifest.name,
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
    detectGitState(cwd),
    summarizeManifest(cwd),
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
