'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { KdfWorkerPool } from '../../index.js';

test('worker pool reuses bounded workers and supports graceful drain', async () => {
  const pool = new KdfWorkerPool({ size: 1, maxPending: 4 });
  const request = {
    algorithm: 'pbkdf2',
    password: Buffer.from('secret'),
    salt: Buffer.from('0011223344556677'),
    params: { iter: 1000, dkLen: 32, digest: 'sha256' },
  };
  const [first, second] = await Promise.all([pool.execute(request), pool.execute(request)]);
  assert.deepEqual(first, second);
  assert.equal(pool.snapshot().started, 1);
  assert.equal(pool.snapshot().stats.completed, 2);
  await pool.close({ drain: true });
  assert.equal(pool.snapshot().closed, true);
});
