'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  LoggerAuditSink,
  SecurityEventBridge,
} from '../../src/security/index.js';

test('event bridge ignores routine HTTP lifecycle events before payload traversal', async () => {
  let inspected = false;
  const payload = {};
  Object.defineProperty(payload, 'dangerous', {
    enumerable: true,
    get() {
      inspected = true;
      throw new Error('routine payload should not be inspected');
    },
  });

  const audit = { count: 0, async record() { this.count++; } };
  const bridge = new SecurityEventBridge({
    enabled: true,
    audit,
    minSeverity: 'medium',
  });

  assert.equal(await bridge.receive('http:request:received', [payload]), false);
  assert.equal(inspected, false);
  assert.equal(audit.count, 0);
  assert.equal(bridge.stats.ignored, 1);
  await bridge.close();
});

test('event bridge snapshots request failures without retaining runtime graphs', async () => {
  const entries = [];
  const audit = { async record(event) { entries.push(event.toJSON()); return event.id; } };
  const bridge = new SecurityEventBridge({
    enabled: true,
    audit,
    threat: { async ingest() {} },
    risk: { ingest() {} },
    fingerprintKey: 'event-bridge-test-key-event-bridge-test-key',
    minSeverity: 'medium',
  });

  const socket = {
    remoteAddress: '127.0.0.1',
    remotePort: 41234,
    write() {},
    destroy() {},
  };
  const req = {
    method: 'GET',
    url: '/assets/css/rawnode-home.css',
    headers: {
      host: 'localhost:3000',
      authorization: 'Bearer must-not-appear',
      cookie: 'session=must-not-appear',
      'x-request-id': 'req-asset-1',
    },
    socket,
  };
  req.app = { container: { massive: new Array(10_000).fill('do-not-walk') } };
  req.self = req;

  const event = await bridge.receive('http:request:rejected', [{
    req,
    error: Object.assign(new Error('host policy rejected request'), { code: 'HTTP_HOST_REJECTED' }),
  }]);

  assert.ok(event);
  assert.equal(entries.length, 1);
  const serialized = JSON.stringify(entries[0]);
  assert.doesNotMatch(serialized, /must-not-appear/);
  assert.doesNotMatch(serialized, /do-not-walk/);
  assert.match(serialized, /HTTP_HOST_REJECTED/);
  assert.match(serialized, /req-asset-1/);
  assert.ok(serialized.length < 20_000);
  await bridge.close();
});

test('event bridge queue is bounded and does not create one unbounded promise per runtime event', async () => {
  let persisted = 0;
  const bridge = new SecurityEventBridge({
    enabled: true,
    audit: {
      async record() {
        persisted++;
        await sleep(1);
      },
    },
    queueMaxItems: 8,
    batchSize: 2,
    overflow: 'drop-new',
    minSeverity: 'medium',
  });

  for (let index = 0; index < 200; index++) {
    bridge.enqueue('auth:login:failed', [{ userId: `u${index}` }]);
  }

  assert.ok(bridge.queue.length <= 8);
  assert.ok(bridge.stats.dropped > 0);
  await bridge.close({ drain: true });
  assert.ok(persisted <= 8);
  assert.equal(bridge.queue.length, 0);
});

test('audit-generated events are blocked by the bridge reentrancy boundary', async () => {
  let bridge;
  let persisted = 0;
  const audit = {
    async record() {
      persisted++;
      await bridge.receive('security.audit.persisted', [{ id: 'recursive' }]);
      await bridge.receive('http:response:finished', [{ statusCode: 200 }]);
    },
  };
  bridge = new SecurityEventBridge({ enabled: true, audit, minSeverity: 'medium' });

  await bridge.receive('access:permission:denied', [{ userId: 'u1' }]);
  assert.equal(persisted, 1);
  assert.equal(bridge.stats.emitted, 1);
  assert.ok(bridge.stats.ignored >= 2);
  await bridge.close();
});

test('logger audit sink filters low-signal entries and emits compact high-severity summaries', async () => {
  const calls = [];
  const logger = {
    info(...args) { calls.push(['info', ...args]); },
    warn(...args) { calls.push(['warn', ...args]); },
    error(...args) { calls.push(['error', ...args]); },
  };
  const sink = new LoggerAuditSink(logger, { minSeverity: 'high' });

  assert.equal(await sink.write({ event: { id: 'one', name: 'http.request.received', severity: 'info', evidence: { giant: 'x'.repeat(10_000) } } }), false);
  assert.equal(await sink.write({ event: { id: 'two', name: 'access.permission.denied', severity: 'high', evidence: { secret: 'must-not-log' }, trace: { requestId: 'req-2' } } }), true);

  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'warn');
  const serialized = JSON.stringify(calls[0]);
  assert.match(serialized, /access\.permission\.denied/);
  assert.match(serialized, /req-2/);
  assert.doesNotMatch(serialized, /must-not-log/);
  assert.equal(sink.stats.filtered, 1);
  await sink.close();
});
