
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

test('ESM and CommonJS entrypoints preserve the public contract', async () => {
  const esm = await import('../../index.mjs'); const cjs = require('../../index.cjs');
  assert.equal(typeof esm.default, 'function'); assert.equal(typeof cjs, 'function');
  for (const name of ['TwilioProvider','VonageProvider','BandwidthProvider','BandwithProvider','PlivoProvider','InfobipProvider','TelnyxProvider','MessageBirdProvider','RateLimiter','RedisIdempotencyStore','RawMongoIdempotencyStore','ConfigValidator']) {
    assert.ok(esm[name], `ESM missing ${name}`); assert.ok(cjs[name], `CJS missing ${name}`);
  }
  assert.equal(esm.BandwidthProvider, esm.BandwithProvider);
});

test('legacy CommonJS constructor, raw response, helpers, and metrics remain functional', async () => {
  const Phone = require('../../index.cjs');
  class CustomProvider { constructor() { this.calls = []; } async sendSMS(to, message) { this.calls.push({ to, message }); return { id: `legacy-${this.calls.length}`, to, message }; } }
  let metricsCalls = 0;
  const phone = new Phone({ defaultProvider: 'custom', providers: { custom: {} }, customProviders: { custom: CustomProvider }, retryOptions: { attempts: 1, delay: 0 }, metricsUpdateCallback() { metricsCalls += 1; throw new Error('dashboard unavailable'); }, logger: { log() {}, info() {}, warn() {}, error() {}, debug() {} } });
  try {
    const raw = await phone.sendRegistrationSMS('+15555550123', 123456);
    assert.equal(raw.id, 'legacy-1'); assert.match(raw.message, /registration code is 123456/);
    assert.equal(phone.metricsCollector.getMetrics().totalSuccesses, 1); assert.equal(metricsCalls, 1);
  } finally { await phone.close(); }
});
