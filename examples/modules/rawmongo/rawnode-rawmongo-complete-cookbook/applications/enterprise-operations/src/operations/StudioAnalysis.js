import {
  DataDefinitionValidator,
  DataManifestCompiler,
  IndexCoverageAnalyzer,
  MigrationPlanner,
  QueryPlanAnalyzer,
  SchemaDriftAnalyzer,
} from '#rawmongo/studio';
import { OperationsModelDefinition } from '../studio/OperationsModelDefinition.js';

export async function analyzeOperationsPlatform() {
  const model = OperationsModelDefinition.describe();
  const validation = await new DataDefinitionValidator().validate(model);
  const manifest = new DataManifestCompiler().compile([model], { generatedAt: '2026-08-05T00:00:00.000Z' });
  const indexes = new IndexCoverageAnalyzer().analyze(model);
  const plan = new QueryPlanAnalyzer().analyze({
    queryPlanner: { winningPlan: { stage: 'IXSCAN', indexName: 'operations_jobs_state' }, rejectedPlans: [] },
    executionStats: { nReturned: 10, totalDocsExamined: 10, totalKeysExamined: 10, executionTimeMillis: 2 },
  }, { maxExaminedRatio: 10, maxExecutionMs: 100 });
  const drift = new SchemaDriftAnalyzer().analyze(
    { collection: 'operations_jobs', indexes: model.indexes },
    { collection: 'operations_jobs', indexes: model.indexes },
  );
  const migration = new MigrationPlanner().plan({
    name: 'operations-index-rollout',
    changes: [{ type: 'createIndex', collection: 'operations_jobs', name: 'operations_jobs_state' }],
    context: { topology: 'replica-set', documents: 1000 },
  });
  return { model, validation, manifest, indexes, plan, drift, migration };
}

export default analyzeOperationsPlatform;
