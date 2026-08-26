'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Phone = require('../../index.cjs');
const { MessageResult } = Phone;

class CjsProvider {
  constructor() { this.name = 'cjs'; this.sent = []; }
  capabilities() { return new Set(['sms', 'idempotency']); }
  async send(message) {
    this.sent.push(message);
    return new MessageResult({ ok: true, status: 'accepted', messageId: message.id, provider: this.name, providerMessageId: `cjs-${this.sent.length}`, to: message.to, raw: { id: `cjs-${this.sent.length}` } });
  }
  parseWebhook(payload) { return { providerMessageId: payload.id, status: payload.status || 'received', raw: payload }; }
  async close() {}
}

function options(provider) {
  return {
    profile: 'v1',
    defaultProvider: 'cjs',
    providers: { cjs: {} },
    customProviders: { cjs: provider },
    retryOptions: { attempts: 1, delay: 0 },
    queue: { enabled: true, maxItems: 100 },
    outbox: { enabled: true, maxRecords: 100 },
    inbound: { requireVerification: false, maxEntries: 100 },
    verification: { secret: 'cjs-enterprise-test-secret' },
  };
}

test('CommonJS manager exposes inbound deduplication and transactional outbox publication', async () => {
  const provider = new CjsProvider();
  const phone = new Phone(options(provider));
  try {
    let routed = 0;
    phone.manager.inbound.keyword('STOP', async () => { routed += 1; });
    const request = { body: { id: 'inbound-cjs-1', from: '+15555550123', to: '+15555550000', text: 'STOP' } };
    const first = await phone.processInboundWebhook('cjs', request);
    const duplicate = await phone.processInboundWebhook('cjs', request);
    assert.equal(first.duplicate, false);
    assert.equal(first.message.body, 'STOP');
    assert.equal(duplicate.duplicate, true);
    assert.equal(routed, 1);

    const record = await phone.recordOutbox({ to: '+15555550123', message: 'outbox cjs', idempotencyKey: 'cjs-outbox-1' });
    const flushed = await phone.flushOutbox();
    assert.equal(record.status, 'pending');
    assert.equal(flushed[0].published, true);
    assert.equal((await phone.manager.outbox.get(record.id)).status, 'published');
  } finally {
    await phone.close();
  }
});
