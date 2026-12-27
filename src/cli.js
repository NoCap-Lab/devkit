import { readFileSync } from 'node:fs';
import { runInit } from './commands/init.js';
import { runVerify } from './commands/verify.js';
import { runStart } from './commands/start.js';
import { runCommit } from './commands/commit.js';
import { runPr } from './commands/pr.js';
import { runSync } from './commands/sync.js';
import { runAudit } from './commands/audit.js';
import { runPrepare } from './commands/prepare.js';
import { runShell } from './commands/shell.js';
import {
  docKeyForInitError,
  docKeyForVerifyError,
  docsUrl,
  formatDocHint,
} from './lib/docs.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const VERSION = pkg.version;

const COMMANDS = [
  ['init', 'Create a project-level DevKit configuration'],
  ['prepare', 'Preview and add portable .agents/skills Markdown templates'],
  ['verify', 'Run configured local quality checks'],
  ['audit', 'Inspect project structure, traces, and debt (read-only)'],
  ['start', 'Show a project briefing and offer task-branch setup'],
  ['commit', 'Review changes and create a conventional commit'],
  ['pr', 'Prepare and submit a pull request after confirmation'],
  ['sync', 'Safely synchronize the local base branch'],
  ['shell', 'Launch an optional interactive DevKit session until exit'],
];

function printHelp() {
  console.log('devkit — a lightweight development workflow toolkit');
  console.log('');
  console.log('Usage: devkit <command> [options]');
  console.log('');
  console.log('Commands:');
  for (const [name, description] of COMMANDS) {
    console.log(`  ${name.padEnd(10)} ${description}`);
  }
  console.log('');
  console.log('Options:');
  console.log('  -h, --help         Show help for DevKit or a specific command');
  console.log('  -v, --version      Print the installed DevKit version');
  console.log('  -i, --interactive  Launch an optional interactive DevKit shell until exit');
  console.log('');
  console.log('Quick start (inside any project folder):');
  console.log('  devkit start           Inspect the project and Git state');
  console.log('  devkit init --dry-run  Preview devkit.config.mjs before creating it');
  console.log('  devkit init            Create devkit.config.mjs');
  console.log('  devkit verify          Run configured local checks');
  console.log('  devkit audit           Inspect structure, imports, and deps (read-only)');
  console.log('');
  console.log('Run devkit <command> --help for command-specific help.');
  console.log('AI is optional; core functionality is designed to work without it.');
}

function printInitHelp() {
  console.log('Usage: devkit init [--dry-run]');
  console.log('');
  console.log('Create devkit.config.mjs in the current project directory.');
  console.log('Common package scripts are detected when the package manager is clear.');
  console.log('  --dry-run  Preview the generated config without writing a file');
}

function printPrepareHelp() {
  console.log('Usage: devkit prepare [--dry-run] [--diff] [--apply] [--json] [--pack <name>]');
  console.log('');
  console.log('Inspect the repository and preview portable Markdown templates under .agents/skills/.');
  console.log('Existing files are never overwritten. Git is never initialized automatically.');
  console.log('  --dry-run      Preview the plan without writing files');
  console.log('  --diff         Show unified diffs for locally modified files without writing');
  console.log('  --apply        Write planned new files without an interactive prompt');
  console.log('  --json         Print detection results and the file plan as JSON (no writes)');
  console.log('  --pack <name>  Template pack to plan: general, accessibility, or all (default: all)');
}

function printStartHelp() {
  console.log('Usage: devkit start [--json]');
  console.log('');
  console.log('Inspect the current project, Git state, and associated pull request.');
  console.log('In an interactive terminal, optionally create a task branch.');
  console.log('  --json  Print the briefing as machine-readable JSON (no prompts)');
}

function printVerifyHelp() {
  console.log('Usage: devkit verify [--json] [--sequential]');
  console.log('');
  console.log('Run checks from devkit.config.mjs on this machine.');
  console.log('  --json        Print machine-readable JSON');
  console.log('  --sequential  Run checks one at a time');
}

function printAuditHelp() {
  console.log('Usage: devkit audit [--json] [--fix]');
  console.log('');
  console.log('Run a read-only project inventory, import/alias/dependency trace,');
  console.log('and prioritized technical-debt report without modifying files.');
  console.log('Never reads or prints secret values from .env files.');
  console.log('  --json  Print machine-readable JSON');
  console.log('  --fix   Preview safe fixes (e.g. .env.example keys) and apply only after confirmation');
}

