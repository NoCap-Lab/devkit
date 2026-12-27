function normalizeLines(text) {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n');
  if (!normalized) return [];
  const withoutTrailingNewline = normalized.endsWith('\n')
    ? normalized.slice(0, -1)
    : normalized;
  return withoutTrailingNewline.split('\n');
}

const MAX_DP_CELLS = 2_500_000;

export function computeLineDiff(beforeText, afterText) {
  const oldLines = normalizeLines(beforeText);
  const newLines = normalizeLines(afterText);

  let prefixLen = 0;
  const minLen = Math.min(oldLines.length, newLines.length);
  while (prefixLen < minLen && oldLines[prefixLen] === newLines[prefixLen]) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    oldLines[oldLines.length - 1 - suffixLen] === newLines[newLines.length - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  const ops = [];
  for (let i = 0; i < prefixLen; i += 1) {
    ops.push({ type: 'context', text: oldLines[i], oldLine: i + 1, newLine: i + 1 });
  }

  const oldMid = oldLines.slice(prefixLen, oldLines.length - suffixLen);
  const newMid = newLines.slice(prefixLen, newLines.length - suffixLen);
  const m = oldMid.length;
  const n = newMid.length;

  if (m === 0 && n === 0) {
    return ops;
  }

  if (m * n > MAX_DP_CELLS) {
    for (let i = 0; i < m; i += 1) {
      ops.push({ type: 'del', text: oldMid[i], oldLine: prefixLen + i + 1, newLine: null });
    }
    for (let j = 0; j < n; j += 1) {
      ops.push({ type: 'add', text: newMid[j], oldLine: null, newLine: prefixLen + j + 1 });
    }
  } else {
    const cols = n + 1;
    const dp = new Int32Array((m + 1) * cols);

    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        if (oldMid[i] === newMid[j]) {
          dp[i * cols + j] = dp[(i + 1) * cols + (j + 1)] + 1;
        } else {
          const down = dp[(i + 1) * cols + j];
          const right = dp[i * cols + (j + 1)];
          dp[i * cols + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (oldMid[i] === newMid[j]) {
        ops.push({
          type: 'context',
          text: oldMid[i],
          oldLine: prefixLen + i + 1,
          newLine: prefixLen + j + 1,
        });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        ops.push({ type: 'del', text: oldMid[i], oldLine: prefixLen + i + 1, newLine: null });
        i += 1;
      } else {
        ops.push({ type: 'add', text: newMid[j], oldLine: null, newLine: prefixLen + j + 1 });
        j += 1;
      }
    }

    while (i < m) {
      ops.push({ type: 'del', text: oldMid[i], oldLine: prefixLen + i + 1, newLine: null });
      i += 1;
    }
    while (j < n) {
      ops.push({ type: 'add', text: newMid[j], oldLine: null, newLine: prefixLen + j + 1 });
      j += 1;
    }
  }

  for (let k = 0; k < suffixLen; k += 1) {
    const oldIdx = oldLines.length - suffixLen + k;
    const newIdx = newLines.length - suffixLen + k;
    ops.push({
      type: 'context',
      text: oldLines[oldIdx],
      oldLine: oldIdx + 1,
      newLine: newIdx + 1,
    });
  }

  return ops;
}

export function buildDiffHunks(ops, contextLines = 3) {
  const changeIndices = [];
  for (let i = 0; i < ops.length; i += 1) {
    if (ops[i].type !== 'context') changeIndices.push(i);
  }
  if (changeIndices.length === 0) return [];

  const ranges = [];
  for (const idx of changeIndices) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(ops.length - 1, idx + contextLines);
    const prev = ranges[ranges.length - 1];
    if (prev && start <= prev.end + 1) {
      prev.end = end;
    } else {
      ranges.push({ start, end });
    }
  }

  return ranges.map(({ start, end }) => {
    const hunkOps = ops.slice(start, end + 1);
    const oldLinesInHunk = hunkOps.filter((op) => op.type !== 'add');
    const newLinesInHunk = hunkOps.filter((op) => op.type !== 'del');

    const oldCount = oldLinesInHunk.length;
    const newCount = newLinesInHunk.length;

    let oldStart = 0;
    if (oldCount > 0) {
      oldStart = oldLinesInHunk[0].oldLine;
    } else {
      const prevOld = ops.slice(0, start).reverse().find((op) => op.oldLine !== null);
      oldStart = prevOld ? prevOld.oldLine : 0;
    }

    let newStart = 0;
    if (newCount > 0) {
      newStart = newLinesInHunk[0].newLine;
    } else {
      const prevNew = ops.slice(0, start).reverse().find((op) => op.newLine !== null);
      newStart = prevNew ? prevNew.newLine : 0;
    }

    return {
      oldStart,
      oldCount,
      newStart,
      newCount,
      ops: hunkOps,
    };
  });
}

export function formatUnifiedDiff({
  filePath,
  beforeText,
  afterText,
  oldLabel = 'before',
  newLabel = 'after',
  contextLines = 3,
}) {
  const ops = computeLineDiff(beforeText, afterText);
  const hunks = buildDiffHunks(ops, contextLines);
  if (hunks.length === 0) return '';

  const lines = [
    `--- ${filePath}${oldLabel ? ` (${oldLabel})` : ''}`,
    `+++ ${filePath}${newLabel ? ` (${newLabel})` : ''}`,
  ];

  for (const hunk of hunks) {
    lines.push(`@@ -${hunk.oldStart},${hunk.oldCount} +${hunk.newStart},${hunk.newCount} @@`);
    for (const op of hunk.ops) {
      const prefix = op.type === 'del' ? '-' : op.type === 'add' ? '+' : ' ';
      lines.push(`${prefix}${op.text}`);
    }
  }

  return `${lines.join('\n')}\n`;
}
