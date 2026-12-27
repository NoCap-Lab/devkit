import fs from 'node:fs/promises';
import path from 'node:path';
import { buildTemplates } from './prepare-templates.js';

function normalizeContent(value) {
  return String(value).replace(/\r\n/g, '\n');
}

async function readIfExists(filePath) {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function createPreparePlan({ cwd = process.cwd(), detection, packs }) {
  const templates = buildTemplates({ detection, packs });
  const actions = [];

  for (const template of templates) {
    const targetPath = path.join(cwd, template.path);
    const existing = await readIfExists(targetPath);

    if (existing === null) {
      actions.push({
        path: template.path,
        pack: template.pack,
        status: 'add',
        reason: template.reason,
        content: template.content,
      });
      continue;
    }

    if (normalizeContent(existing) === normalizeContent(template.content)) {
      actions.push({
        path: template.path,
        pack: template.pack,
        status: 'skip-unchanged',
        reason: 'Already exists and matches the current template.',
        content: template.content,
      });
      continue;
    }

    actions.push({
      path: template.path,
      pack: template.pack,
      status: 'skip-modified',
      reason: 'Already exists with local differences. Left untouched to preserve your edits.',
      content: template.content,
    });
  }

  const summary = {
    add: actions.filter((item) => item.status === 'add').length,
    skipUnchanged: actions.filter((item) => item.status === 'skip-unchanged').length,
    skipModified: actions.filter((item) => item.status === 'skip-modified').length,
  };

  const warnings = [];
  if (!detection.git.available) {
    warnings.push(detection.git.reason);
  }
  if (detection.manifest.error) {
    warnings.push(detection.manifest.error);
  }
  if (detection.existingSkills.length > 0) {
    warnings.push(`Found existing skills in .agents/skills/: ${detection.existingSkills.join(', ')}.`);
  }

  return {
    packs,
    actions,
    summary,
    warnings,
  };
}

export function serializePlanForJson(detection, plan) {
  return {
    detection,
    plan: {
      packs: plan.packs,
      summary: plan.summary,
      warnings: plan.warnings,
      files: plan.actions.map(({ path: filePath, pack, status, reason }) => ({
        path: filePath,
        pack,
        status,
        reason,
      })),
    },
  };
}
