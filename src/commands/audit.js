import fs from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../lib/config.js';
import { runVerify } from './verify.js';
import {
  buildSafeFixCandidates,
  executeAuditFixFlow,
} from '../lib/audit-fix.js';
import {
  dirExists,
  fileExists,
  inspectPackageManifest,
  readTextSafe,
} from '../lib/project-detect.js';
import {
  CONFIG_FILE_NAMES,
  collectProjectFiles,
  extractEnvKeysOnly,
  isGitignored,
  parseGitignore,
} from '../lib/audit-scan.js';
import {
  LARGE_FILE_LINE_THRESHOLD,
  SOURCE_EXTENSIONS,
  hasToolingHint,
  isScriptReferencingPackage,
  loadTsPaths,
  traceSourceFiles,
} from '../lib/audit-trace.js';
import {
  addFinding,
  buildPlan,
  buildSeveritySummary,
  formatHumanReport,
  sortFindings,
} from '../lib/audit-report.js';

function resolveAuditPackageManager(manifest, findings) {
  if (manifest.lockfiles.length === 1) {
    return manifest.lockfiles[0].manager;
  }
  if (manifest.lockfiles.length > 1) {
    addFinding(findings, {
      id: 'ambiguous-lockfiles',
      severity: 'maintenance',
      confidence: 'confirmed',
      title: 'Multiple package-manager lockfiles detected',
      what: `Found ${manifest.lockfiles.map((l) => l.name).join(', ')} in the same project root.`,
      why: 'Mixing lockfiles can cause different developers or CI environments to install different dependency versions.',
      evidence: manifest.lockfiles.map((l) => ({ file: l.name, line: null, detail: `${l.manager} lockfile` })),
      nextStep: 'Confirm which package manager the project uses, then keep one authoritative lockfile.',
      docsKey: 'handbookDependencies',
      verifyWith: 'devkit start --json',
    });
    return `Ambiguous (${manifest.lockfiles.map((l) => l.name).join(', ')})`;
  }
  if (manifest.declaredPackageManager) {
    return manifest.declaredPackageManager;
  }
  return 'Not detected';
}

async function checkDevkitConfig(cwd, hasValidPackage, scriptsCount, findings) {
  try {
    await loadConfig(cwd);
    return true;
  } catch (error) {
    if (await fileExists(path.join(cwd, 'devkit.config.mjs'))) {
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
      return true;
    }
    if (hasValidPackage) {
      addFinding(findings, {
        id: 'missing-devkit-config',
        severity: 'needs-context',
        confidence: 'confirmed',
        title: 'No devkit.config.mjs found',
        what: 'This project does not yet have a DevKit verification configuration.',
        why: 'A local verification config lets you re-run checks consistently after changes.',
        evidence: [{ file: 'package.json', line: null, detail: `${scriptsCount} script(s) available` }],
        nextStep: 'Preview one safely with `devkit init --dry-run`.',
        docsKey: 'missingConfig',
        verifyWith: 'devkit init --dry-run',
      });
    }
    return false;
  }
}

