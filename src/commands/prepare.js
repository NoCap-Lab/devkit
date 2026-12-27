import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { detectRepository } from '../lib/prepare-detect.js';
import { createPreparePlan, serializePlanForJson } from '../lib/prepare-plan.js';
import { resolvePacks } from '../lib/prepare-templates.js';
import { formatUnifiedDiff } from '../lib/line-diff.js';

const execFileAsync = promisify(execFile);

function statusLabel(status) {
  if (status === 'add') return 'ADD';
  if (status === 'skip-unchanged') return 'SKIP (unchanged)';
  if (status === 'skip-modified') return 'SKIP (local edits)';
  return status.toUpperCase();
}

function printDetectionAndPlan(detection, plan, stdout) {
  const line = (label, value) => stdout.write(`  ${label.padEnd(18)} ${value}\n`);

  stdout.write('\nDEVKIT — PREPARE\n');
  stdout.write('────────────────────────────────────────\n');
  line('Project', detection.projectName);
  line(
    'Git',
    detection.git.available
      ? `Repository (${detection.git.branch || 'unknown branch'}, ${detection.git.clean ? 'clean' : `${detection.git.changedFiles} changed path(s)`})`
      : detection.git.reason,
  );
  line(
    'Package manifest',
    detection.manifest.found
      ? (detection.manifest.error ? `Found package.json (${detection.manifest.error})` : 'Found package.json')
      : 'Not found',
  );
  line(
    'Package manager',
    detection.manifest.found
      ? (detection.manifest.error
        ? 'Not inspected'
        : `${detection.manifest.packageManager} (${detection.manifest.packageManagerReason})`)
      : 'Not detected',
  );
  line('DevKit config', detection.hasDevkitConfig ? 'Found devkit.config.mjs' : 'Not found');
  line(
    'Documentation',
    detection.docs.length ? detection.docs.map((item) => item.path).join(', ') : 'None detected',
  );
  line(
    'Editor configs',
    detection.editorConfigs.length
      ? detection.editorConfigs.map((item) => item.path).join(', ')
      : 'None detected',
  );
  line(
    'Agent guidance',
    detection.agentGuidance.length
      ? detection.agentGuidance.map((item) => item.path).join(', ')
      : 'None detected',
  );

  stdout.write(`\nPLANNED FILES (packs: ${plan.packs.join(', ')})\n`);
  for (const item of plan.actions) {
    stdout.write(`  [${statusLabel(item.status)}] ${item.path}\n`);
    stdout.write(`    ${item.reason}\n`);
  }

  stdout.write(
    `\nSummary: ${plan.summary.add} to add, ${plan.summary.skipUnchanged} unchanged, ${plan.summary.skipModified} skipped (local edits).\n`,
  );

  if (plan.warnings.length > 0) {
    stdout.write('\nNOTES\n');
    for (const warning of plan.warnings) {
      stdout.write(`  - ${warning}\n`);
    }
  }
  stdout.write('\n');
}

async function initGitRepository(cwd) {
  try {
    await execFileAsync('git', ['init', '-b', 'main'], {
      cwd,
      windowsHide: true,
      timeout: 5_000,
    });
    return { ok: true, branch: 'main' };
  } catch (error) {
    // Fallback for older Git versions without -b support
    const stderr = String(error.stderr || error.message || '');
    if (/unknown switch|usage: git init/i.test(stderr)) {
      try {
        await execFileAsync('git', ['init'], {
          cwd,
          windowsHide: true,
          timeout: 5_000,
        });
        return { ok: true, branch: 'default Git branch' };
      } catch (fallbackError) {
        return { ok: false, error: String(fallbackError.stderr || fallbackError.message || 'Could not initialize Git.') };
      }
    }
    return { ok: false, error: stderr || 'Could not initialize Git.' };
  }
}

async function applyPlan(cwd, plan, stdout) {
  const created = [];
  const skipped = [];

  for (const item of plan.actions) {
    if (item.status !== 'add') continue;
    const targetPath = path.join(cwd, item.path);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    try {
      await fs.writeFile(targetPath, item.content, { flag: 'wx' });
      created.push(item.path);
    } catch (error) {
      if (error.code === 'EEXIST') {
        skipped.push(item.path);
        continue;
      }
      throw new Error(`Could not write ${item.path}: ${error.message}`);
    }
  }

  for (const relPath of created) {
    stdout.write(`Created ${relPath}\n`);
  }
  for (const relPath of skipped) {
    stdout.write(`Skipped ${relPath} (already exists).\n`);
  }

  return { created, skipped };
}

