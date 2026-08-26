'use strict';

import * as crypto from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { HashManager } from '../../index.js';

const available = typeof crypto.argon2 === 'function';

test('native Argon2id creates, verifies, inspects, and rejects mismatches when available', { skip: !available }, async () => {
  const manager = new HashManager({
    profile: 'argon2id',
    production: false,
    execution: {
      mode: 'native',
      scheduler: { concurrency: 1, maxQueue: 4 },
    },
  });

  try {
    const record = await manager.make('argon2-password', {
      params: { memory: 8192, passes: 1, parallelism: 1, tagLength: 16, saltLen: 16 },
    });
    assert.match(record, /^\$argon2id\$/);
    assert.equal(await manager.check('argon2-password', record), true);
    assert.equal(await manager.check('wrong-password', record), false);
    const inspection = manager.inspect(record);
    assert.equal(inspection.algorithm, 'argon2id');
    assert.equal(inspection.hashBytes, 16);
  } finally {
    await manager.dispose({ drain: true });
  }
});

test('Argon2id fails explicitly instead of silently falling back when unavailable', { skip: available }, async () => {
  const manager = new HashManager({ profile: 'argon2id', production: false });
  try {
    await assert.rejects(() => manager.make('argon2-password'), /Argon2id.*unavailable|HASH_ARGON2_UNAVAILABLE/i);
  } finally {
    await manager.dispose({ drain: false });
  }
});
