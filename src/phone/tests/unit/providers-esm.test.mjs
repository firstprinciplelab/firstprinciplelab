
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ProviderRegistry, HttpTransport } from '../../index.mjs';

const configs = {
  twilio: { accountSid: 'AC-test', authToken: 'token', fromNumber: '+15555550000' },
  vonage: { apiKey: 'key', apiSecret: 'secret', fromNumber: '+15555550000' },
  bandwidth: { apiToken: 'token', apiSecret: 'secret', userId: 'user', fromNumber: '+15555550000' },
  plivo: { authId: 'id', authToken: 'token', fromNumber: '+15555550000' },
  infobip: { apiKey: 'key', baseUrl: 'example.invalid', fromNumber: '+15555550000' },
  telnyx: { apiKey: 'key', fromNumber: '+15555550000' },
  'message-bird': { accessKey: 'key', fromNumber: '+15555550000' },
};

test('all seven built-in providers configure through the same registry path', async () => {
  const registry = new ProviderRegistry(); const transport = new HttpTransport({ timeoutMs: 100 });
  try {
    registry.configure(configs, { transport, logger: { info() {}, warn() {}, error() {} } });
    assert.deepEqual(new Set(registry.names()), new Set(Object.keys(configs)));
    for (const entry of registry.metadata()) { assert.equal(entry.configured, true); assert.ok(entry.capabilities.includes('sms')); }
    assert.equal(registry.resolveName('messagebird'), 'message-bird');
  } finally { await registry.close(); transport.close(); }
});
