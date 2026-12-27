import path from 'node:path';
import { builtinModules } from 'node:module';
import { fileExists, readTextSafe } from './project-detect.js';

export const SOURCE_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx']);
const RESOLVE_EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx', '.json'];
const TS_SOURCE_FALLBACK = new Map([
  ['.js', ['.ts', '.tsx', '.js', '.jsx']],
  ['.mjs', ['.mts', '.mjs']],
  ['.cjs', ['.cts', '.cjs']],
]);

export const CORE_MODULES = new Set(
  builtinModules.flatMap((name) => (name.startsWith('node:') ? [name, name.slice(5)] : [name, `node:${name}`])),
);

export function stripJsonCommentsAndTrailingCommas(input) {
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

export function extractImports(source) {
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
      if (/\s/.test(specifier)) continue;
      const line = lineNumberAt(masked, match.index + match[0].indexOf(specifier));
      found.push({ specifier, kind, line });
    }
  }
  return found;
}

export function extractEnvVarNamesFromCode(source) {
  const masked = maskCommentsKeepingNewlines(source);
  const vars = [];
  const patterns = [
    { regex: /\bprocess\.env\.([A-Z_][A-Z0-9_]*)\b/g, kind: 'process' },
    { regex: /\bprocess\.env\[['"]([A-Z_][A-Z0-9_]*)['"]\]/g, kind: 'process' },
    { regex: /\bimport\.meta\.env\.([A-Z_][A-Z0-9_]*)\b/g, kind: 'import.meta' },
  ];
  for (const { regex, kind } of patterns) {
    let match;
    while ((match = regex.exec(masked)) !== null) {
      vars.push({ name: match[1], line: lineNumberAt(masked, match.index), kind });
    }
  }
  return vars;
}

export function packageNameFromSpecifier(specifier) {
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split('/')[0];
}

export async function resolveTargetFile(basePath, existingFiles) {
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

export async function loadTsPaths(cwd) {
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

export function matchAlias(specifier, tsConfig) {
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

export function isScriptReferencingPackage(scripts, pkgName) {
  const escaped = pkgName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(^|[\\s/"'&:;|])${escaped}($|[\\s/"'&:;|])`);
  return Object.values(scripts).some((cmd) => typeof cmd === 'string' && pattern.test(cmd));
}

export function hasToolingHint(pkgName, configFiles) {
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

export const STANDARD_ENV_VARS = new Set([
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

export const VITE_BUILTIN_META_ENV_VARS = new Set([
  'BASE_URL',
  'DEV',
  'MODE',
  'PROD',
  'SSR',
]);

export const LARGE_FILE_LINE_THRESHOLD = 500;

export async function traceSourceFiles({
  cwd,
  sourceFiles,
  existingFiles,
  tsConfig,
  largeFileLineThreshold = LARGE_FILE_LINE_THRESHOLD,
}) {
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

    if (lineCount >= largeFileLineThreshold) {
      largeFiles.push({ file: file.relPosix, line: lineCount, detail: `${lineCount} lines` });
    }

    const isTestFile = /(?:^|\/)(?:test|tests|__tests__)\/|\.(?:test|spec)\.[^/]+$/i.test(file.relPosix);
    if (!isTestFile) {
      for (const ref of extractEnvVarNamesFromCode(content)) {
        if (STANDARD_ENV_VARS.has(ref.name)) continue;
        if (ref.kind === 'import.meta' && VITE_BUILTIN_META_ENV_VARS.has(ref.name)) continue;
        if (!envRefs.has(ref.name)) envRefs.set(ref.name, []);
        envRefs.get(ref.name).push({ file: file.relPosix, line: ref.line });
      }
    }

    for (const imp of extractImports(content)) {
      importsTraced += 1;
      if (imp.kind === 'dynamic') dynamicImports += 1;

      if (imp.specifier.startsWith('./') || imp.specifier.startsWith('../')) {
        const cleanSpec = imp.specifier.split(/[?#]/)[0];
        const candidate = path.resolve(path.dirname(file.fullPath), cleanSpec);
        if (!(await resolveTargetFile(candidate, existingFiles))) {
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
        const baseDir = path.resolve(cwd, tsConfig.baseUrl || '.');
        let resolvedAny = false;
        for (const candidateRel of aliasMatch.candidates) {
          if (await resolveTargetFile(path.resolve(baseDir, candidateRel), existingFiles)) {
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

      if (CORE_MODULES.has(imp.specifier) || imp.specifier.startsWith('node:') || /^[a-z]+:/i.test(imp.specifier)) {
        continue;
      }

      const pkgName = packageNameFromSpecifier(imp.specifier);
      if (!importedPackages.has(pkgName)) importedPackages.set(pkgName, []);
      importedPackages.get(pkgName).push({ file: file.relPosix, line: imp.line });
    }
  }

  return {
    importedPackages,
    brokenRelative,
    brokenAliases,
    envRefs,
    largeFiles,
    linesByExtension,
    totalSourceLines,
    importsTraced,
    dynamicImports,
  };
}

