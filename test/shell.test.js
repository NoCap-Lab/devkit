import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { PassThrough } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseCommandLine, runShell } from '../src/commands/shell.js';

const execFileAsync = promisify(execFile);
const CLI_PATH = path.resolve('bin/devkit.js');

function createShellIo(lines) {
  const queue = [...lines];
  const stdin = new PassThrough();
  const output = [];
  const errors = [];
  const stdout = {
    write: (chunk) => {
      const text = String(chunk);
      output.push(text);
      if (queue.length && text.endsWith('devkit> ')) {
        const next = queue.shift();
        setImmediate(() => stdin.write(`${next}\n`));
      }
    },
  };
  const stderr = { write: (chunk) => errors.push(String(chunk)) };
  return { stdin, stdout, stderr, output, errors };
}

test('parseCommandLine handles quoted strings, escapes, and unclosed quotes', () => {
  assert.deepEqual(parseCommandLine('prepare --pack "general" --diff'), {
    ok: true,
    tokens: ['prepare', '--pack', 'general', '--diff'],
  });
  assert.deepEqual(parseCommandLine("verify '--sequential'"), {
    ok: true,
    tokens: ['verify', '--sequential'],
  });
  assert.equal(parseCommandLine('prepare --pack "unclosed').ok, false);
});

test('runShell stays open across commands, shortcuts, and errors until exit', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'devkit-shell-'));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'shell-demo' }));

  try {
    const dispatched = [];
    const io = createShellIo([
      '2',
      'devkit prepare --diff',
      'fail-cmd',
      'throw-cmd',
      'shell',
      'help',
      'exit',
    ]);

    const exitCode = await runShell({
      cwd: dir,
      interactive: true,
      stdin: io.stdin,
      stdout: io.stdout,
      stderr: io.stderr,
      commandRunner: async (args) => {
        dispatched.push(args);
        if (args[0] === 'fail-cmd') return 1;
        if (args[0] === 'throw-cmd') throw new Error('boom');
        return 0;
      },
    });
    io.stdin.end();

    assert.equal(exitCode, 0);
    assert.deepEqual(dispatched, [
      ['verify'],
      ['prepare', '--diff'],
      ['fail-cmd'],
      ['throw-cmd'],
    ]);

    const outText = io.output.join('');
    assert.match(outText, /DEVKIT — INTERACTIVE SHELL/);
    assert.match(outText, /Project\s+shell-demo/);
    assert.match(outText, /\(command exited with code 1\)/);
    assert.match(outText, /Already inside an interactive DevKit session/);
    assert.match(outText, /Exited DevKit interactive session\./);
    assert.match(io.errors.join(''), /Command failed: boom/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('runShell requires a TTY and CLI exposes shell / -i help and error paths', async () => {
  const nonTtyErr = [];
  const code = await runShell({
    interactive: false,
    stderr: { write: (chunk) => nonTtyErr.push(String(chunk)) },
  });
  assert.equal(code, 2);
  assert.match(nonTtyErr.join(''), /requires an interactive terminal/i);

  const helpShell = await execFileAsync(process.execPath, [CLI_PATH, 'shell', '--help']);
  assert.match(helpShell.stdout, /Usage: devkit shell/);

  const helpFlag = await execFileAsync(process.execPath, [CLI_PATH, '-i', '--help']);
  assert.match(helpFlag.stdout, /devkit --interactive \(-i\)/);

  await assert.rejects(
    execFileAsync(process.execPath, [CLI_PATH, 'shell']),
    (error) => error.code === 2,
  );
  await assert.rejects(
    execFileAsync(process.execPath, [CLI_PATH, 'shell', '--unknown']),
    (error) => error.code === 2,
  );
});
