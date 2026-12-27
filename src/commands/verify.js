import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { loadConfig } from '../lib/config.js';
import { docKeyForCheckFailure, docsUrl, formatDocHint } from '../lib/docs.js';

const MAX_CAPTURE_BYTES = 1024 * 1024;

function runCheck(check, cwd, defaultTimeout) {
  return new Promise((resolve) => {
    const startedAt = performance.now();
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let spawnError = null;
    let settled = false;

    const child = spawn(check.command, {
      cwd,
      env: process.env,
      shell: true,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const append = (current, chunk) => {
      const remaining = MAX_CAPTURE_BYTES - Buffer.byteLength(current);
      if (remaining <= 0) return current;
      return current + chunk.toString('utf8').slice(0, remaining);
    };

    child.stdout.on('data', (chunk) => { stdout = append(stdout, chunk); });
    child.stderr.on('data', (chunk) => { stderr = append(stderr, chunk); });
    child.on('error', (error) => { spawnError = error.message; });

    const timeoutMs = Number.isFinite(check.timeout) && check.timeout > 0
      ? check.timeout
      : defaultTimeout;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      const forceKill = setTimeout(() => child.kill('SIGKILL'), 2_000);
      forceKill.unref();
    }, timeoutMs);
    timer.unref();

    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const result = {
        name: check.name,
        command: check.command,
        status: timedOut ? 'timeout' : (code === 0 && !spawnError ? 'passed' : 'failed'),
        exitCode: code,
        signal,
        durationMs: Math.round(performance.now() - startedAt),
        stdout,
        stderr,
        error: spawnError,
        outputTruncated: Buffer.byteLength(stdout) >= MAX_CAPTURE_BYTES
          || Buffer.byteLength(stderr) >= MAX_CAPTURE_BYTES,
      };
      if (result.status !== 'passed') {
        result.docsUrl = docsUrl(docKeyForCheckFailure(result));
      }
      resolve(result);
    });
  });
}

export async function runVerify({
  cwd = process.cwd(),
  json = false,
  sequential = false,
  stdout = process.stdout,
  stderr = process.stderr,
} = {}) {
  const config = await loadConfig(cwd);
  const checks = config.checks;
  const results = [];

  if (config.verify.parallel && !sequential) {
    results.push(...await Promise.all(checks.map((check) =>
      runCheck(check, cwd, config.verify.timeout))));
  } else {
    for (const check of checks) {
      results.push(await runCheck(check, cwd, config.verify.timeout));
    }
  }

  const passed = results.filter((result) => result.status === 'passed').length;
  const failed = results.length - passed;
  const summary = {
    total: results.length,
    passed,
    failed,
    durationMs: results.reduce((sum, result) => sum + result.durationMs, 0),
  };

  if (json) {
    stdout.write(`${JSON.stringify({ summary, checks: results }, null, 2)}\n`);
  } else if (results.length === 0) {
    stdout.write('No checks configured. Add commands to devkit.config.mjs.\n');
  } else {
    for (const result of results) {
      const label = result.status === 'passed' ? 'PASS' : result.status.toUpperCase();
      stdout.write(`[${label}] ${result.name} (${result.durationMs}ms)\n`);
      if (result.status !== 'passed') {
        if (result.error) stderr.write(`  ${result.error}\n`);
        if (result.stderr.trim()) stderr.write(`${result.stderr.trimEnd()}\n`);
        if (result.stdout.trim()) stderr.write(`${result.stdout.trimEnd()}\n`);
        if (result.outputTruncated) stderr.write('  Output was truncated after 1 MB per stream.\n');
        stderr.write(`  ${formatDocHint(docKeyForCheckFailure(result))}\n`);
      }
    }
    stdout.write('\n');
    stdout.write(`Verify: ${passed}/${summary.total} passed, ${failed} failed (${summary.durationMs}ms total check time)\n`);
  }

  return failed === 0 ? 0 : 1;
}
