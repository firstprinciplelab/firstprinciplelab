'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { ConfigLoader } from 'rawnode-test/config';
import { CoverageMerger, formatCoverageHtml, formatCoverageText, formatLcov } from 'rawnode-test/coverage';

test('coverage merger honors uncovered nested ranges and emits safe reports', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rnt-coverage-'));
  const file = path.join(root, 'source.mjs');
  const source = 'export function outer(flag) {\n  if (flag) {\n    return 1;\n  }\n  return 0;\n}\n';
  await writeFile(file, source, 'utf8');
  const branchStart = source.indexOf('if (flag)');
  const branchEnd = source.indexOf('  return 0;');
  const config = await new ConfigLoader({ cwd: root }).load({ config: {
    coverage: { enabled: true, include: ['**/*.mjs'], exclude: [], includeTests: true, reporters: [] },
  } });
  const merger = new CoverageMerger(config);
  merger.add([{
    url: pathToFileURL(file).href,
    functions: [{
      functionName: 'outer',
      isBlockCoverage: true,
      ranges: [
        { startOffset: 0, endOffset: source.length, count: 1 },
        { startOffset: branchStart, endOffset: branchEnd, count: 0 },
      ],
    }],
  }]);
  const report = await merger.report();
  assert.equal(report.files.length, 1);
  assert.ok(report.files[0].lines.uncovered.includes(3));
  assert.ok(report.summary.lines.percent < 100);
  assert.match(formatCoverageText(report), /source\.mjs/);
  assert.match(formatLcov(report), /SF:/);
  assert.match(formatCoverageHtml(report), /RawNode Test Coverage/);
  assert.doesNotMatch(formatCoverageHtml(report), /<script>alert/);
  await rm(root, { recursive: true, force: true });
});
