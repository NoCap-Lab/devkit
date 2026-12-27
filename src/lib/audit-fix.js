import fs from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { extractEnvKeysOnly } from './audit-scan.js';
import { formatUnifiedDiff } from './line-diff.js';

function assertInsideRoot(cwd, relPath) {
  const root = path.resolve(cwd);
  const target = path.resolve(root, relPath);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new Error(`Refusing to write outside project root: ${relPath}`);
  }
  return target;
}

async function readRegularFileSafe(fullPath) {
  try {
    const stat = await fs.lstat(fullPath);
    if (stat.isSymbolicLink()) {
      return { exists: true, symlink: true, content: null };
    }
    if (!stat.isFile()) {
      return { exists: true, symlink: false, notFile: true, content: null };
    }
    const content = await fs.readFile(fullPath, 'utf8');
    return { exists: true, symlink: false, notFile: false, content };
  } catch (error) {
    if (error.code === 'ENOENT') {
      return { exists: false, symlink: false, notFile: false, content: '' };
    }
    throw error;
  }
}

export async function buildEnvExampleCandidate(cwd, undocumentedEnvKeys) {
  const uniqueKeys = [...new Set(undocumentedEnvKeys)]
    .filter((key) => /^[A-Z_][A-Z0-9_]*$/.test(key))
    .sort();
  if (uniqueKeys.length === 0) return null;

  const relPath = '.env.example';
  const targetPath = assertInsideRoot(cwd, relPath);
  const existing = await readRegularFileSafe(targetPath);
  if (existing.symlink || existing.notFile) return null;

  const beforeText = existing.content;
  const alreadyPresent = new Set(extractEnvKeysOnly(beforeText));
  const missingKeys = uniqueKeys.filter((key) => !alreadyPresent.has(key));
  if (missingKeys.length === 0) return null;

  const eol = beforeText.includes('\r\n') ? '\r\n' : '\n';
  const entries = missingKeys.map((key) => `${key}=`).join(eol);

  let afterText;
  if (!existing.exists || beforeText.trim().length === 0) {
    const header = '# Environment variable names (keep secret values out of version control)';
    afterText = `${header}${eol}${entries}${eol}`;
  } else {
    const prefix = beforeText.endsWith('\n') ? beforeText : `${beforeText}${eol}`;
    afterText = `${prefix}${entries}${eol}`;
  }

  const diff = formatUnifiedDiff({
    filePath: relPath,
    beforeText,
    afterText,
    oldLabel: existing.exists ? 'current' : 'new file',
    newLabel: 'proposed',
  });

  return {
    id: 'document-env-keys',
    findingId: 'undocumented-env-var',
    title: `Document ${missingKeys.length} environment variable name(s) in ${relPath}`,
    filePath: relPath,
    isNewFile: !existing.exists,
    keysAdded: missingKeys,
    summary: existing.exists
      ? `Append ${missingKeys.length} key name(s) to ${relPath}: ${missingKeys.join(', ')} (values left blank)`
      : `Create ${relPath} with ${missingKeys.length} key name(s): ${missingKeys.join(', ')} (values left blank)`,
    beforeText,
    afterText,
    diff,
  };
}

export async function buildSafeFixCandidates({ cwd, undocumentedEnvKeys = [] }) {
  const candidates = [];
  const envCandidate = await buildEnvExampleCandidate(cwd, undocumentedEnvKeys);
  if (envCandidate) candidates.push(envCandidate);
  return candidates;
}

export function formatFixPreview(candidates) {
  const lines = [];
  lines.push('');
  lines.push('FIX PREVIEW');
  lines.push('────────────────────────────────────────');

  if (candidates.length === 0) {
    lines.push('  No automatic safe fixes are available for the findings above.');
    lines.push('  Nothing was changed.');
    lines.push('');
    return `${lines.join('\n')}\n`;
  }

  for (const candidate of candidates) {
    lines.push(`  [${candidate.isNewFile ? 'CREATE' : 'UPDATE'}] ${candidate.filePath}`);
    lines.push(`    ${candidate.summary}`);
    lines.push('');
    lines.push(candidate.diff.trimEnd());
    lines.push('');
  }

  return `${lines.join('\n')}\n`;
}

export async function applyFixCandidates(cwd, candidates) {
  const applied = [];
  for (const candidate of candidates) {
    const targetPath = assertInsideRoot(cwd, candidate.filePath);
    await fs.writeFile(targetPath, candidate.afterText, 'utf8');
    applied.push({
      id: candidate.id,
      filePath: candidate.filePath,
      isNewFile: candidate.isNewFile,
      summary: candidate.summary,
    });
  }
  return applied;
}

export async function executeAuditFixFlow({
  cwd,
  fixCandidates,
  hasDevkitConfig,
  interactive,
  stdin,
  stdout,
  stderr,
  runVerifyFn,
}) {
  stdout.write(formatFixPreview(fixCandidates));
  if (fixCandidates.length === 0) return 0;

  if (!interactive) {
    stdout.write('Preview only (non-interactive terminal). No files were changed.\n');
    stdout.write('Run devkit audit --fix in an interactive terminal to review and apply.\n');
    return 0;
  }

  const rl = createInterface({ input: stdin, output: stdout });
  let confirmed = false;
  try {
    const answer = (await rl.question(`Apply ${fixCandidates.length} safe fix(es)? [y/N]: `)).trim().toLowerCase();
    confirmed = answer === 'y' || answer === 'yes';
  } finally {
    rl.close();
  }

  if (!confirmed) {
    stdout.write('Cancelled. No files were changed.\n');
    return 0;
  }

  const applied = await applyFixCandidates(cwd, fixCandidates);
  stdout.write('\nAPPLIED FIXES\n');
  for (const item of applied) {
    stdout.write(`  - ${item.summary}\n`);
  }

  if (!hasDevkitConfig) {
    stdout.write('\nSUMMARY\n');
    stdout.write(`  Applied: ${applied.length} change(s) (${applied.map((item) => item.filePath).join(', ')})\n`);
    stdout.write('  Verify:  Skipped (no devkit.config.mjs found; run devkit init to configure local checks).\n');
    return 0;
  }

  stdout.write('\nRunning devkit verify to validate changes...\n\n');
  try {
    const verifyCode = await runVerifyFn({ cwd, stdout, stderr });
    stdout.write('\nSUMMARY\n');
    stdout.write(`  Applied: ${applied.length} change(s) (${applied.map((item) => item.filePath).join(', ')})\n`);
    if (verifyCode === 0) {
      stdout.write('  Verify:  Passed (all configured checks succeeded).\n');
      return 0;
    }
    stdout.write(`  Verify:  Failed (exit code ${verifyCode}). Review the check output above.\n`);
    return verifyCode;
  } catch (error) {
    stderr.write(`\nCould not run devkit verify: ${error.message}\n`);
    stdout.write('\nSUMMARY\n');
    stdout.write(`  Applied: ${applied.length} change(s) (${applied.map((item) => item.filePath).join(', ')})\n`);
    stdout.write('  Verify:  Could not run (devkit.config.mjs validation failed).\n');
    return 1;
  }
}