function printCommitHelp() {
  console.log('Usage: devkit commit');
  console.log('');
  console.log('Review changed files, choose what to stage, and create a conventional commit.');
  console.log('The command is interactive and always asks before creating the commit.');
}

function printPrHelp() {
  console.log('Usage: devkit pr');
  console.log('');
  console.log('Inspect the current branch, prepare a pull request from a built-in template,');
  console.log('and ask before pushing or creating anything on GitHub.');
  console.log('GitHub CLI (gh) is optional; without it, DevKit prepares a manual workflow.');
}

function printSyncHelp() {
  console.log('Usage: devkit sync');
  console.log('');
  console.log('Fetch origin and safely update the configured local base branch.');
  console.log('Requires a clean working tree and uses fast-forward-only updates.');
  console.log('Keeps your task branches; it never deletes branches or discards commits.');
}

function printShellHelp() {
  console.log('Usage: devkit shell');
  console.log('   or: devkit --interactive (-i)');
  console.log('');
  console.log('Start an optional interactive DevKit session in the current directory.');
  console.log('The session stays open across commands until you type "exit" (or "quit").');
}

export async function runCli(args = []) {
  const [command, ...options] = args;

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return 0;
  }

  if (command === 'version' || command === '--version' || command === '-v') {
    console.log(`devkit ${VERSION}`);
    return 0;
  }

  if (command === 'shell' || command === '--interactive' || command === '-i') {
    if (options.includes('--help') || options.includes('-h')) {
      printShellHelp();
      return 0;
    }
    if (options.length) {
      console.error(`Unknown shell option(s): ${options.join(', ')}`);
      console.error(formatDocHint('unknownOption'));
      printShellHelp();
      return 2;
    }
    try {
      return await runShell({
        commandRunner: (subArgs) => runCli(subArgs),
      });
    } catch (error) {
      console.error(`devkit shell: ${error.message}`);
      return 1;
    }
  }

  if (command === 'init') {
    if (options.includes('--help') || options.includes('-h')) {
      printInitHelp();
      return 0;
    }
    const unknownOptions = options.filter((option) => option !== '--dry-run');
    if (unknownOptions.length) {
      console.error(`Unknown init option(s): ${unknownOptions.join(', ')}`);
      console.error(formatDocHint('unknownOption'));
      printInitHelp();
      return 2;
    }
    try {
      return await runInit({ dryRun: options.includes('--dry-run') });
    } catch (error) {
      console.error(`devkit init: ${error.message}`);
      console.error(formatDocHint(docKeyForInitError(error.message)));
      return 1;
    }
  }

  if (command === 'prepare') {
    if (options.includes('--help') || options.includes('-h')) {
      printPrepareHelp();
      return 0;
    }
    let dryRun = false;
    let diff = false;
    let apply = false;
    let json = false;
    let pack = 'all';
    const unknownOptions = [];

    for (let i = 0; i < options.length; i += 1) {
      const opt = options[i];
      if (opt === '--dry-run') dryRun = true;
      else if (opt === '--diff') diff = true;
      else if (opt === '--apply') apply = true;
      else if (opt === '--json') json = true;
      else if (opt === '--pack') {
        const next = options[i + 1];
        if (!next || next.startsWith('-')) {
          console.error('Missing value for --pack. Choose one of: general, accessibility, all.');
          console.error(formatDocHint('unknownOption'));
          printPrepareHelp();
          return 2;
        }
        pack = next;
        i += 1;
      } else if (opt.startsWith('--pack=')) {
        pack = opt.slice('--pack='.length);
      } else {
        unknownOptions.push(opt);
      }
    }

    if (unknownOptions.length) {
      console.error(`Unknown prepare option(s): ${unknownOptions.join(', ')}`);
      console.error(formatDocHint('unknownOption'));
      printPrepareHelp();
      return 2;
    }

    if (apply && diff) {
      console.error('Cannot combine --apply and --diff. --diff is strictly read-only.');
      console.error(formatDocHint('unknownOption'));
      printPrepareHelp();
      return 2;
    }

    try {
      return await runPrepare({ dryRun, diff, apply, json, pack });
    } catch (error) {
      if (json) {
        process.stdout.write(`${JSON.stringify({ error: error.message })}\n`);
      } else {
        console.error(`devkit prepare: ${error.message}`);
      }
      return 1;
    }
  }

  if (command === 'start') {
    if (options.includes('--help') || options.includes('-h')) {
      printStartHelp();
      return 0;
    }
    const unknownOptions = options.filter((option) => option !== '--json');
    if (unknownOptions.length) {
      console.error(`Unknown start option(s): ${unknownOptions.join(', ')}`);
      console.error(formatDocHint('unknownOption'));
      printStartHelp();
      return 2;
    }
    try {
      return await runStart({ json: options.includes('--json') });
    } catch (error) {
      console.error(`devkit start: ${error.message}`);
      return 1;
    }
  }

  if (command === 'verify') {
    if (options.includes('--help') || options.includes('-h')) {
      printVerifyHelp();
      return 0;
    }
    const unknownOptions = options.filter((option) => !['--json', '--sequential'].includes(option));
    if (unknownOptions.length) {
      console.error(`Unknown verify option(s): ${unknownOptions.join(', ')}`);
      console.error(formatDocHint('unknownOption'));
      printVerifyHelp();
      return 2;
    }
    try {
      return await runVerify({
        json: options.includes('--json'),
        sequential: options.includes('--sequential'),
      });
    } catch (error) {
      const hintKey = docKeyForVerifyError(error.message);
      if (options.includes('--json')) {
        process.stdout.write(`${JSON.stringify({ error: error.message, docsUrl: docsUrl(hintKey) })}\n`);
      } else {
        console.error(`devkit verify: ${error.message}`);
        console.error(formatDocHint(hintKey));
      }
      return 1;
    }
  }

  if (command === 'audit') {
    if (options.includes('--help') || options.includes('-h')) {
      printAuditHelp();
      return 0;
    }
    const unknownOptions = options.filter((option) => !['--json', '--fix'].includes(option));
    if (unknownOptions.length) {
      console.error(`Unknown audit option(s): ${unknownOptions.join(', ')}`);
      console.error(formatDocHint('unknownOption'));
      printAuditHelp();
      return 2;
    }
    try {
      return await runAudit({
        json: options.includes('--json'),
        fix: options.includes('--fix'),
      });
    } catch (error) {
      if (options.includes('--json')) {
        process.stdout.write(`${JSON.stringify({ error: error.message, docsUrl: docsUrl('technicalDebt') })}\n`);
      } else {
        console.error(`devkit audit: ${error.message}`);
        console.error(formatDocHint('technicalDebt'));
      }
      return 1;
    }
  }

  if (command === 'commit') {
    if (options.includes('--help') || options.includes('-h')) {
      printCommitHelp();
      return 0;
    }
    if (options.length) {
      console.error(`Unknown commit option(s): ${options.join(', ')}`);
      console.error(formatDocHint('unknownOption'));
      printCommitHelp();
      return 2;
    }
    try {
      return await runCommit();
    } catch (error) {
      console.error(`devkit commit: ${error.message}`);
      return 1;
    }
  }

  if (command === 'pr') {
    if (options.includes('--help') || options.includes('-h')) {
      printPrHelp();
      return 0;
    }
    if (options.length) {
      console.error(`Unknown pr option(s): ${options.join(', ')}`);
      console.error(formatDocHint('unknownOption'));
      printPrHelp();
      return 2;
    }
    try {
      return await runPr();
    } catch (error) {
      console.error(`devkit pr: ${error.message}`);
      return 1;
    }
  }

  if (command === 'sync') {
    if (options.includes('--help') || options.includes('-h')) {
      printSyncHelp();
      return 0;
    }
    if (options.length) {
      console.error(`Unknown sync option(s): ${options.join(', ')}`);
      console.error(formatDocHint('unknownOption'));
      printSyncHelp();
      return 2;
    }
    try {
      return await runSync();
    } catch (error) {
      console.error(`devkit sync: ${error.message}`);
      return 1;
    }
  }

  const knownCommand = COMMANDS.find(([name]) => name === command);
  if (knownCommand) {
    console.error(`The '${command}' command is planned but not implemented yet.`);
    return 1;
  }

  console.error(`Unknown command: ${command}`);
  console.error('Run devkit --help to see available commands.');
  console.error(formatDocHint('unknownCommand'));
  return 2;
}
