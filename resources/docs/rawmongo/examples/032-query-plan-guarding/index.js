'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { QueryPlanAnalyzer } from '#rawmongo/studio';

export async function main() {
    const analyzer = new QueryPlanAnalyzer();
const report = analyzer.analyze({ executionStats: { nReturned: 2, totalDocsExamined: 500, totalKeysExamined: 0, executionTimeMillis: 120 }, queryPlanner: { winningPlan: { stage: 'COLLSCAN' } } }, { maxExaminedRatio: 20, maxExecutionMs: 100 });
assert.equal(report.ok, false);
assert.equal(report.issues.some((issue) => issue.code === 'DATA_QUERY_COLLECTION_SCAN'), true);
print('query-plan-guarding', report);
  }

  if (isMain(import.meta.url)) await main();
