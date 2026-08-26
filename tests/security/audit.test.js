'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MemoryAuditSink,
  SecurityAudit,
  TamperEvidentAuditChain,
} from '../../src/security/index.js';

test('audit batches are redacted and tamper-evident', async () => {
  const sink = new MemoryAuditSink();
  const audit = new SecurityAudit({
    sinks: [sink],
    flushIntervalMs: 0,
    chain: { key: 'audit-key'.repeat(4), stream: 'test' },
  });
  await audit.record({ name: 'auth.login.failed', severity: 'high', evidence: { password: 'never-store-me', reason: 'bad credentials' } });
  await audit.flush();
  const [entry] = sink.all();
  assert.equal(JSON.stringify(entry).includes('never-store-me'), false);
  assert.equal(entry.chain.sequence, 1);
  assert.match(entry.chain.hash, /^[a-f0-9]{64}$/);
  const verifier = new TamperEvidentAuditChain({ key: 'audit-key'.repeat(4), stream: 'test' });
  const verification = verifier.verify([{ ...entry.chain, event: entry.event }]);
  assert.equal(verification.ok, true);
  await audit.close();
});

test('drop-new overflow remains fail-open when audit is optional', async () => {
  const audit = new SecurityAudit({ sinks: [], flushIntervalMs: 0, queueMaxItems: 1, queueMaxBytes: 4096, overflow: 'drop-new', failClosed: false, required: false, chain: { enabled: false } });
  assert.ok(await audit.record({ name: 'one' }));
  assert.equal(await audit.record({ name: 'two' }), false);
  await audit.close();
});
