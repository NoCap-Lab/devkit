import fs from 'node:fs/promises';
import path from 'node:path';
import { builtinModules } from 'node:module';
import { loadConfig } from '../lib/config.js';
import { docsUrl } from '../lib/docs.js';

const DEFAULT_IGNORED_DIRS = new Set([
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

const SOURCE_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx']);
const RESOLVE_EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx', '.json'];
const TS_SOURCE_FALLBACK = new Map([
  ['.js', ['.ts', '.tsx', '.js', '.jsx']],
  ['.mjs', ['.mts', '.mjs']],
  ['.cjs', ['.cts', '.cjs']],
]);

const LOCKFILES = [
  ['package-lock.json', 'npm'],
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
];

const CONFIG_FILE_NAMES = new Set([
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

const STANDARD_ENV_VARS = new Set([
  'NODE_ENV',
  'PORT',
  'HOST',
  'HOME',
  'PATH',
  'PWD',
  'USER',
  'SHELL',
  'TERM',
  'TZ',
  'CI',
  'DEBUG',
]);

const CORE_MODULES = new Set(
  builtinModules.flatMap((name) => (name.startsWith('node:') ? [name, name.slice(5)] : [name, `node:${name}`])),
);

const SEVERITY_RANK = {
  blocker: 0,
  'high-risk': 1,
  maintenance: 2,
  cleanup: 3,
  'needs-context': 4,
};

const CONFIDENCE_RANK = {
  confirmed: 0,
  likely: 1,
  'needs-review': 2,
};

const LARGE_FILE_LINE_THRESHOLD = 500;

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

async function fileExists(targetPath) {
  try {
    const stat = await fs.stat(targetPath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function readTextSafe(targetPath) {
  try {
    return await fs.readFile(targetPath, 'utf8');
  } catch {
    return null;
  }
}

function parseGitignore(content) {
  if (!content) return [];
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !line.startsWith('!'))
    .map((line) => line.replace(/^\.\//, ''));
}

function isGitignored(relPosix, isDir, patterns) {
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

function stripJsonCommentsAndTrailingCommas(input) {
  let out = '';
  let inString = false;
  let quote = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];
    if (inString) {
      out += ch;
      if (ch === '\\' && next !== undefined) {
        out += next;
        i += 1;
      } else if (ch === quote) {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < input.length && input[i] !== '\n') i += 1;
      if (i < input.length) out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) {
        if (input[i] === '\n') out += '\n';
        i += 1;
      }
      i += 1;
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function maskCommentsKeepingNewlines(source) {
  let out = '';
  let inString = false;
  let quote = '';
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];
    if (inString) {
      out += ch;
      if (ch === '\\' && next !== undefined) {
        out += next;
        i += 1;
      } else if (ch === quote) {
        inString = false;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inString = true;
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      if (i < source.length) out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        out += source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < source.length) {
        out += '  ';
        i += 1;
      }
      continue;
    }
    out += ch;
  }
  return out;
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function extractImports(source) {
  const masked = maskCommentsKeepingNewlines(source);
  const found = [];
  const patterns = [
    {
      regex: /(?:^|[;\n])\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"\n]+)['"]/g,
      kind: 'static',
    },
    {
      regex: /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
      kind: 'require',
    },
    {
      regex: /\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g,
      kind: 'dynamic',
    },
  ];

  for (const { regex, kind } of patterns) {
    let match;
    while ((match = regex.exec(masked)) !== null) {
      const specifier = match[1].trim();
      if (!specifier || specifier.includes('${')) continue;
      // Avoid matching object/text phrases inside template literals or strings
      if (/\s/.test(specifier)) continue;
      // For bare matches from the import/export regex, ensure it's real syntax
      const line = lineNumberAt(masked, match.index + match[0].indexOf(specifier));
      found.push({ specifier, kind, line });
    }
  }
  return found;
}

function extractEnvVarNamesFromCode(source) {
  const masked = maskCommentsKeepingNewlines(source);
  const vars = [];
  const patterns = [
    /\bprocess\.env\.([A-Z_][A-Z0-9_]*)\b/g,
    /\bprocess\.env\[['"]([A-Z_][A-Z0-9_]*)['"]\]/g,
    /\bimport\.meta\.env\.([A-Z_][A-Z0-9_]*)\b/g,
  ];
  for (const regex of patterns) {
    let match;
    while ((match = regex.exec(masked)) !== null) {
      vars.push({ name: match[1], line: lineNumberAt(masked, match.index) });
    }
  }
  return vars;
}

function extractEnvKeysOnly(content) {
  const keys = new Set();
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (match) keys.add(match[1]);
  }
  return [...keys];
}

function packageNameFromSpecifier(specifier) {
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split('/')[0];
}

async function resolveTargetFile(basePath, existingFiles) {
  if (existingFiles.has(basePath)) return basePath;
  const ext = path.extname(basePath);
  if (ext && TS_SOURCE_FALLBACK.has(ext)) {
    const stem = basePath.slice(0, -ext.length);
    for (const candidateExt of TS_SOURCE_FALLBACK.get(ext)) {
      const candidate = `${stem}${candidateExt}`;
      if (existingFiles.has(candidate)) return candidate;
    }
  }
  for (const candidateExt of RESOLVE_EXTENSIONS) {
    const candidate = `${basePath}${candidateExt}`;
    if (existingFiles.has(candidate)) return candidate;
  }
  for (const candidateExt of RESOLVE_EXTENSIONS) {
    const candidate = path.join(basePath, `index${candidateExt}`);
    if (existingFiles.has(candidate)) return candidate;
  }
  if (await fileExists(basePath)) return basePath;
  return null;
}

async function collectProjectFiles(cwd, gitignorePatterns, maxFiles) {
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
        if (DEFAULT_IGNORED_DIRS.has(entry.name)) {
          skippedDirs.add(relPosix);
          continue;
        }
        if (isGitignored(relPosix, true, gitignorePatterns)) {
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

async function loadTsPaths(cwd) {
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    const fullPath = path.join(cwd, name);
    const raw = await readTextSafe(fullPath);
    if (raw === null) continue;
    try {
      const parsed = JSON.parse(stripJsonCommentsAndTrailingCommas(raw));
      const baseUrl = typeof parsed?.compilerOptions?.baseUrl === 'string'
        ? parsed.compilerOptions.baseUrl
        : '.';
      const pathsObj = parsed?.compilerOptions?.paths && typeof parsed.compilerOptions.paths === 'object'
        ? parsed.compilerOptions.paths
        : {};
      const aliases = [];
      for (const [pattern, targets] of Object.entries(pathsObj)) {
        if (!Array.isArray(targets)) continue;
        aliases.push({ pattern, targets: targets.filter((t) => typeof t === 'string') });
      }
      return { file: name, baseUrl, aliases, parseError: null };
    } catch (error) {
      return { file: name, baseUrl: '.', aliases: [], parseError: error.message };
    }
  }
  return null;
}

function matchAlias(specifier, tsConfig) {
  if (!tsConfig || !tsConfig.aliases.length) return null;
  for (const { pattern, targets } of tsConfig.aliases) {
    if (pattern.includes('*')) {
      const [prefix, suffix] = pattern.split('*');
      if (specifier.startsWith(prefix) && specifier.endsWith(suffix)) {
        const wildcard = specifier.slice(prefix.length, specifier.length - suffix.length);
        return {
          pattern,
          candidates: targets.map((target) => target.replace('*', wildcard)),
        };
      }
    } else if (specifier === pattern) {
      return { pattern, candidates: targets };
    }
  }
  return null;
}

function isScriptReferencingPackage(scripts, pkgName) {
  const escaped = pkgName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(^|[\\s/"'&:;|])${escaped}($|[\\s/"'&:;|])`);
  return Object.values(scripts).some((cmd) => typeof cmd === 'string' && pattern.test(cmd));
}

function hasToolingHint(pkgName, configFiles) {
  if (pkgName.startsWith('@types/')) return true;
  if (pkgName === 'typescript' && configFiles.some((f) => f.includes('tsconfig'))) return true;
  if (pkgName === 'eslint' && configFiles.some((f) => f.includes('eslint'))) return true;
  if (pkgName === 'prettier' && configFiles.some((f) => f.includes('prettier'))) return true;
  if (pkgName === 'vite' && configFiles.some((f) => f.includes('vite.config'))) return true;
  if (pkgName === 'vitest' && configFiles.some((f) => f.includes('vitest.config'))) return true;
  if (pkgName === 'tailwindcss' && configFiles.some((f) => f.includes('tailwind') || f.includes('postcss'))) return true;
  if (pkgName === 'postcss' && configFiles.some((f) => f.includes('postcss'))) return true;
  return false;
}

function addFinding(findings, finding) {
  findings.push({
    ...finding,
    docsUrl: finding.docsKey ? docsUrl(finding.docsKey) : docsUrl('technicalDebt'),
  });
}

function buildPlan(findings) {
  const sorted = [...findings].sort((a, b) => {
    const sevDiff = (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9);
    if (sevDiff !== 0) return sevDiff;
    return (CONFIDENCE_RANK[a.confidence] ?? 9) - (CONFIDENCE_RANK[b.confidence] ?? 9);
  });

  return sorted.map((finding, index) => ({
    priority: index + 1,
    findingId: finding.id,
    severity: finding.severity,
    confidence: finding.confidence,
    title: finding.title,
    areas: [...new Set(finding.evidence.map((item) => item.file).filter(Boolean))],
    why: finding.why,
    risk: finding.severity === 'blocker' || finding.severity === 'high-risk'
      ? 'Review the referenced file carefully before editing to avoid breaking callers.'
      : 'Low immediate risk; keep changes small and scoped to one area.',
    verifyWith: finding.verifyWith || 'devkit verify',
    needsHumanContext: finding.confidence === 'needs-review' || finding.severity === 'needs-context',
  }));
}

function formatHumanReport(report) {
  const lines = [];
  const { inventory, trace, summary, findings, plan, limits } = report;

  lines.push('');
  lines.push('DEVKIT — PROJECT AUDIT (READ-ONLY)');
  lines.push('────────────────────────────────────────');
  lines.push(`  Root             ${inventory.root}`);
  lines.push(`  Files scanned    ${inventory.filesScanned}${inventory.truncated ? ' (capped)' : ''}`);
  lines.push(`  Source files     ${inventory.sourceFiles} (${inventory.totalSourceLines} lines)`);
  lines.push(`  Package manager  ${inventory.packageManager}`);
  lines.push(`  Scripts          ${inventory.scripts.length ? inventory.scripts.join(', ') : 'None found'}`);
  lines.push(`  Configs          ${inventory.configFiles.length ? inventory.configFiles.join(', ') : 'None detected'}`);
  lines.push(`  DevKit config    ${inventory.hasDevkitConfig ? 'Present' : 'Not found'}`);
  lines.push(`  Env keys (names) ${inventory.envKeys.documented.length} documented, ${inventory.envKeys.referencedInCode.length} referenced in code`);

  lines.push('');
  lines.push('TRACE SUMMARY');
  lines.push(`  Imports traced   ${trace.importsTraced} (${trace.dynamicImports} dynamic)`);
  lines.push(`  Broken relative  ${trace.brokenRelativeImports}`);
  lines.push(`  Broken aliases   ${trace.brokenAliasImports}`);
  lines.push(`  Dependencies     ${trace.declaredDependencies} declared, ${trace.unlistedImports} unlisted imports, ${trace.unreferencedCandidates} needing review`);

  lines.push('');
  lines.push(`FINDINGS (${summary.total} total)`);
  if (!findings.length) {
    lines.push('  No evidence-backed issues found in the scanned files.');
  } else {
    for (const finding of findings) {
      lines.push('');
      lines.push(`  [${finding.severity.toUpperCase()} · ${finding.confidence}] ${finding.title}`);
      lines.push(`    What: ${finding.what}`);
      lines.push(`    Why:  ${finding.why}`);
      for (const item of finding.evidence.slice(0, 5)) {
        const loc = item.line ? `${item.file}:${item.line}` : item.file;
        lines.push(`    Ref:  ${loc}${item.detail ? ` — ${item.detail}` : ''}`);
      }
      if (finding.evidence.length > 5) {
        lines.push(`    Ref:  ... and ${finding.evidence.length - 5} more`);
      }
      lines.push(`    Next: ${finding.nextStep}`);
      if (finding.docsUrl) lines.push(`    Docs: ${finding.docsUrl}`);
    }
  }

  if (plan.length) {
    lines.push('');
    lines.push('PRIORITIZED PLAN');
    for (const step of plan.slice(0, 6)) {
      const ctx = step.needsHumanContext ? ' (needs context)' : '';
      lines.push(`  ${step.priority}. ${step.title}${ctx}`);
      lines.push(`     Verify: ${step.verifyWith}`);
    }
    if (plan.length > 6) {
      lines.push(`  ... and ${plan.length - 6} more item(s) in JSON output (--json).`);
    }
  }

  lines.push('');
  lines.push('LIMITS & SAFETY');
  for (const note of limits) {
    lines.push(`  - ${note}`);
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}

export async function runAudit({
  cwd = process.cwd(),
  json = false,
  maxFiles = 500,
  stdout = process.stdout,
} = {}) {
  const findings = [];
  const gitignoreText = await readTextSafe(path.join(cwd, '.gitignore'));
  const gitignorePatterns = parseGitignore(gitignoreText);
  const { files, envFiles, skippedDirs, truncated } = await collectProjectFiles(cwd, gitignorePatterns, maxFiles);
  const existingFiles = new Set(files.map((f) => f.fullPath));

  // Manifest & lockfiles
  const lockfilesFound = [];
  for (const [name, manager] of LOCKFILES) {
    if (await fileExists(path.join(cwd, name))) {
      lockfilesFound.push({ name, manager });
    }
  }

  const pkgPath = path.join(cwd, 'package.json');
  const pkgRaw = await readTextSafe(pkgPath);
  let pkg = null;
  if (pkgRaw !== null) {
    try {
      pkg = JSON.parse(pkgRaw);
    } catch (error) {
      addFinding(findings, {
        id: 'invalid-package-json',
        severity: 'blocker',
        confidence: 'confirmed',
        title: 'package.json contains invalid JSON',
        what: `Could not parse package.json (${error.message}).`,
        why: 'Package managers and devkit init cannot safely read scripts or dependencies until package.json is valid JSON.',
        evidence: [{ file: 'package.json', line: null, detail: error.message }],
        nextStep: 'Fix the JSON syntax error, then re-run devkit audit.',
        docsKey: 'invalidPackageJson',
        verifyWith: 'devkit init --dry-run',
      });
    }
  }

  let packageManager = 'Not detected';
  if (lockfilesFound.length === 1) {
    packageManager = lockfilesFound[0].manager;
  } else if (lockfilesFound.length > 1) {
    packageManager = `Ambiguous (${lockfilesFound.map((l) => l.name).join(', ')})`;
    addFinding(findings, {
      id: 'ambiguous-lockfiles',
      severity: 'maintenance',
      confidence: 'confirmed',
      title: 'Multiple package-manager lockfiles detected',
      what: `Found ${lockfilesFound.map((l) => l.name).join(', ')} in the same project root.`,
      why: 'Mixing lockfiles can cause different developers or CI environments to install different dependency versions.',
      evidence: lockfilesFound.map((l) => ({ file: l.name, line: null, detail: `${l.manager} lockfile` })),
      nextStep: 'Confirm which package manager the project uses, then keep one authoritative lockfile.',
      docsKey: 'handbookDependencies',
      verifyWith: 'devkit start --json',
    });
  } else if (typeof pkg?.packageManager === 'string' && pkg.packageManager.trim()) {
    packageManager = pkg.packageManager.split('@')[0];
  }

  const scriptsObj = pkg?.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {};
  const depsObj = pkg?.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {};
  const devDepsObj = pkg?.devDependencies && typeof pkg.devDependencies === 'object' ? pkg.devDependencies : {};
  const declaredDeps = new Set([...Object.keys(depsObj), ...Object.keys(devDepsObj)]);

  // DevKit config check
  let hasDevkitConfig = false;
  try {
    await loadConfig(cwd);
    hasDevkitConfig = true;
  } catch (error) {
    if (await fileExists(path.join(cwd, 'devkit.config.mjs'))) {
      hasDevkitConfig = true;
      addFinding(findings, {
        id: 'invalid-devkit-config',
        severity: 'blocker',
        confidence: 'confirmed',
        title: 'devkit.config.mjs failed validation',
        what: error.message,
        why: 'devkit verify cannot run local checks until the configuration is valid.',
        evidence: [{ file: 'devkit.config.mjs', line: null, detail: error.message }],
        nextStep: 'Check export default and make sure every check has non-empty name and command strings.',
        docsKey: 'invalidConfig',
        verifyWith: 'devkit verify --sequential',
      });
    } else if (pkg) {
      addFinding(findings, {
        id: 'missing-devkit-config',
        severity: 'needs-context',
        confidence: 'confirmed',
        title: 'No devkit.config.mjs found',
        what: 'This project does not yet have a DevKit verification configuration.',
        why: 'A local verification config lets you re-run checks consistently after changes.',
        evidence: [{ file: 'package.json', line: null, detail: `${Object.keys(scriptsObj).length} script(s) available` }],
        nextStep: 'Preview one safely with `devkit init --dry-run`.',
        docsKey: 'missingConfig',
        verifyWith: 'devkit init --dry-run',
      });
    }
  }

  // Manifest target checks (bin, main, module)
  if (pkg) {
    const manifestTargets = [];
    if (typeof pkg.main === 'string') manifestTargets.push(['main', pkg.main]);
    if (typeof pkg.module === 'string') manifestTargets.push(['module', pkg.module]);
    if (typeof pkg.bin === 'string') {
      manifestTargets.push(['bin', pkg.bin]);
    } else if (pkg.bin && typeof pkg.bin === 'object') {
      for (const [binName, target] of Object.entries(pkg.bin)) {
        if (typeof target === 'string') manifestTargets.push([`bin.${binName}`, target]);
      }
    }
    const missingTargets = [];
    for (const [field, target] of manifestTargets) {
      const resolved = path.resolve(cwd, target);
      if (!(await fileExists(resolved))) {
        missingTargets.push({ file: 'package.json', line: null, detail: `${field} -> ${target} (not found)` });
      }
    }
    if (missingTargets.length) {
      addFinding(findings, {
        id: 'missing-manifest-entry',
        severity: 'blocker',
        confidence: 'confirmed',
        title: 'Package entry point or bin target does not exist',
        what: `${missingTargets.length} path(s) declared in package.json could not be found on disk.`,
        why: 'Consumers or CLI installs fail immediately when main, module, or bin points to a missing file (unless it is built into an ignored folder).',
        evidence: missingTargets,
        nextStep: 'Verify whether these files need a build step first or update the path in package.json.',
        docsKey: 'handbookBuild',
        verifyWith: 'devkit verify',
      });
    }

    if (declaredDeps.size > 0) {
      let hasNodeModules = false;
      try {
        hasNodeModules = (await fs.stat(path.join(cwd, 'node_modules'))).isDirectory();
      } catch {
        hasNodeModules = false;
      }
      if (!hasNodeModules) {
        addFinding(findings, {
          id: 'missing-node-modules',
          severity: 'needs-context',
          confidence: 'confirmed',
          title: 'Dependencies declared but node_modules/ is absent',
          what: `package.json declares ${declaredDeps.size} package(s), but node_modules/ is not present.`,
          why: 'Local builds, linters, and tests typically cannot run until dependencies are installed.',
          evidence: [{ file: 'package.json', line: null, detail: `${declaredDeps.size} declared dependency(ies)` }],
          nextStep: 'Run your project package manager install command before verifying.',
          docsKey: 'handbookDependencies',
          verifyWith: 'devkit verify',
        });
      }
    }
  }

  // Config files & tsconfig paths
  const configFiles = files
    .filter((f) => CONFIG_FILE_NAMES.has(path.posix.basename(f.relPosix)) || /^\.github\/workflows\/.+\.ya?ml$/i.test(f.relPosix))
    .map((f) => f.relPosix);

  const tsConfig = await loadTsPaths(cwd);
  if (tsConfig?.parseError) {
    addFinding(findings, {
      id: 'tsconfig-parse-warning',
      severity: 'maintenance',
      confidence: 'likely',
      title: `Could not parse ${tsConfig.file}`,
      what: `${tsConfig.file} could not be parsed cleanly (${tsConfig.parseError}).`,
      why: 'Path aliases in compilerOptions.paths could not be traced accurately.',
      evidence: [{ file: tsConfig.file, line: null, detail: tsConfig.parseError }],
      nextStep: `Inspect ${tsConfig.file} for syntax issues or advanced JSON features.`,
      docsKey: 'handbookTypeScript',
    });
  }

  // Environment files (KEY NAMES ONLY — never values!)
  const documentedEnvKeys = new Set();
  const realEnvFiles = [];
  for (const envFile of envFiles) {
    const content = await readTextSafe(envFile.fullPath);
    if (content === null) continue;
    const isExample = /example|sample|template/i.test(envFile.name);
    if (isExample) {
      for (const key of extractEnvKeysOnly(content)) documentedEnvKeys.add(key);
    } else {
      realEnvFiles.push(envFile);
      if (!isGitignored(envFile.relPosix, false, gitignorePatterns)) {
        addFinding(findings, {
          id: 'untracked-env-file',
          severity: 'high-risk',
          confidence: 'likely',
          title: 'Local environment file is not listed in .gitignore',
          what: `${envFile.relPosix} exists and does not appear to match an entry in .gitignore.`,
          why: 'Committing local .env files can accidentally expose private tokens or credentials. DevKit did not read or print any values.',
          evidence: [{ file: envFile.relPosix, line: null, detail: 'Values intentionally not inspected' }],
          nextStep: `Confirm ${envFile.relPosix} contains no secrets or add it to .gitignore (keep variable names in .env.example).`,
          docsKey: 'safetyGuide',
        });
      }
    }
  }

  // Scan source files for imports, env variable references, and line counts
  const sourceFiles = files.filter((f) => SOURCE_EXTENSIONS.has(f.ext));
  const importedPackages = new Map();
  const brokenRelative = [];
  const brokenAliases = [];
  const envRefs = new Map();
  const largeFiles = [];
  const linesByExtension = {};
  let totalSourceLines = 0;
  let importsTraced = 0;
  let dynamicImports = 0;

  for (const file of sourceFiles) {
    const content = await readTextSafe(file.fullPath);
    if (content === null) continue;
    const lineCount = content.split(/\r?\n/).length;
    totalSourceLines += lineCount;
    linesByExtension[file.ext] = (linesByExtension[file.ext] || 0) + lineCount;

    if (lineCount >= LARGE_FILE_LINE_THRESHOLD) {
      largeFiles.push({ file: file.relPosix, line: lineCount, detail: `${lineCount} lines` });
    }

    const isTestFile = /(?:^|\/)(?:test|tests|__tests__)\/|\.(?:test|spec)\.[^/]+$/i.test(file.relPosix);
    if (!isTestFile) {
      for (const ref of extractEnvVarNamesFromCode(content)) {
        if (STANDARD_ENV_VARS.has(ref.name)) continue;
        if (!envRefs.has(ref.name)) envRefs.set(ref.name, []);
        envRefs.get(ref.name).push({ file: file.relPosix, line: ref.line });
      }
    }

    const imports = extractImports(content);
    for (const imp of imports) {
      importsTraced += 1;
      if (imp.kind === 'dynamic') dynamicImports += 1;

      if (imp.specifier.startsWith('./') || imp.specifier.startsWith('../')) {
        const cleanSpec = imp.specifier.split(/[?#]/)[0];
        const candidate = path.resolve(path.dirname(file.fullPath), cleanSpec);
        const resolved = await resolveTargetFile(candidate, existingFiles);
        if (!resolved) {
          brokenRelative.push({
            file: file.relPosix,
            line: imp.line,
            detail: `${imp.specifier} (target not found)`,
          });
        }
        continue;
      }

      const aliasMatch = matchAlias(imp.specifier, tsConfig);
      if (aliasMatch) {
        let resolvedAny = false;
        const baseDir = path.resolve(cwd, tsConfig.baseUrl || '.');
        for (const candidateRel of aliasMatch.candidates) {
          const resolved = await resolveTargetFile(path.resolve(baseDir, candidateRel), existingFiles);
          if (resolved) {
            resolvedAny = true;
            break;
          }
        }
        if (!resolvedAny) {
          brokenAliases.push({
            file: file.relPosix,
            line: imp.line,
            detail: `${imp.specifier} via ${aliasMatch.pattern} (target not found)`,
          });
        }
        continue;
      }

      if (CORE_MODULES.has(imp.specifier) || imp.specifier.startsWith('node:')) continue;
      // Ignore URLs and virtual scheme imports
      if (/^[a-z]+:/i.test(imp.specifier)) continue;

      const pkgName = packageNameFromSpecifier(imp.specifier);
      if (!importedPackages.has(pkgName)) importedPackages.set(pkgName, []);
      importedPackages.get(pkgName).push({ file: file.relPosix, line: imp.line });
    }
  }

  if (brokenRelative.length) {
    addFinding(findings, {
      id: 'broken-relative-import',
      severity: 'blocker',
      confidence: 'confirmed',
      title: 'Unresolved relative import(s) found',
      what: `${brokenRelative.length} relative import path(s) could not be matched to a file in the repository.`,
      why: 'Missing or mistyped relative paths cause runtime ERR_MODULE_NOT_FOUND errors or failed builds.',
      evidence: brokenRelative,
      nextStep: 'Check the filename, casing, extension, and relative ../ depth for each listed import.',
      docsKey: 'handbookBuild',
      verifyWith: 'devkit verify',
    });
  }

  if (brokenAliases.length) {
    addFinding(findings, {
      id: 'broken-alias-import',
      severity: 'high-risk',
      confidence: 'likely',
      title: 'Unresolved path-alias import(s) found',
      what: `${brokenAliases.length} import(s) matched a configured path alias in ${tsConfig.file} but no target file was found.`,
      why: 'Mismatched path aliases commonly break builds or type checks after moving files.',
      evidence: brokenAliases,
      nextStep: `Verify the target path and compare against ${tsConfig.file} compilerOptions.paths.`,
      docsKey: 'handbookTypeScript',
      verifyWith: 'devkit verify',
    });
  }

  // Dependency tracing
  const unlistedEvidence = [];
  for (const [pkgName, refs] of importedPackages.entries()) {
    if (!declaredDeps.has(pkgName)) {
      const first = refs[0];
      unlistedEvidence.push({
        file: first.file,
        line: first.line,
        detail: `${pkgName} (${refs.length} import${refs.length === 1 ? '' : 's'})`,
      });
    }
  }
  if (pkg && unlistedEvidence.length) {
    addFinding(findings, {
      id: 'unlisted-package-import',
      severity: 'high-risk',
      confidence: 'likely',
      title: 'Imported package(s) not listed in package.json',
      what: `${unlistedEvidence.length} package(s) are imported in source files but missing from dependencies/devDependencies.`,
      why: 'If a package only resolves transitively or globally, installs can break on another machine or stricter package manager.',
      evidence: unlistedEvidence,
      nextStep: 'Confirm whether each package is a real dependency, a virtual/alias module, or should be added to package.json.',
      docsKey: 'handbookDependencies',
      verifyWith: 'devkit verify',
    });
  }

  const unreferencedCandidates = [];
  for (const pkgName of [...declaredDeps].sort()) {
    if (importedPackages.has(pkgName)) continue;
    if (isScriptReferencingPackage(scriptsObj, pkgName)) continue;
    if (hasToolingHint(pkgName, configFiles)) continue;
    unreferencedCandidates.push({
      file: 'package.json',
      line: null,
      detail: `${pkgName} (no direct import or script match in scanned files)`,
    });
  }
  if (pkg && unreferencedCandidates.length) {
    addFinding(findings, {
      id: 'possibly-unused-dependency',
      severity: 'cleanup',
      confidence: 'needs-review',
      title: 'Declared package(s) not seen in scanned imports or scripts',
      what: `${unreferencedCandidates.length} declared package(s) had no direct import or package script reference in scanned files.`,
      why: 'Unused packages add install weight, but CLI tools, plugins, peer dependencies, or dynamic imports can look unused to static tracing.',
      evidence: unreferencedCandidates,
      nextStep: 'Check config files, plugins, and docs before removing anything manually — DevKit never auto-removes packages.',
      docsKey: 'handbookDependencies',
      verifyWith: 'devkit verify',
    });
  }

  // Undocumented env var references
  const undocumentedEnvEvidence = [];
  for (const [envName, refs] of [...envRefs.entries()].sort()) {
    if (documentedEnvKeys.has(envName)) continue;
    const first = refs[0];
    undocumentedEnvEvidence.push({
      file: first.file,
      line: first.line,
      detail: `${envName} (${refs.length} reference${refs.length === 1 ? '' : 's'})`,
    });
  }
  if (undocumentedEnvEvidence.length) {
    addFinding(findings, {
      id: 'undocumented-env-var',
      severity: 'needs-context',
      confidence: 'needs-review',
      title: 'Environment variable names not documented in .env.example',
      what: `${undocumentedEnvEvidence.length} environment variable name(s) are read in code without appearing in an .env.example file.`,
      why: 'Documenting variable names (never secret values) makes setup easier on new machines. Optional overrides may not require an example entry.',
      evidence: undocumentedEnvEvidence,
      nextStep: 'Confirm which variables are required vs optional, and document required names in .env.example without secrets.',
      docsKey: 'handbookLocalEnv',
    });
  }

  // Large file review signal (explicitly NOT a defect verdict)
  if (largeFiles.length) {
    addFinding(findings, {
      id: 'large-file-review',
      severity: 'needs-context',
      confidence: 'needs-review',
      title: 'Larger source file(s) worth understanding before changing',
      what: `${largeFiles.length} source file(s) have ${LARGE_FILE_LINE_THRESHOLD}+ lines. File length is a review signal, not proof of a bug.`,
      why: 'Larger files are often fine if cohesive, or harder to change safely if they mix unrelated responsibilities.',
      evidence: largeFiles,
      nextStep: 'Before refactoring, list the file’s responsibilities and trace its callers rather than splitting blindly by line count.',
      docsKey: 'technicalDebt',
      verifyWith: 'devkit verify',
    });
  }

  findings.sort((a, b) => {
    const sevDiff = (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9);
    if (sevDiff !== 0) return sevDiff;
    return (CONFIDENCE_RANK[a.confidence] ?? 9) - (CONFIDENCE_RANK[b.confidence] ?? 9);
  });

  const bySeverity = {};
  for (const key of Object.keys(SEVERITY_RANK)) bySeverity[key] = 0;
  for (const finding of findings) bySeverity[finding.severity] = (bySeverity[finding.severity] || 0) + 1;

  const plan = buildPlan(findings);
  const limits = [
    'Read-only scan: no files were modified, created, or deleted.',
    'Secret values were never read into the report; only environment variable names were checked.',
    `Static import tracing does not evaluate runtime expressions or bundler virtual modules${truncated ? ` (file scan capped at ${maxFiles} files)` : ''}.`,
    skippedDirs.length
      ? `Excluded folders: ${skippedDirs.slice(0, 8).join(', ')}${skippedDirs.length > 8 ? ` (+${skippedDirs.length - 8} more)` : ''}.`
      : 'No excluded folders encountered.',
  ];

  const report = {
    mode: 'read-only',
    inventory: {
      root: cwd,
      filesScanned: files.length,
      truncated,
      sourceFiles: sourceFiles.length,
      totalSourceLines,
      linesByExtension,
      packageManager,
      hasPackageJson: Boolean(pkg),
      hasDevkitConfig,
      scripts: Object.keys(scriptsObj),
      configFiles,
      envFilesFound: envFiles.map((e) => e.relPosix),
      envKeys: {
        documented: [...documentedEnvKeys].sort(),
        referencedInCode: [...envRefs.keys()].sort(),
      },
    },
    trace: {
      importsTraced,
      dynamicImports,
      brokenRelativeImports: brokenRelative.length,
      brokenAliasImports: brokenAliases.length,
      declaredDependencies: declaredDeps.size,
      unlistedImports: unlistedEvidence.length,
      unreferencedCandidates: unreferencedCandidates.length,
      tsconfig: tsConfig ? { file: tsConfig.file, baseUrl: tsConfig.baseUrl, aliasCount: tsConfig.aliases.length } : null,
    },
    summary: {
      total: findings.length,
      bySeverity,
    },
    findings,
    plan,
    limits,
  };

  if (json) {
    stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    stdout.write(formatHumanReport(report));
  }

  return 0;
}
