'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TamperEvidentAuditChain } from '../../src/security/audit/TamperEvidentAuditChain.js';
import { SecurityAuditVerifier } from '../../src/security/audit/SecurityAuditVerifier.js';
import { SecurityAudit } from '../../src/security/audit/SecurityAudit.js';
import { JsonlAuditSink } from '../../src/security/audit/sinks/JsonlAuditSink.js';

function chainedEntries(key, count = 3) {
  const chain = new TamperEvidentAuditChain({ key, stream: 'test-stream' });
  const rows = [];
  for (let index = 0; index < count; index++) {
    const event = { id: `event-${index}`, name: 'security.test', category: 'test', action: 'verify', outcome: 'success', evidence: { index } };
    const value = chain.next(event);
    rows.push({
      event: { ...event, previousHash: value.previousHash, hash: value.hash },
      chain: { stream: value.stream, sequence: value.sequence, previousHash: value.previousHash, hash: value.hash },
    });
  }
  return rows;
}

test('audit verifier accepts an intact chain and detects event tampering', async () => {
  const key = 'audit-verifier-key-audit-verifier-key';
  const verifier = new SecurityAuditVerifier({ key, stream: 'test-stream' });
  const entries = chainedEntries(key);
  const valid = await verifier.verify(entries);
  assert.equal(valid.ok, true);
  assert.equal(valid.checked, 3);
  assert.equal(valid.sequence, 3);

  const tampered = structuredClone(entries);
  tampered[1].event.evidence.index = 999;
  const invalid = await verifier.verify(tampered, { stopOnFirst: true });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.failures[0].code, 'SECURITY_AUDIT_HASH_MISMATCH');
});

test('audit verifier streams JSONL output and confines sources to the application root', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-security-audit-'));
  const key = 'jsonl-verifier-key-jsonl-verifier-key';
  const sink = new JsonlAuditSink({ root, file: 'storage/security.jsonl', syncOnFlush: true });
  const audit = new SecurityAudit({
    sinks: [sink],
    chain: new TamperEvidentAuditChain({ key, stream: 'application' }),
    flushIntervalMs: 0,
    batchSize: 2,
    required: true,
    failClosed: true,
  });
  await audit.record({ name: 'security.login.allowed', action: 'login', outcome: 'allow', severity: 'info' });
  await audit.record({ name: 'security.login.denied', action: 'login', outcome: 'deny', severity: 'high' });
  await audit.flushAll();
  await audit.close();

  const verifier = new SecurityAuditVerifier({ root, key, stream: 'application' });
  const report = await verifier.verifyJsonl('storage/security.jsonl');
  assert.equal(report.ok, true);
  assert.equal(report.checked, 2);
  assert.equal(report.file, 'storage/security.jsonl');
  await assert.rejects(() => verifier.verifyJsonl('../outside.jsonl'), /inside the application root/i);

  await writeFile(path.join(root, 'storage', 'tampered.jsonl'), '{not-json}\n', 'utf8');
  const malformed = await verifier.verifyJsonl('storage/tampered.jsonl', { stopOnFirst: true });
  assert.equal(malformed.ok, false);
  assert.equal(malformed.failures[0].code, 'SECURITY_AUDIT_JSON_INVALID');
});
