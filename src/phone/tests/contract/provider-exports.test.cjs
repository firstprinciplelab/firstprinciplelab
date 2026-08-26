'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../../index.cjs');
const providers = require('../../providers.cjs');

test('all original provider classes are exported and the misspelled Bandwith alias is retained', () => {
  for (const name of ['TwilioProvider', 'VonageProvider', 'BandwidthProvider', 'PlivoProvider', 'InfobipProvider', 'TelnyxProvider', 'MessageBirdProvider']) {
    assert.equal(typeof api[name], 'function', `${name} should be exported`);
    assert.equal(api[name], providers[name]);
  }
  assert.equal(api.BandwithProvider, api.BandwidthProvider);
});

test('provider registry recognizes all built-ins and compatibility aliases', () => {
  const registry = new api.ProviderRegistry();
  for (const name of ['twilio', 'vonage', 'bandwidth', 'plivo', 'infobip', 'telnyx', 'messagebird', 'log', 'null']) {
    assert.equal(registry.has(name), true, `${name} should be registered`);
  }
  assert.equal(registry.resolveName('bandwith'), 'bandwidth');
  assert.equal(registry.resolveName('nexmo'), 'vonage');
  assert.equal(registry.resolveName('message-bird'), 'messagebird');
});
