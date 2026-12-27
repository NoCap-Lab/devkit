import { docsUrl } from './docs.js';

export const SEVERITY_RANK = {
  blocker: 0,
  'high-risk': 1,
  maintenance: 2,
  cleanup: 3,
  'needs-context': 4,
};

export const CONFIDENCE_RANK = {
  confirmed: 0,
  likely: 1,
  'needs-review': 2,
};

export function addFinding(findings, finding) {
  findings.push({
    ...finding,
    docsUrl: finding.docsKey ? docsUrl(finding.docsKey) : docsUrl('technicalDebt'),
  });
}

export function sortFindings(findings) {
  return [...findings].sort((a, b) => {
    const sevDiff = (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9);
    if (sevDiff !== 0) return sevDiff;
    return (CONFIDENCE_RANK[a.confidence] ?? 9) - (CONFIDENCE_RANK[b.confidence] ?? 9);
  });
}

export function buildSeveritySummary(findings) {
  const bySeverity = {};
  for (const key of Object.keys(SEVERITY_RANK)) bySeverity[key] = 0;
  for (const finding of findings) bySeverity[finding.severity] = (bySeverity[finding.severity] || 0) + 1;
  return bySeverity;
}

export function buildPlan(findings) {
  return sortFindings(findings).map((finding, index) => ({
    priority: index + 1,
    findingId: finding.id,
    severity: finding.severity,
    confidence: finding.confidence,
    title: finding.title,
    areas: [...new Set(finding.evidence.map((item) => item.file).filter(Boolean))],
    why: finding.why,
    risk: finding.severity === 'blocker' || finding.severity === 'high-risk'
      ? 'Review the referenced file carefully before editing to avoid breaking callers.'
      : 'Low immediate risk; keep changes small and scoped to one area.',
    verifyWith: finding.verifyWith || 'devkit verify',
    needsHumanContext: finding.confidence === 'needs-review' || finding.severity === 'needs-context',
  }));
}

export function formatHumanReport(report) {
  const lines = [];
  const { inventory, trace, summary, findings, plan, limits } = report;

  lines.push('');
  lines.push('DEVKIT — PROJECT AUDIT (READ-ONLY)');
  lines.push('────────────────────────────────────────');
  lines.push(`  Root             ${inventory.root}`);
  lines.push(`  Files scanned    ${inventory.filesScanned}${inventory.truncated ? ' (capped)' : ''}`);
  lines.push(`  Source files     ${inventory.sourceFiles} (${inventory.totalSourceLines} lines)`);
  lines.push(`  Package manager  ${inventory.packageManager}`);
  lines.push(`  Scripts          ${inventory.scripts.length ? inventory.scripts.join(', ') : 'None found'}`);
  lines.push(`  Configs          ${inventory.configFiles.length ? inventory.configFiles.join(', ') : 'None detected'}`);
  lines.push(`  DevKit config    ${inventory.hasDevkitConfig ? 'Present' : 'Not found'}`);
  lines.push(`  Env keys (names) ${inventory.envKeys.documented.length} documented, ${inventory.envKeys.referencedInCode.length} referenced in code`);

  lines.push('');
  lines.push('TRACE SUMMARY');
  lines.push(`  Imports traced   ${trace.importsTraced} (${trace.dynamicImports} dynamic)`);
  lines.push(`  Broken relative  ${trace.brokenRelativeImports}`);
  lines.push(`  Broken aliases   ${trace.brokenAliasImports}`);
  lines.push(`  Dependencies     ${trace.declaredDependencies} declared, ${trace.unlistedImports} unlisted imports, ${trace.unreferencedCandidates} needing review`);

  lines.push('');
  lines.push(`FINDINGS (${summary.total} total)`);
  if (!findings.length) {
    lines.push('  No evidence-backed issues found in the scanned files.');
  } else {
    for (const finding of findings) {
      lines.push('');
      lines.push(`  [${finding.severity.toUpperCase()} · ${finding.confidence}] ${finding.title}`);
      lines.push(`    What: ${finding.what}`);
      lines.push(`    Why:  ${finding.why}`);
      for (const item of finding.evidence.slice(0, 5)) {
        const loc = item.line ? `${item.file}:${item.line}` : item.file;
        lines.push(`    Ref:  ${loc}${item.detail ? ` — ${item.detail}` : ''}`);
      }
      if (finding.evidence.length > 5) {
        lines.push(`    Ref:  ... and ${finding.evidence.length - 5} more`);
      }
      lines.push(`    Next: ${finding.nextStep}`);
      if (finding.docsUrl) lines.push(`    Docs: ${finding.docsUrl}`);
    }
  }

  if (plan.length) {
    lines.push('');
    lines.push('PRIORITIZED PLAN');
    for (const step of plan.slice(0, 6)) {
      const ctx = step.needsHumanContext ? ' (needs context)' : '';
      lines.push(`  ${step.priority}. ${step.title}${ctx}`);
      lines.push(`     Verify: ${step.verifyWith}`);
    }
    if (plan.length > 6) {
      lines.push(`  ... and ${plan.length - 6} more item(s) in JSON output (--json).`);
    }
  }

  lines.push('');
  lines.push('LIMITS & SAFETY');
  for (const note of limits) {
    lines.push(`  - ${note}`);
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}
