import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRNFS, RNFS, RNFSServiceProvider, Storage } from '#fs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const root = await import('#fs');
  const operation = await import('#fs/operation/index.js');
  const metadata = await import('#fs/metadata/index.js');
  const security = await import('#fs/security/index.js');
  const observability = await import('#fs/observability/index.js');
  const consistency = await import('#fs/consistency/index.js');
  const http = await import('#fs/http/index.js');
  const testing = await import('#fs/testing/index.js');
  const config = (await import('../../../vendor/rawnode-fs/config/filesystem.js')).default;
  const packageJson = JSON.parse(await readFile(new URL('../../../vendor/rawnode-fs/package.json', import.meta.url), 'utf8'));

  for (const [name, value] of Object.entries({ createRNFS, RNFS, RNFSServiceProvider, Storage })) {
    assert.ok(value, `${name} is missing from the root export.`);
  }
  for (const [moduleName, module, symbols] of [
    ['operation', operation, ['OperationContext', 'OperationDeadline', 'OperationExecutor', 'AdmissionController', 'DeliveryState']],
    ['metadata', metadata, ['MemoryMetadata', 'RawMongoMetadata']],
    ['security', security, ['PolicyEngine', 'NetworkPolicy']],
    ['observability', observability, ['Metrics', 'AuditLogger']],
    ['consistency', consistency, ['ReconciliationRegistry']],
    ['http', http, ['HttpClient']],
    ['testing', testing, ['createTestRNFS', 'collectStream', 'FaultInjectionDriver']],
  ]) for (const symbol of symbols) assert.ok(module[symbol], `${moduleName}.${symbol} is missing.`);
  assert.equal(config.default.length > 0, true);
  const publicSubpaths = Object.keys(packageJson.exports);
  assert.ok(publicSubpaths.includes('./operation'));
  assert.ok(publicSubpaths.includes('./drivers/HttpReadOnlyDriver.js'));
  return { ok: true, rootExports: Object.keys(root).length, publicSubpaths };
}

await runMain(import.meta.url, run);
