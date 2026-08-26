'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { SchemaDriftAnalyzer, IndexCoverageAnalyzer } from '#rawmongo/studio';

export async function main() {
  const drift = new SchemaDriftAnalyzer().analyze(
    {
      collection: 'users',
      indexes: [{ key: { tenant_id: 1, email: 1 }, options: { name: 'tenant_email' } }],
    },
    { collection: 'users', exists: true, indexes: [] },
  );
  const coverage = new IndexCoverageAnalyzer().analyze({
    id: 'users',
    tenancy: { required: true, field: 'tenant_id' },
    indexes: [],
    relations: {},
  });
  assert.equal(drift.changes.some((change) => change.type === 'createIndex'), true);
  assert.equal(coverage.ok, false);
  print('schema-drift-and-index-coverage', { drift, coverage });
}

if (isMain(import.meta.url)) await main();
