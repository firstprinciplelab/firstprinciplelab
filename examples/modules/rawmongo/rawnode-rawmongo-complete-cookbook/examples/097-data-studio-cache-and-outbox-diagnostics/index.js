'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { QueryCacheDiagnostics, OutboxDiagnostics } from '#rawmongo/studio';

export async function main() {
  const services = {
    'rawmongo.cache': {
      snapshot: () => ({ hits: 10, misses: 2, pendingTransactions: 0 }),
    },
    'rawmongo.outbox': {
      async status() { return { pending: 4, failed: 0 }; },
      async failed() { return []; },
    },
  };
  const app = { resolve(key) { return services[key] || null; } };
  const cache = new QueryCacheDiagnostics({ app });
  const outbox = new OutboxDiagnostics({ app });
  const cacheReport = cache.inspect();
  const outboxReport = await outbox.status();
  assert.equal(cacheReport.snapshot.hits, 10);
  assert.equal(outboxReport.status.pending, 4);
  print('data-studio-cache-and-outbox-diagnostics', { cacheReport, outboxReport });
}

if (isMain(import.meta.url)) await main();
