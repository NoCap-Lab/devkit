import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { PassThrough } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runPrepare } from '../src/commands/prepare.js';

const execFileAsync = promisify(execFile);
const CLI_PATH = path.resolve('bin/devkit.js');

async function withProject(callback) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'devkit-prepare-'));
  try {
    await callback(cwd);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

async function initGit(cwd) {
  await execFileAsync('git', ['init', '-b', 'main'], { cwd });
}

function createInteractiveIo(answers) {
  const queue = [...answers];
  const stdin = new PassThrough();
  const output = [];
  const errors = [];
  const stdout = {
    write: (chunk) => {
      const text = String(chunk);
      output.push(text);
      if (queue.length && /:\s$/.test(text)) {
        const next = queue.shift();
        setImmediate(() => stdin.write(`${next}\n`));
      }
    },
  };
  const stderr = { write: (chunk) => errors.push(String(chunk)) };
  return { stdin, stdout, stderr, output, errors };
}

test('previews a plan as JSON in an empty non-Git directory without modifying files', async () => {
  await withProject(async (cwd) => {
    let output = '';
    const result = await runPrepare({
      cwd,
      json: true,
      interactive: false,
      stdout: { write: (chunk) => { output += chunk; } },
    });
    const report = JSON.parse(output);

    assert.equal(result, 0);
    assert.equal(report.detection.git.available, false);
    assert.equal(report.detection.manifest.found, false);
    assert.equal(report.plan.summary.add, 3);
    assert.equal(report.plan.summary.skipUnchanged, 0);
    assert.equal(report.plan.summary.skipModified, 0);
    assert.ok(report.plan.files.every((file) => file.path.startsWith('.agents/skills/')));
    await assert.rejects(fs.access(path.join(cwd, '.agents')), { code: 'ENOENT' });
    await assert.rejects(fs.access(path.join(cwd, '.git')), { code: 'ENOENT' });
  });
});

test('non-interactive run previews without writing unless --apply is passed', async () => {
  await withProject(async (cwd) => {
    await fs.writeFile(path.join(cwd, 'package.json'), JSON.stringify({ name: 'preview-pkg' }));

    let previewOut = '';
    await runPrepare({
      cwd,
      interactive: false,
      stdout: { write: (chunk) => { previewOut += chunk; } },
    });

    assert.match(previewOut, /Package manifest\s+Found package\.json/);
    assert.match(previewOut, /Package manager\s+Not detected \(no lockfile found\)/);
    assert.match(previewOut, /Preview only \(non-interactive terminal\)/);
    await assert.rejects(fs.access(path.join(cwd, '.agents')), { code: 'ENOENT' });

    let applyOut = '';
    await runPrepare({
      cwd,
      apply: true,
      interactive: false,
      stdout: { write: (chunk) => { applyOut += chunk; } },
    });

    assert.match(applyOut, /Created \.agents\/skills\/repo-workflow\/SKILL\.md/);
    const skill = await fs.readFile(path.join(cwd, '.agents/skills/repo-workflow/SKILL.md'), 'utf8');
    assert.match(skill, /Environment boundaries/);
    await assert.rejects(fs.access(path.join(cwd, '.git')), { code: 'ENOENT' });
  });
});

test('detects Git, manifest scripts, docs, editor configs, and existing agent guidance', async () => {
  await withProject(async (cwd) => {
    await initGit(cwd);
    await fs.writeFile(path.join(cwd, 'package.json'), JSON.stringify({
      name: 'demo-app',
      packageManager: 'npm@10.0.0',
      scripts: { test: 'node --test', build: 'vite build' },
    }));
    await fs.writeFile(path.join(cwd, 'devkit.config.mjs'), 'export default { checks: [] };\n');
    await fs.writeFile(path.join(cwd, 'README.md'), '# Demo\n');
    await fs.writeFile(path.join(cwd, 'AGENTS.md'), '# Existing agents\n');
    await fs.mkdir(path.join(cwd, '.vscode'), { recursive: true });
    await fs.mkdir(path.join(cwd, '.agents/skills/custom-skill'), { recursive: true });
    await fs.writeFile(path.join(cwd, '.agents/skills/custom-skill/SKILL.md'), '# Custom\n');

    let output = '';
    await runPrepare({
      cwd,
      json: true,
      interactive: false,
      stdout: { write: (chunk) => { output += chunk; } },
    });
    const report = JSON.parse(output);

    assert.equal(report.detection.git.available, true);
    assert.equal(report.detection.git.branch, 'main');
    assert.equal(report.detection.projectName, 'demo-app');
    assert.equal(report.detection.hasDevkitConfig, true);
    assert.ok(report.detection.docs.some((entry) => entry.path === 'README.md'));
    assert.ok(report.detection.editorConfigs.some((entry) => entry.path === '.vscode'));
    assert.ok(report.detection.agentGuidance.some((entry) => entry.path === 'AGENTS.md'));
    assert.deepEqual(report.detection.existingSkills, ['custom-skill']);
    assert.ok(report.plan.warnings.some((warning) => warning.includes('custom-skill')));
  });
});

test('interactive non-Git folder offers cancel, prepare without Git, and optional git init', async () => {
  await withProject(async (cwd) => {
    const cancelIo = createInteractiveIo(['3']);
    await runPrepare({ cwd, interactive: true, stdin: cancelIo.stdin, stdout: cancelIo.stdout, stderr: cancelIo.stderr });
    cancelIo.stdin.end();

    assert.match(cancelIo.output.join(''), /Cancelled\. No files were changed/);
    await assert.rejects(fs.access(path.join(cwd, '.git')), { code: 'ENOENT' });
    await assert.rejects(fs.access(path.join(cwd, '.agents')), { code: 'ENOENT' });
  });

  await withProject(async (cwd) => {
    const noGitIo = createInteractiveIo(['1', 'y']);
    await runPrepare({ cwd, interactive: true, stdin: noGitIo.stdin, stdout: noGitIo.stdout, stderr: noGitIo.stderr });
    noGitIo.stdin.end();

    await assert.rejects(fs.access(path.join(cwd, '.git')), { code: 'ENOENT' });
    await fs.access(path.join(cwd, '.agents/skills/safe-changes/SKILL.md'));
  });

  await withProject(async (cwd) => {
    const initIo = createInteractiveIo(['2', 'y']);
    await runPrepare({ cwd, interactive: true, stdin: initIo.stdin, stdout: initIo.stdout, stderr: initIo.stderr });
    initIo.stdin.end();

    const branch = await execFileAsync('git', ['branch', '--show-current'], { cwd });
    assert.equal(branch.stdout.trim(), 'main');
    await fs.access(path.join(cwd, '.agents/skills/accessibility-review/SKILL.md'));
    assert.deepEqual(initIo.errors, []);
  });
});

test('never overwrites locally edited template files and skips unchanged ones', async () => {
  await withProject(async (cwd) => {
    await initGit(cwd);
    const noopOut = { write: () => {} };
    await runPrepare({ cwd, apply: true, interactive: false, stdout: noopOut });

    const workflowPath = path.join(cwd, '.agents/skills/repo-workflow/SKILL.md');
    const customContent = '# Custom local workflow edits\n';
    await fs.writeFile(workflowPath, customContent);

    let output = '';
    await runPrepare({
      cwd,
      json: true,
      interactive: false,
      stdout: { write: (chunk) => { output += chunk; } },
    });
    const report = JSON.parse(output);

    assert.equal(report.plan.summary.add, 0);
    assert.equal(report.plan.summary.skipUnchanged, 2);
    assert.equal(report.plan.summary.skipModified, 1);

    await runPrepare({ cwd, apply: true, interactive: false, stdout: noopOut });
    assert.equal(await fs.readFile(workflowPath, 'utf8'), customContent);
  });
});

test('filters templates by --pack and runs cleanly through the CLI binary', async () => {
  await withProject(async (cwd) => {
    const result = await execFileAsync(process.execPath, [CLI_PATH, 'prepare', '--json', '--pack', 'accessibility'], { cwd });
    const report = JSON.parse(result.stdout);

    assert.deepEqual(report.plan.packs, ['accessibility']);
    assert.equal(report.plan.files.length, 1);
    assert.equal(report.plan.files[0].path, '.agents/skills/accessibility-review/SKILL.md');

    await assert.rejects(
      execFileAsync(process.execPath, [CLI_PATH, 'prepare', '--unknown'], { cwd }),
      (error) => error.code === 2,
    );
  });
});

test('shows unified diffs for skip-modified files with --diff without modifying disk', async () => {
  await withProject(async (cwd) => {
    await initGit(cwd);
    const noopOut = { write: () => {} };
    await runPrepare({ cwd, apply: true, interactive: false, pack: 'general', stdout: noopOut });

    const workflowPath = path.join(cwd, '.agents/skills/repo-workflow/SKILL.md');
    const original = await fs.readFile(workflowPath, 'utf8');
    const customContent = `${original.trimEnd()}\n- Local custom team rule\n`;
    await fs.writeFile(workflowPath, customContent);

    let diffOut = '';
    const exitCode = await runPrepare({
      cwd,
      diff: true,
      interactive: true,
      stdout: { write: (chunk) => { diffOut += chunk; } },
    });

    assert.equal(exitCode, 0);
    assert.match(diffOut, /DIFF \(local -> current template\)/);
    assert.match(diffOut, /--- \.agents\/skills\/repo-workflow\/SKILL\.md \(local\)/);
    assert.match(diffOut, /\+\+\+ \.agents\/skills\/repo-workflow\/SKILL\.md \(template\)/);
    assert.match(diffOut, /^- ?- Local custom team rule$/m);
    assert.match(diffOut, /Diff inspection only \(--diff\)\. Existing files were left untouched\./);
    assert.equal(await fs.readFile(workflowPath, 'utf8'), customContent);
    await assert.rejects(
      fs.access(path.join(cwd, '.agents/skills/accessibility-review/SKILL.md')),
      { code: 'ENOENT' },
    );

    let jsonOut = '';
    await runPrepare({
      cwd,
      diff: true,
      json: true,
      interactive: false,
      stdout: { write: (chunk) => { jsonOut += chunk; } },
    });
    const report = JSON.parse(jsonOut);
    const modifiedEntry = report.plan.files.find((f) => f.path === '.agents/skills/repo-workflow/SKILL.md');
    const addEntry = report.plan.files.find((f) => f.path === '.agents/skills/accessibility-review/SKILL.md');
    assert.equal(modifiedEntry.status, 'skip-modified');
    assert.match(modifiedEntry.diff, /Local custom team rule/);
    assert.equal(addEntry.diff, null);
  });
});

test('prepare --diff handles zero skip-modified files and rejects --apply + --diff via CLI', async () => {
  await withProject(async (cwd) => {
    const result = await execFileAsync(process.execPath, [CLI_PATH, 'prepare', '--diff'], { cwd });
    assert.match(result.stdout, /No locally modified template files found \(0 skip-modified\)\. Nothing was changed\./);
    await assert.rejects(fs.access(path.join(cwd, '.agents')), { code: 'ENOENT' });

    await assert.rejects(
      execFileAsync(process.execPath, [CLI_PATH, 'prepare', '--diff', '--apply'], { cwd }),
      (error) => error.code === 2,
    );
  });
});

