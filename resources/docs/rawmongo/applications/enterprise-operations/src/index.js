import { pathToFileURL } from 'node:url';
import { MongoClient } from '#rawmongo';
import { MemoryMongoClient } from '#rawmongo/testing';
import { defaultCommandDescriptors, SchemaManifest } from '#rawmongo/enterprise';
import { createBackfillPlan } from './operations/BackfillPlan.js';
import { OperationsDiagnostics } from './operations/OperationsDiagnostics.js';
import { analyzeOperationsPlatform } from './operations/StudioAnalysis.js';
import { createLocalStudio } from './studio/createLocalStudio.js';

export async function createEnterpriseOperations(options = {}) {
  const database = options.database || 'rawmongo_operations';
  const client = options.client || (options.uri
    ? new MongoClient(options.uri, { profile: options.profile || 'production', retryReads: true, retryWrites: true })
    : new MemoryMongoClient({ defaultDb: database }));
  await client.connect();
  const diagnostics = new OperationsDiagnostics(client, options);
  const studio = createLocalStudio({ readOnly: true, allowRemote: false });
  return {
    client, database, diagnostics, studio,
    descriptors: defaultCommandDescriptors,
    schemaManifest: SchemaManifest.compile({
      application: 'enterprise-operations', database,
      collections: [{ name: 'operations_jobs', indexes: [{ key: { tenant_id: 1, name: 1 }, options: { unique: true, name: 'operations_jobs_tenant_name' } }] }],
    }),
    async close() { await studio.close(); await client.close?.({ force: true }); },
  };
}

export async function main() {
  const runtime = await createEnterpriseOperations();
  try {
    const jobs = [{ id: 1, state: 'READY' }, { id: 2, state: 'RUNNING' }, { id: 3, state: 'DONE' }];
    const backfill = await runtime.diagnostics.run('backfill', () => createBackfillPlan(jobs).run());
    runtime.diagnostics.flight.record('backfill.completed', backfill);
    const analysis = await analyzeOperationsPlatform();
    const doctor = await runtime.diagnostics.doctor();
    process.stdout.write(`${JSON.stringify({
      ok: true,
      backfill,
      jobs,
      doctor: { ok: doctor.ok, checks: doctor.checks?.length || 0 },
      analysis: { validation: analysis.validation.ok, buildId: analysis.manifest.buildId, queryPlan: analysis.plan.ok },
      schema: runtime.schemaManifest.toJSON(),
      observability: runtime.diagnostics.snapshot(),
    }, null, 2)}
`);
  } finally { await runtime.close(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();

export { createBackfillPlan, OperationsDiagnostics, analyzeOperationsPlatform, createLocalStudio };