export async function runPrepare({
  cwd = process.cwd(),
  dryRun = false,
  diff = false,
  apply = false,
  json = false,
  pack = 'all',
  interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY),
  stdin = process.stdin,
  stdout = process.stdout,
  stderr = process.stderr,
} = {}) {
  const packs = resolvePacks(pack);
  const detection = await detectRepository(cwd);
  const plan = await createPreparePlan({ cwd, detection, packs });

  if (json) {
    stdout.write(`${JSON.stringify(serializePlanForJson(detection, plan, { includeDiff: diff }), null, 2)}\n`);
    return 0;
  }

  printDetectionAndPlan(detection, plan, stdout);

  if (diff) {
    const modified = plan.actions.filter((item) => item.status === 'skip-modified');
    if (modified.length === 0) {
      stdout.write('No locally modified template files found (0 skip-modified). Nothing was changed.\n');
      return 0;
    }

    stdout.write('DIFF (local -> current template)\n');
    stdout.write('────────────────────────────────────────\n');
    for (const item of modified) {
      const patch = formatUnifiedDiff({
        filePath: item.path,
        beforeText: item.existingContent,
        afterText: item.content,
        oldLabel: 'local',
        newLabel: 'template',
      });
      stdout.write(patch);
      stdout.write('\n');
    }
    stdout.write('Diff inspection only (--diff). Existing files were left untouched.\n');
    return 0;
  }

  if (plan.summary.add === 0) {
    stdout.write('No new files need to be added. Nothing was changed.\n');
    return 0;
  }

  if (dryRun) {
    stdout.write('Preview only (--dry-run). No files were changed.\n');
    return 0;
  }

  if (!interactive) {
    if (!apply) {
      stdout.write('Preview only (non-interactive terminal). No files were changed.\n');
      stdout.write('Run devkit prepare in an interactive terminal or pass --apply to write the planned files.\n');
      return 0;
    }
    await applyPlan(cwd, plan, stdout);
    stdout.write('\nDone. Review the created Markdown files before committing them.\n');
    return 0;
  }

  const rl = createInterface({ input: stdin, output: stdout });
  try {
    if (!detection.git.available) {
      stdout.write('This folder is not inside a Git repository. DevKit will not run git init automatically.\n');
      stdout.write('  1. Prepare files without Git\n');
      stdout.write('  2. Initialize Git first (branch: main), then prepare files\n');
      stdout.write('  3. Cancel with no changes\n');
      const choice = (await rl.question('Choose an option [1-3]: ')).trim();

      if (choice === '3' || (choice !== '1' && choice !== '2')) {
        stdout.write('Cancelled. No files were changed.\n');
        return 0;
      }

      if (choice === '2') {
        const filesList = plan.actions
          .filter((item) => item.status === 'add')
          .map((item) => `  - ${item.path}`)
          .join('\n');
        stdout.write('\nInitializing Git will create a .git/ directory using initial branch "main".\n');
        stdout.write(`Then DevKit will create:\n${filesList}\n`);
        const confirmGit = (await rl.question('Proceed with git init and file creation? [y/N]: ')).trim().toLowerCase();
        if (confirmGit !== 'y' && confirmGit !== 'yes') {
          stdout.write('Cancelled. No files were changed and Git was not initialized.\n');
          return 0;
        }
        const gitResult = await initGitRepository(cwd);
        if (!gitResult.ok) {
          stderr.write(`Could not initialize Git: ${gitResult.error}\n`);
          stderr.write('No files were created.\n');
          return 1;
        }
        stdout.write(`Initialized Git repository (branch: ${gitResult.branch}).\n`);
        await applyPlan(cwd, plan, stdout);
        stdout.write('\nDone. Review the created Markdown files and commit when ready.\n');
        return 0;
      }
    }

    const confirm = (await rl.question(`Create ${plan.summary.add} planned file(s)? [y/N]: `)).trim().toLowerCase();
    if (confirm !== 'y' && confirm !== 'yes') {
      stdout.write('Cancelled. No files were changed.\n');
      return 0;
    }

    await applyPlan(cwd, plan, stdout);
    stdout.write('\nDone. Review the created Markdown files before committing them.\n');
    return 0;
  } finally {
    rl.close();
  }
}
