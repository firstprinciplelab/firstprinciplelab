'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { MemoryMongoClient } from '#rawmongo/testing';

export async function main() {
    const client = new MemoryMongoClient();
await client.connect();
const live = { ok: client.s.connected, state: client.s.connected ? 'ready' : 'closed' };
const ready = { ok: client.capabilities().sessions === true, topology: client.capabilities().topologyType };
assert.equal(live.ok, true);
assert.equal(ready.ok, true);
print('health-and-readiness', { liveness: live, readiness: ready, distinction: 'liveness is process/runtime state; readiness is ability to accept the configured workload' });
await client.close();
  }

  if (isMain(import.meta.url)) await main();