async function checkManifestTargetsAndModules(cwd, pkg, declaredDeps, findings) {
  if (!pkg) return;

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
    if (!(await fileExists(path.resolve(cwd, target)))) {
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

  if (declaredDeps.size > 0 && !(await dirExists(path.join(cwd, 'node_modules')))) {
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

export async function runAudit({
  cwd = process.cwd(),
  json = false,
  fix = false,
  maxFiles = 500,
  interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY),
  stdin = process.stdin,
  stdout = process.stdout,
  stderr = process.stderr,
  runVerifyFn = runVerify,
} = {}) {
  const findings = [];
  const gitignorePatterns = parseGitignore(await readTextSafe(path.join(cwd, '.gitignore')));
  const { files, envFiles, skippedDirs, truncated } = await collectProjectFiles(cwd, gitignorePatterns, maxFiles);
  const existingFiles = new Set(files.map((f) => f.fullPath));

  const manifest = await inspectPackageManifest(cwd);
  if (manifest.error) {
    addFinding(findings, {
      id: 'invalid-package-json',
      severity: 'blocker',
      confidence: 'confirmed',
      title: 'package.json contains invalid JSON',
      what: `Could not parse package.json (${manifest.errorDetail || manifest.error}).`,
      why: 'Package managers and devkit init cannot safely read scripts or dependencies until package.json is valid JSON.',
      evidence: [{ file: 'package.json', line: null, detail: manifest.errorDetail || manifest.error }],
      nextStep: 'Fix the JSON syntax error, then re-run devkit audit.',
      docsKey: 'invalidPackageJson',
      verifyWith: 'devkit init --dry-run',
    });
  }

  const pkg = manifest.parsed;
  const packageManager = resolveAuditPackageManager(manifest, findings);
  const scriptsObj = manifest.scripts;
  const declaredDeps = new Set([
    ...Object.keys(manifest.dependencies),
    ...Object.keys(manifest.devDependencies),
  ]);

  const hasDevkitConfig = await checkDevkitConfig(cwd, Boolean(pkg), Object.keys(scriptsObj).length, findings);
  await checkManifestTargetsAndModules(cwd, pkg, declaredDeps, findings);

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
  for (const envFile of envFiles) {
    const content = await readTextSafe(envFile.fullPath);
    if (content === null) continue;
    if (/example|sample|template/i.test(envFile.name)) {
      for (const key of extractEnvKeysOnly(content)) documentedEnvKeys.add(key);
    } else if (!isGitignored(envFile.relPosix, false, gitignorePatterns)) {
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

  // Scan source files for imports, env variable references, and line counts
  const sourceFiles = files.filter((f) => SOURCE_EXTENSIONS.has(f.ext));
  const {
    importedPackages,
    brokenRelative,
    brokenAliases,
    envRefs,
    largeFiles,
    linesByExtension,
    totalSourceLines,
    importsTraced,
    dynamicImports,
  } = await traceSourceFiles({ cwd, sourceFiles, existingFiles, tsConfig });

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
    if (importedPackages.has(pkgName) || isScriptReferencingPackage(scriptsObj, pkgName) || hasToolingHint(pkgName, configFiles)) {
      continue;
    }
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

  const undocumentedEnvKeys = [];
  const undocumentedEnvEvidence = [];
  for (const [envName, refs] of [...envRefs.entries()].sort()) {
    if (documentedEnvKeys.has(envName)) continue;
    undocumentedEnvKeys.push(envName);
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

  const sortedFindings = sortFindings(findings);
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
      total: sortedFindings.length,
      bySeverity: buildSeveritySummary(sortedFindings),
    },
    findings: sortedFindings,
    plan: buildPlan(sortedFindings),
    limits: [
      'Read-only scan: no files were modified, created, or deleted.',
      'Secret values were never read into the report; only environment variable names were checked.',
      `Static import tracing does not evaluate runtime expressions or bundler virtual modules${truncated ? ` (file scan capped at ${maxFiles} files)` : ''}.`,
      skippedDirs.length
        ? `Excluded folders: ${skippedDirs.slice(0, 8).join(', ')}${skippedDirs.length > 8 ? ` (+${skippedDirs.length - 8} more)` : ''}.`
        : 'No excluded folders encountered.',
    ],
  };

  const fixCandidates = fix
    ? await buildSafeFixCandidates({ cwd, undocumentedEnvKeys })
    : [];

  if (fix) {
    report.mode = 'fix-preview';
    report.fixes = fixCandidates.map(({ id, findingId, title, filePath, isNewFile, summary, diff }) => ({
      id,
      findingId,
      title,
      filePath,
      isNewFile,
      summary,
      diff,
      applied: false,
    }));
  }

  if (json) {
    stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 0;
  }

  stdout.write(formatHumanReport(report));
  if (!fix) return 0;

  return executeAuditFixFlow({
    cwd,
    fixCandidates,
    hasDevkitConfig,
    interactive,
    stdin,
    stdout,
    stderr,
    runVerifyFn,
  });
}
