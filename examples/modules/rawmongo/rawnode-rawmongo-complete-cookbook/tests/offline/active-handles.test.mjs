'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryMongoClient } from '#rawmongo/testing';
import { RawMongoTracer } from '#rawmongo/enterprise';

function meaningfulHandles() {
  return process._getActiveHandles().filter((handle) => !['WriteStream', 'ReadStream'].includes(handle?.constructor?.name));
}

test('owned test clients and observability runtimes close without retaining timers', async () => {
  const before = meaningfulHandles().length;
  const client = new MemoryMongoClient({ defaultDb: 'handles' });
  await client.connect();
  await client.db().collection('items').insertOne({ ok: true });
  await client.close();
  const tracer = new RawMongoTracer({ enabled: true, maxFinished: 2 });
  const span = tracer.startSpan('handles');
  span.end();
  await tracer.close?.();
  await new Promise((resolve) => setImmediate(resolve));
  const after = meaningfulHandles().length;
  assert.ok(after <= before + 1, `active handles grew from ${before} to ${after}`);
});
