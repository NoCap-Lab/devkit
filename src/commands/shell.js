import { createInterface } from 'node:readline/promises';
import { detectGitState, inspectPackageManifest } from '../lib/project-detect.js';

const SHORTCUTS = new Map([
  ['1', ['start']],
  ['2', ['verify']],
  ['3', ['audit']],
  ['4', ['audit', '--fix']],
  ['5', ['prepare']],
  ['6', ['commit']],
  ['7', ['pr']],
  ['8', ['sync']],
  ['9', ['init']],
]);

const EXIT_COMMANDS = new Set(['exit', 'quit', 'q', ':q']);

export function parseCommandLine(input) {
  const tokens = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let hasToken = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (inSingle) {
      if (ch === "'") {
        inSingle = false;
      } else {
        current += ch;
      }
      continue;
    }

    if (inDouble) {
      if (ch === '\\' && i + 1 < input.length) {
        i += 1;
        current += input[i];
      } else if (ch === '"') {
        inDouble = false;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      hasToken = true;
      continue;
    }

    if (ch === '"') {
      inDouble = true;
      hasToken = true;
      continue;
    }

    if (ch === '\\' && i + 1 < input.length) {
      i += 1;
      current += input[i];
      hasToken = true;
      continue;
    }

    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
      continue;
    }

    current += ch;
    hasToken = true;
  }

  if (inSingle || inDouble) {
    return { ok: false, error: 'Unclosed quote in command input.' };
  }

  if (hasToken) {
    tokens.push(current);
  }

  return { ok: true, tokens };
}

function formatMenu() {
  return [
    '  1. start         Inspect project, Git, and PR state',
    '  2. verify        Run configured local quality checks',
    '  3. audit         Inspect project structure and debt (read-only)',
    '  4. audit --fix   Preview & apply safe fixes + verify',
    '  5. prepare       Preview/add portable .agents/skills templates',
    '  6. commit        Review changes & create a conventional commit',
    '  7. pr            Prepare or open a pull request',
    '  8. sync          Safely fast-forward local base branch',
    '  9. init          Create devkit.config.mjs',
    '',
    'Type a command (e.g. "verify --sequential", "prepare --diff") or number [1-9].',
    'Built-ins: help · clear · exit (or quit)',
  ].join('\n');
}

async function promptShellLine(stdin, stdout) {
  const rl = createInterface({ input: stdin, output: stdout });
  let interrupted = false;

  const onSigint = () => {
    interrupted = true;
    rl.close();
  };
  rl.on('SIGINT', onSigint);

  try {
    const line = await rl.question('\ndevkit> ');
    return { eof: false, interrupted: false, line };
  } catch {
    if (interrupted) {
      return { eof: false, interrupted: true, line: '' };
    }
    return { eof: true, interrupted: false, line: '' };
  } finally {
    rl.removeListener('SIGINT', onSigint);
    rl.close();
  }
}

export async function runShell({
  cwd = process.cwd(),
  interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY),
  stdin = process.stdin,
  stdout = process.stdout,
  stderr = process.stderr,
  commandRunner = null,
} = {}) {
  if (!interactive) {
    stderr.write('devkit shell requires an interactive terminal (TTY). Run a single command such as `devkit start` instead.\n');
    return 2;
  }

  const execCommand = commandRunner || (async (subArgs) => {
    const { runCli } = await import('../cli.js');
    return runCli(subArgs);
  });

  const [manifest, git] = await Promise.all([
    inspectPackageManifest(cwd),
    detectGitState(cwd),
  ]);

  const gitSummary = git.available
    ? `${git.branch || 'unknown branch'} (${git.clean ? 'clean' : `${git.changedFiles} changed path(s)`})`
    : 'Not a Git repository';

  stdout.write('\nDEVKIT — INTERACTIVE SHELL\n');
  stdout.write('────────────────────────────────────────\n');
  stdout.write(`  Project   ${manifest.name}\n`);
  stdout.write(`  Git       ${gitSummary}\n\n`);
  stdout.write(`${formatMenu()}\n`);

  while (true) {
    const result = await promptShellLine(stdin, stdout);

    if (result.interrupted) {
      stdout.write('\nType "exit" or "quit" to leave the DevKit interactive session.\n');
      continue;
    }

    if (result.eof) {
      stdout.write('\nExited DevKit interactive session.\n');
      return 0;
    }

    const trimmed = result.line.trim();
    if (!trimmed) continue;

    const lower = trimmed.toLowerCase();
    if (EXIT_COMMANDS.has(lower)) {
      stdout.write('Exited DevKit interactive session.\n');
      return 0;
    }

    if (lower === 'help' || lower === '?' || lower === 'menu') {
      stdout.write(`\n${formatMenu()}\n`);
      continue;
    }

    if (lower === 'clear' || lower === 'cls') {
      if (stdout.isTTY) stdout.write('\x1b[2J\x1b[0f');
      stdout.write('DEVKIT — INTERACTIVE SHELL\n');
      stdout.write('────────────────────────────────────────\n');
      continue;
    }

    let tokens;
    if (SHORTCUTS.has(trimmed)) {
      tokens = [...SHORTCUTS.get(trimmed)];
    } else {
      const parsed = parseCommandLine(trimmed);
      if (!parsed.ok) {
        stderr.write(`${parsed.error}\n`);
        continue;
      }
      tokens = parsed.tokens;
    }

    if (tokens[0] === 'devkit') {
      tokens = tokens.slice(1);
    }

    if (tokens.length === 0) continue;

    if (EXIT_COMMANDS.has(tokens[0].toLowerCase())) {
      stdout.write('Exited DevKit interactive session.\n');
      return 0;
    }

    if (tokens[0] === 'shell' || tokens[0] === '-i' || tokens[0] === '--interactive') {
      stdout.write('Already inside an interactive DevKit session. Type "exit" to leave.\n');
      continue;
    }

    try {
      const exitCode = await execCommand(tokens);
      if (Number.isInteger(exitCode) && exitCode !== 0) {
        stdout.write(`(command exited with code ${exitCode})\n`);
      }
    } catch (error) {
      stderr.write(`Command failed: ${error.message}\n`);
    }
  }
}
