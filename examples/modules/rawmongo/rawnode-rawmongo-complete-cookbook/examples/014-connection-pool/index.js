'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { ConnectionPool } from '#rawmongo/core';

export async function main() {
  let sequence = 0;
  const pool = new ConnectionPool({
    address: 'scripted:27017',
    minPoolSize: 0,
    maxPoolSize: 2,
    maxWaitQueueSize: 1,
    waitQueueTimeoutMS: 1000,
  });

  // The pool intentionally has no public test-only connectionFactory option.
  // For this offline lifecycle probe, replace the internal creator with the
  // same minimal connection contract used by the pool itself.
  pool._createConnection = async () => ({
    id: `c-${++sequence}`,
    isReady: true,
    isDestroyed: false,
    generation: pool.generation,
    lastUsedAt: Date.now(),
    hello: { ok: 1, maxWireVersion: 25 },
    destroy() { this.isDestroyed = true; },
  });

  await pool.connect();
  const first = await pool.acquire();
  const second = await pool.acquire();
  const queued = pool.acquire({ timeoutMS: 1000 });
  await assert.rejects(
    pool.acquire({ timeoutMS: 1000 }),
    (error) => /capacity/i.test(error.message),
  );
  pool.release(first);
  const third = await queued;
  pool.release(second);
  pool.release(third);
  const snapshot = pool.snapshot();
  assert.equal(snapshot.available <= 2, true);
  await pool.close();
  print('connection-pool', snapshot);
}

if (isMain(import.meta.url)) await main();
