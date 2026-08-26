'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfig } from '../../index.js';
import { SchemaValidationPool } from '../../src/enterprise/schema/SchemaValidationPool.js';

test('compiled schemas normalize nested values and surface sensitive metadata', async () => {
  const config = createConfig();
  try {
    config.defineSchema('service', {
      type: 'object',
      unknownKeys: 'reject',
      properties: {
        port: { type: 'port', required: true },
        timeout: { type: 'duration', default: '5s' },
        secret: { type: 'string', sensitive: true },
        modes: { type: 'array', items: { type: 'string' } }
      }
    });
    config.loadSnapshot({ service: { port: '3000', secret: 'hidden', modes: ['a'] } }, { profile: 'strict' });
    assert.equal(config.get('service.port'), 3000);
    assert.equal(config.get('service.timeout'), 5000);
    assert.notEqual(config.toJSON(true).service.secret, 'hidden');
    assert.ok(config.schemaInfo().sensitivePaths.includes('service.secret'));
    const declarations = await config.generateTypes();
    assert.match(declarations, /interface RawNodeConfigShape/);
    assert.match(declarations, /ConfigPathValue/);
    assert.match(declarations, /service\.port/);
  } finally {
    await config.close();
  }
});

test('bounded worker pool validates large data and drains cleanly', async () => {
  const pool = new SchemaValidationPool({ size: 1, maxQueued: 4, timeoutMs: 10_000 });
  try {
    const snapshot = { items: Array.from({ length: 10_000 }, (_, index) => String(index)) };
    const schema = { type: 'object', properties: { items: { type: 'array', items: { type: 'integer', coerce: true } } } };
    const result = await pool.validate(snapshot, schema, { coerce: true });
    assert.equal(result.ok, true);
    assert.equal(result.normalized.items[9999], 9999);
    assert.equal(pool.snapshot().metrics.completed, 1);
    assert.equal(pool.snapshot().activeBytes, 0);
  } finally {
    await pool.close();
  }
});
