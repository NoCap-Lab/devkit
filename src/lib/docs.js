export const DEFAULT_DOCS_BASE_URL = 'https://nocap-lab.github.io/devkit';

export const DOC_LINKS = {
  // CLI usage
  unknownCommand: {
    path: 'reference/errors.html#unknown-command',
    title: 'Unknown command',
  },
  unknownOption: {
    path: 'reference/errors.html#unknown-option',
    title: 'Unknown option',
  },
  nonInteractiveTty: {
    path: 'reference/errors.html#non-interactive-terminal',
    title: 'Interactive terminal required',
  },

  // Configuration & init
  missingConfig: {
    path: 'reference/errors.html#missing-config',
    title: 'Missing devkit.config.mjs',
  },
  invalidConfig: {
    path: 'reference/errors.html#invalid-config',
    title: 'Invalid devkit.config.mjs',
  },
  invalidPackageJson: {
    path: 'reference/errors.html#invalid-packagejson',
    title: 'Could not read or parse package.json',
  },
  configCreateFailed: {
    path: 'reference/errors.html#config-create-failed',
    title: 'Could not create devkit.config.mjs',
  },

  // Verification checks
  checkFailed: {
    path: 'reference/errors.html#check-failed',
    title: 'Verification check failed',
  },
  checkTimeout: {
    path: 'reference/errors.html#check-timed-out',
    title: 'Verification check timed out',
  },
  spawnError: {
    path: 'reference/errors.html#spawn-error',
    title: 'Could not start check command',
  },

  // Handbook guides for check failure categories
  handbookTests: {
    path: 'handbook/running-tests.html',
    title: 'Running and understanding tests',
  },
  handbookBuild: {
    path: 'handbook/build-errors.html',
    title: 'Understanding build errors',
  },
  handbookTypeScript: {
    path: 'handbook/typescript-errors.html',
    title: 'TypeScript errors in plain language',
  },
  handbookDependencies: {
    path: 'handbook/dependencies.html',
    title: 'Dependency and package-manager problems',
  },
  handbookGit: {
    path: 'handbook/git-workflow.html',
    title: 'Git branches, commits, and pull requests',
  },
  handbookLocalEnv: {
    path: 'handbook/local-environment.html',
    title: 'Troubleshooting local environment issues',
  },
  safetyGuide: {
    path: 'safety.html',
    title: 'Safety & Control',
  },
  technicalDebt: {
    path: 'technical-debt-resolver.html',
    title: 'Technical Debt Resolver',
  },

  // Git & workflow commands
  notGitRepo: {
    path: 'reference/errors.html#not-a-git-repository',
    title: 'Not inside a Git repository',
  },
  detachedHead: {
    path: 'reference/errors.html#detached-head',
    title: 'Detached HEAD state',
  },
  dirtyWorkingTree: {
    path: 'reference/errors.html#dirty-working-tree',
    title: 'Uncommitted changes block the operation',
  },
  branchInvalid: {
    path: 'reference/errors.html#invalid-branch-name',
    title: 'Invalid branch name',
  },
  branchExists: {
    path: 'reference/errors.html#branch-already-exists',
    title: 'Branch already exists locally',
  },
  onBaseBranch: {
    path: 'reference/errors.html#on-base-branch',
    title: 'Switch to a task branch before creating a PR',
  },
  noCommitsAhead: {
    path: 'reference/errors.html#no-commits-ahead',
    title: 'No commits ahead of the base branch',
  },
  noOriginRemote: {
    path: 'reference/errors.html#no-origin-remote',
    title: 'No origin remote configured',
  },
  invalidBaseBranch: {
    path: 'reference/errors.html#invalid-base-branch',
    title: 'Invalid configured base branch',
  },
  remoteBaseMissing: {
    path: 'reference/errors.html#remote-base-missing',
    title: 'Remote base branch not found',
  },
  fastForwardFailed: {
    path: 'reference/errors.html#fast-forward-failed',
    title: 'Could not fast-forward base branch',
  },
  fetchFailed: {
    path: 'reference/errors.html#fetch-failed',
    title: 'Could not fetch from origin',
  },
  commitFailed: {
    path: 'reference/errors.html#commit-failed',
    title: 'Git could not create the commit',
  },
  pushFailed: {
    path: 'reference/errors.html#push-failed',
    title: 'Could not push the branch',
  },
  ghUnavailable: {
    path: 'reference/errors.html#github-cli-unavailable',
    title: 'GitHub CLI unavailable or not authenticated',
  },
};

export function resolveDocsBaseUrl(env = process.env) {
  const override = env?.DEVKIT_DOCS_URL?.trim();
  if (!override) return DEFAULT_DOCS_BASE_URL;
  try {
    const parsed = new URL(override);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_DOCS_BASE_URL;
    }
    return parsed.href.replace(/\/+$/, '');
  } catch {
    return DEFAULT_DOCS_BASE_URL;
  }
}

export function docsUrl(key, env = process.env) {
  const entry = DOC_LINKS[key];
  if (!entry) return null;
  return `${resolveDocsBaseUrl(env)}/${entry.path}`;
}

export function formatDocHint(key, env = process.env) {
  const url = docsUrl(key, env);
  return url ? `Docs: ${url}` : '';
}

export function docKeyForVerifyError(errorMessage = '') {
  const message = String(errorMessage);
  if (/No devkit\.config\.mjs found/i.test(message)) return 'missingConfig';
  if (/devkit\.config\.mjs|checks.*must be an array|Check #\d+/i.test(message)) return 'invalidConfig';
  return 'checkFailed';
}

export function docKeyForInitError(errorMessage = '') {
  const message = String(errorMessage);
  if (/package\.json/i.test(message)) return 'invalidPackageJson';
  if (/Could not create devkit\.config\.mjs/i.test(message)) return 'configCreateFailed';
  return 'invalidConfig';
}

export function docKeyForCheckFailure(result = {}) {
  if (result.status === 'timeout') return 'checkTimeout';
  if (result.error) return 'spawnError';

  const haystack = `${result.name || ''}\n${result.command || ''}\n${result.stderr || ''}\n${result.stdout || ''}`;

  if (/\bTS\d{4}\b|\btsc\b|type[\s-]?check|type error/i.test(haystack)) {
    return 'handbookTypeScript';
  }
  if (/ERR_MODULE_NOT_FOUND|Cannot find module|Cannot find package|ERESOLVE|Missing script:|node_modules|not recognized as an internal or external command|command not found/i.test(haystack)) {
    return 'handbookDependencies';
  }
  if (/AssertionError|ERR_ASSERTION|\bFAIL\b|\bfailing tests?\b|\bnot ok\b|\btest\b.*fail/i.test(haystack)
    || /\btest\b/i.test(`${result.name || ''} ${result.command || ''}`)) {
    return 'handbookTests';
  }
  if (/vite|esbuild|webpack|rollup|SyntaxError|Module build failed|\bbuild\b/i.test(haystack)) {
    return 'handbookBuild';
  }
  return 'checkFailed';
}
