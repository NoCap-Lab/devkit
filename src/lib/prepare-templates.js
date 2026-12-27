export const PREPARE_PACKS = ['general', 'accessibility'];

function formatProjectChecksHint(detection) {
  const { manifest, hasDevkitConfig } = detection;
  const lines = [];

  if (hasDevkitConfig) {
    lines.push('- Run `devkit verify` (configured in `devkit.config.mjs`) before wrapping up changes.');
  }

  if (manifest.found && !manifest.error && manifest.scripts.length > 0) {
    const pm = manifest.packageManager !== 'Not detected' && manifest.packageManager !== 'ambiguous'
      ? manifest.packageManager
      : null;
    const relevant = manifest.scripts.filter((name) => ['test', 'typecheck', 'type-check', 'check:types', 'lint', 'check', 'build'].includes(name));
    const list = relevant.length ? relevant : manifest.scripts.slice(0, 6);
    if (pm) {
      lines.push(`- Available scripts via \`${pm}\`: ${list.map((name) => `\`${pm} run ${name}\``).join(', ')}.`);
    } else {
      lines.push(`- Available package scripts: ${list.map((name) => `\`${name}\``).join(', ')}.`);
    }
  }

  if (!lines.length) {
    lines.push('- Check project documentation and manifests for the repository\'s preferred test, lint, and build commands.');
  }

  return lines.join('\n');
}

function repoWorkflowSkill(detection) {
  const checksHint = formatProjectChecksHint(detection);
  return `---
name: repo-workflow
description: Follow this repository's local verification and Git safety workflow before finishing changes.
---

# Repository Workflow

Use this skill when making, reviewing, or verifying changes in this repository.

## Workflow

1. Inspect the relevant files and existing conventions before editing.
2. Keep changes focused on the task; avoid unrelated refactors or unnecessary dependencies.
3. Run local checks after editing:
${checksHint}
4. Summarize what changed, what was checked, and anything that could not be verified.

## Environment boundaries

- Core checks must work locally without requiring an AI service, API key, or hosted CI.
- If a check command, Git, or a package manager is unavailable in this environment, skip running it and report the limitation clearly.
- Never assume a skipped check passed.
`;
}

function safeChangesSkill() {
  return `---
name: safe-changes
description: Protect uncommitted work, repository configuration, and secrets when editing files or using Git.
---

# Safe Changes

Use this skill whenever modifying files, running scripts, or working with version control.

## Guardrails

- Inspect existing files and working-tree status before writing.
- Preserve uncommitted changes; never run destructive resets, forced checkouts, or silent overwrites.
- Do not commit, push, open pull requests, merge, or delete branches without explicit user approval.
- Never print, hardcode, or copy secret values from \`.env\` files or credentials into code or logs.
- Keep documentation and templates readable as plain Markdown without requiring DevKit or an editor plugin.

## Environment boundaries

- If the folder is not inside a Git repository, do not run \`git init\` automatically; note the state and let the user decide.
- If interactive confirmation is unavailable, preview proposed changes instead of applying destructive or consequential actions.
`;
}

function accessibilityReviewSkill() {
  return `---
name: accessibility-review
description: Review UI markup, styling, and interactive flows for practical accessibility issues.
---

# Accessibility Review

Use this skill when building or reviewing user-facing interfaces, HTML, templates, or frontend components.

## Checklist

1. **Semantics & headings:** Use native landmarks (\`header\`, \`nav\`, \`main\`, \`footer\`), proper button/link elements, and a logical heading hierarchy.
2. **Keyboard & focus:** Ensure interactive controls are reachable with \`Tab\`, operate with \`Enter\`/\`Space\`, keep visible \`:focus-visible\` outlines, and avoid keyboard traps.
3. **Labels & names:** Give every form control a label, icon-only controls an accessible name, and meaningful images useful \`alt\` text (empty \`alt=""\` for decorative images).
4. **Contrast & motion:** Maintain readable text contrast, avoid relying on color alone for status, and respect \`prefers-reduced-motion\` for non-essential animations.
5. **Responsive & zoom:** Confirm content remains usable at narrow viewports and enlarged text sizes without overlapping or clipping controls.

## Environment boundaries

- When a browser, screen reader, or automated accessibility runner is unavailable, perform a static code review only and clearly list what still needs manual verification.
- Skip browser-based checks gracefully instead of inventing results.
`;
}

export function resolvePacks(packOption = 'all') {
  const normalized = String(packOption || 'all').trim().toLowerCase();
  if (normalized === 'all') return [...PREPARE_PACKS];
  if (PREPARE_PACKS.includes(normalized)) return [normalized];
  throw new Error(`Unknown pack '${packOption}'. Choose one of: ${PREPARE_PACKS.join(', ')}, all.`);
}

export function buildTemplates({ detection, packs = PREPARE_PACKS }) {
  const templates = [];

  if (packs.includes('general')) {
    templates.push(
      {
        path: '.agents/skills/repo-workflow/SKILL.md',
        pack: 'general',
        reason: 'Provides portable local verification and change-review steps for editors and agents.',
        content: repoWorkflowSkill(detection),
      },
      {
        path: '.agents/skills/safe-changes/SKILL.md',
        pack: 'general',
        reason: 'Captures Git, secret-handling, and non-destructive editing guardrails.',
        content: safeChangesSkill(),
      },
    );
  }

  if (packs.includes('accessibility')) {
    templates.push({
      path: '.agents/skills/accessibility-review/SKILL.md',
      pack: 'accessibility',
      reason: 'Adds a focused, plain-Markdown accessibility review checklist with static-review boundaries.',
      content: accessibilityReviewSkill(),
    });
  }

  return templates;
}
