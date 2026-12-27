import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '_site',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'coverage',
  '.cache',
  '.turbo',
  'out',
  '.aistudio',
]);

export const CONFIG_FILE_NAMES = new Set([
  'devkit.config.mjs',
  'tsconfig.json',
  'jsconfig.json',
  'vite.config.js',
  'vite.config.ts',
  'vite.config.mjs',
  'vite.config.mts',
  'vitest.config.js',
  'vitest.config.ts',
  'jest.config.js',
  'jest.config.ts',
  'jest.config.mjs',
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
  'eslint.config.js',
  'eslint.config.mjs',
  'eslint.config.cjs',
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.js',
  '.eslintrc.cjs',
  '.prettierrc',
  '.prettierrc.json',
  'postcss.config.js',
  'postcss.config.cjs',
  'tailwind.config.js',
  'tailwind.config.ts',
]);

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

export function parseGitignore(content) {
  if (!content) return [];
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !line.startsWith('!'))
    .map((line) => line.replace(/^\.\//, ''));
}

export function isGitignored(relPosix, isDir, patterns) {
  const base = path.posix.basename(relPosix);
  for (const raw of patterns) {
    const dirOnly = raw.endsWith('/');
    const cleaned = raw.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!cleaned) continue;
    if (dirOnly && !isDir) continue;
    if (cleaned.includes('*')) {
      const regex = new RegExp(`^${cleaned.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
      if (regex.test(base) || regex.test(relPosix)) return true;
    } else if (relPosix === cleaned || base === cleaned || relPosix.startsWith(`${cleaned}/`)) {
      return true;
    }
  }
  return false;
}

export function extractEnvKeysOnly(content) {
  const keys = new Set();
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (match) keys.add(match[1]);
  }
  return [...keys];
}

export async function collectProjectFiles(cwd, gitignorePatterns, maxFiles) {
  const files = [];
  const envFiles = [];
  const skippedDirs = new Set();
  let truncated = false;

  async function walk(dir) {
    if (files.length >= maxFiles) {
      truncated = true;
      return;
    }
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(dir, entry.name);
      const relPosix = toPosix(path.relative(cwd, fullPath));

      if (entry.isDirectory()) {
        if (DEFAULT_IGNORED_DIRS.has(entry.name) || isGitignored(relPosix, true, gitignorePatterns)) {
          skippedDirs.add(relPosix);
          continue;
        }
        await walk(fullPath);
        if (truncated) return;
      } else if (entry.isFile()) {
        if (entry.name === '.env' || entry.name.startsWith('.env.')) {
          envFiles.push({ fullPath, relPosix, name: entry.name });
          continue;
        }
        if (isGitignored(relPosix, false, gitignorePatterns)) continue;
        if (files.length >= maxFiles) {
          truncated = true;
          return;
        }
        files.push({ fullPath, relPosix, ext: path.extname(entry.name).toLowerCase() });
      }
    }
  }

  await walk(cwd);
  return { files, envFiles, skippedDirs: [...skippedDirs].sort(), truncated };
}
