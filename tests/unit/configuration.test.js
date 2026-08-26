'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { AxiosConfiguration } from '../../src/enterprise/foundation/AxiosConfiguration.js';

test('profiles normalize and freeze bounded configuration', () => {
  const config = new AxiosConfiguration({ profile: 'production', timeout: { totalMs: '2s' }, security: { allowedHosts: ['api.example.com'] } });
  assert.equal(config.get('profile'), 'production');
  assert.equal(config.get('timeout.totalMs'), 2000);
  assert.equal(config.get('security.allowPrivateNetworks'), false);
  assert.equal(Object.isFrozen(config.value), true);
  assert.throws(() => { config.value.timeout.totalMs = 1; }, TypeError);
});

test('configuration rejects unsupported profiles and response types', () => {
  assert.throws(() => new AxiosConfiguration({ profile: 'wild-west' }), /Unsupported Axios profile/);
  assert.throws(() => new AxiosConfiguration({ responseType: 'xml-object' }), /Unsupported responseType/);
});

test('configuration snapshots redact credentials', () => {
  const config = new AxiosConfiguration({ clients: { payments: { headers: { Authorization: 'Bearer secret' }, clientSecret: 'secret' } } });
  const snapshot = config.toJSON();
  assert.equal(snapshot.clients.payments.headers.Authorization, '[redacted]');
  assert.equal(snapshot.clients.payments.clientSecret, '[redacted]');
});

test('direct configuration objects are not mistaken for injected runtime services', async () => {
  const client = new (await import('../../index.js')).HttpClient({
    profile: 'compat',
    cache: { enabled: false, maxEntries: 17 },
    scheduler: { maxConcurrent: 7, maxConcurrentPerOrigin: 3 },
    security: { allowPrivateNetworks: true, allowLoopback: true },
    transport: { keepAlive: true, maxSockets: 9 },
  });
  try {
    assert.equal(typeof client.cache.get, 'function');
    assert.equal(client.configuration.get('cache.maxEntries'), 17);
    assert.equal(client.configuration.get('scheduler.maxConcurrent'), 7);
    assert.equal(client.configuration.get('transport.maxSockets'), 9);
  } finally { await client.close(); }
});
