
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import Phone, { FakeProvider } from '../../index.mjs';
import { silentLogger } from '../helpers.mjs';

test('authenticated inbound messages are deduplicated and routed by keyword', async () => {
  const phone = new Phone({ profile: 'production', defaultProvider: 'twilio', providers: { twilio: { accountSid: 'AC-test', authToken: 'secret', fromNumber: '+15555550000', webhookUrl: 'https://example.test/twilio' } }, verification: { secret: 'verification-secret' }, logger: silentLogger });
  try {
    let routed = 0; phone.manager.inbound.keyword('STOP', async () => { routed += 1; });
    const body = { MessageSid: 'SM-inbound-1', From: '+15555550123', To: '+15555550000', Body: 'STOP', NumMedia: '0' };
    let payload = 'https://example.test/twilio'; for (const key of Object.keys(body).sort()) payload += `${key}${body[key]}`;
    const signature = createHmac('sha1', 'secret').update(payload).digest('base64');
    const request = { headers: { 'x-twilio-signature': signature, 'content-type': 'application/x-www-form-urlencoded' }, body };
    const first = await phone.processInboundWebhook('twilio', request); const second = await phone.processInboundWebhook('twilio', request);
    assert.equal(first.duplicate, false); assert.equal(first.message.body, 'STOP'); assert.equal(first.routed.matched, true); assert.equal(second.duplicate, true); assert.equal(routed, 1);
  } finally { await phone.close(); }
});

test('transactional outbox records are published into the durable queue exactly once', async () => {
  const fake = new FakeProvider({ name: 'fake' });
  const phone = new Phone({ profile: 'production', defaultProvider: 'fake', providers: { fake: {} }, customProviders: { fake }, queue: { enabled: true, driver: 'memory', maxJobs: 100 }, outbox: { enabled: true, driver: 'memory' }, verification: { secret: 'verification-secret' }, retryOptions: { attempts: 1, delay: 0 }, logger: silentLogger });
  try {
    const record = await phone.recordOutbox({ to: '+15555550123', message: 'from outbox', idempotencyKey: 'outbox-1' });
    assert.equal(record.status, 'pending');
    const published = await phone.flushOutbox(); assert.equal(published.length, 1); assert.equal(published[0].published, true);
    const worker = phone.createWorker({ pollMs: 5, concurrency: 1 }); await worker.start();
    const deadline = Date.now() + 1000; while (fake.sent.length === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
    await worker.stop(); assert.equal(fake.sent.length, 1); assert.equal((await phone.manager.outbox.get(record.id)).status, 'published');
  } finally { await phone.close(); }
});
