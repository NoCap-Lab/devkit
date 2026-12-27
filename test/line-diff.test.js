import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLineDiff, buildDiffHunks, formatUnifiedDiff } from '../src/lib/line-diff.js';

test('formatUnifiedDiff returns empty string for identical content including CRLF differences', () => {
  const diff = formatUnifiedDiff({
    filePath: 'example.md',
    beforeText: 'line 1\r\nline 2\r\n',
    afterText: 'line 1\nline 2\n',
  });
  assert.equal(diff, '');
});

test('formatUnifiedDiff produces readable unified hunks with context lines', () => {
  const before = ['a', 'b', 'c', 'd', 'e', 'f'].join('\n');
  const after = ['a', 'b', 'changed c', 'd', 'e', 'f'].join('\n');
  const diff = formatUnifiedDiff({
    filePath: '.agents/skills/repo-workflow/SKILL.md',
    beforeText: before,
    afterText: after,
    oldLabel: 'local',
    newLabel: 'template',
    contextLines: 1,
  });

  assert.match(diff, /^--- \.agents\/skills\/repo-workflow\/SKILL\.md \(local\)/m);
  assert.match(diff, /^\+\+\+ \.agents\/skills\/repo-workflow\/SKILL\.md \(template\)/m);
  assert.match(diff, /^@@ -2,3 \+2,3 @@/m);
  assert.match(diff, /^ b$/m);
  assert.match(diff, /^-c$/m);
  assert.match(diff, /^\+changed c$/m);
  assert.match(diff, /^ d$/m);
});

test('buildDiffHunks separates distant edits into multiple hunks', () => {
  const before = Array.from({ length: 15 }, (_, idx) => `line ${idx + 1}`);
  const after = [...before];
  after[0] = 'line 1 edited';
  after[14] = 'line 15 edited';

  const ops = computeLineDiff(before.join('\n'), after.join('\n'));
  const hunks = buildDiffHunks(ops, 2);

  assert.equal(hunks.length, 2);
  assert.equal(hunks[0].oldStart, 1);
  assert.equal(hunks[1].oldStart, 13);
});

test('formatUnifiedDiff handles pure additions and pure deletions', () => {
  const added = formatUnifiedDiff({
    filePath: '.env.example',
    beforeText: 'PORT=3000\n',
    afterText: 'PORT=3000\nAPI_KEY=\n',
    oldLabel: 'current',
    newLabel: 'proposed',
  });
  assert.match(added, /^\+API_KEY=$/m);

  const removed = formatUnifiedDiff({
    filePath: 'notes.md',
    beforeText: 'keep\nremove me\n',
    afterText: 'keep\n',
  });
  assert.match(removed, /^-remove me$/m);
});
