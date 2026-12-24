import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  DEFAULT_DOCS_BASE_URL,
  DOC_LINKS,
  docKeyForCheckFailure,
  docKeyForInitError,
  docKeyForVerifyError,
  docsUrl,
  formatDocHint,
  resolveDocsBaseUrl,
} from '../src/lib/docs.js';

const execFileAsync = promisify(execFile);

test('resolves default docs URL and sanitizes DEVKIT_DOCS_URL override', () => {
  assert.equal(resolveDocsBaseUrl({}), DEFAULT_DOCS_BASE_URL);
  assert.equal(
    resolveDocsBaseUrl({ DEVKIT_DOCS_URL: 'https://docs.example.com/devkit///' }),
    'https://docs.example.com/devkit',
  );
  assert.equal(
    resolveDocsBaseUrl({ DEVKIT_DOCS_URL: 'http://localhost:3000/' }),
    'http://localhost:3000',
  );
  assert.equal(
    resolveDocsBaseUrl({ DEVKIT_DOCS_URL: 'javascript:alert(1)' }),
    DEFAULT_DOCS_BASE_URL,
  );
  assert.equal(
    resolveDocsBaseUrl({ DEVKIT_DOCS_URL: 'not-a-url' }),
    DEFAULT_DOCS_BASE_URL,
  );
});

test('builds full docs URLs and single-line hints for every registry key', () => {
  for (const key of Object.keys(DOC_LINKS)) {
    const url = docsUrl(key, {});
    assert.ok(url && url.startsWith(`${DEFAULT_DOCS_BASE_URL}/`), `Invalid URL for ${key}`);
    assert.equal(formatDocHint(key, {}), `Docs: ${url}`);
  }
  assert.equal(docsUrl('doesNotExist'), null);
  assert.equal(formatDocHint('doesNotExist'), '');
});

test('maps verify and init error messages to specific doc keys', () => {
  assert.equal(docKeyForVerifyError('No devkit.config.mjs found in /tmp.'), 'missingConfig');
  assert.equal(docKeyForVerifyError('Check #1 must include non-empty name and command.'), 'invalidConfig');
  assert.equal(docKeyForVerifyError('Something unexpected'), 'checkFailed');
  assert.equal(docKeyForInitError('package.json contains invalid JSON.'), 'invalidPackageJson');
  assert.equal(docKeyForInitError('Could not create devkit.config.mjs: EACCES'), 'configCreateFailed');
});

test('classifies check failures into targeted handbook or error anchors', () => {
  assert.equal(docKeyForCheckFailure({ status: 'timeout' }), 'checkTimeout');
  assert.equal(docKeyForCheckFailure({ status: 'failed', error: 'spawn ENOENT' }), 'spawnError');
  assert.equal(
    docKeyForCheckFailure({ status: 'failed', name: 'Typecheck', stderr: 'error TS2322: Type string is not assignable' }),
    'handbookTypeScript',
  );
  assert.equal(
    docKeyForCheckFailure({ status: 'failed', name: 'Run', stderr: "ERR_MODULE_NOT_FOUND: Cannot find package 'foo'" }),
    'handbookDependencies',
  );
  assert.equal(
    docKeyForCheckFailure({ status: 'failed', name: 'Unit tests', stdout: 'AssertionError [ERR_ASSERTION]: 1 !== 2' }),
    'handbookTests',
  );
  assert.equal(
    docKeyForCheckFailure({ status: 'failed', name: 'Build', stderr: 'vite build failed: SyntaxError' }),
    'handbookBuild',
  );
  assert.equal(
    docKeyForCheckFailure({ status: 'failed', name: 'Custom script', stderr: 'exit 1' }),
    'checkFailed',
  );
});

test('CLI prints a Docs URL when given an unknown command or option', async () => {
  await assert.rejects(
    execFileAsync(process.execPath, ['bin/devkit.js', 'does-not-exist']),
    (error) => {
      assert.equal(error.code, 2);
      assert.match(error.stderr, /Docs: https:\/\/nocap-lab\.github\.io\/devkit\/reference\/errors\.html#unknown-command/);
      return true;
    },
  );

  await assert.rejects(
    execFileAsync(process.execPath, ['bin/devkit.js', 'verify', '--bogus']),
    (error) => {
      assert.equal(error.code, 2);
      assert.match(error.stderr, /Docs: https:\/\/nocap-lab\.github\.io\/devkit\/reference\/errors\.html#unknown-option/);
      return true;
    },
  );
});
