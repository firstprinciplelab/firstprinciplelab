'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { QueryPlanAnalyzer } from '#rawmongo/studio';

export async function main() {
    const explain = { queryPlanner: { winningPlan: { stage: 'FETCH', inputStage: { stage: 'IXSCAN', indexName: 'tenant_email' } } }, executionStats: { nReturned: 10, totalDocsExamined: 10, totalKeysExamined: 10, executionTimeMillis: 3 } };
const report = new QueryPlanAnalyzer().analyze(explain, { maxExaminedRatio: 10, maxExecutionMs: 100 });
assert.equal(report.ok, true);
assert.equal(report.stats.ratio, 1);
print('query-plan-analysis', report);
  }

  if (isMain(import.meta.url)) await main();
