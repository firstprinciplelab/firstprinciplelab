'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  MemoryWebhookInboxStore,
  StripeWebhookVerifier,
  WebhookProcessor,
  WebhookSignatureError,
} from '../../index.mjs';

function signature(secret, timestamp, body) {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

test('Stripe webhooks verify the raw body, process once, and deduplicate replay', async () => {
  const secret = 'whsec_test_only_not_a_real_secret';
  const clock = { now: () => 1_700_000_000_000 };
  const verifier = new StripeWebhookVerifier({ secret, clock, toleranceSeconds: 300 });
  const inbox = new MemoryWebhookInboxStore();
  const processor = new WebhookProcessor({ inbox, processAsync: false });
  processor.registerVerifier('stripe', verifier);
  let handled = 0;
  processor.on('payment_intent.succeeded', async (event) => {
    handled++;
    assert.equal(event.eventId, 'evt_1');
  });

  const body = JSON.stringify({ id: 'evt_1', type: 'payment_intent.succeeded', created: 1_700_000_000, data: { object: { id: 'pi_1' } } });
  const timestamp = 1_700_000_000;
  const headers = { 'stripe-signature': `t=${timestamp},v1=${signature(secret, timestamp, body)}` };

  const first = await processor.ingest('stripe', Buffer.from(body), headers);
  const second = await processor.ingest('stripe', Buffer.from(body), headers);
  assert.equal(first.accepted, true);
  assert.equal(first.queued, false);
  assert.equal(second.duplicate, true);
  assert.equal(handled, 1);
  assert.equal((await inbox.get('stripe', 'evt_1')).status, 'processed');
});

test('Stripe webhooks reject invalid signatures and stale timestamps', async () => {
  const body = JSON.stringify({ id: 'evt_bad', type: 'payment_intent.failed', created: 1 });
  const verifier = new StripeWebhookVerifier({ secret: 'secret', clock: { now: () => 10_000_000 }, toleranceSeconds: 5 });
  assert.throws(
    () => verifier.verify(Buffer.from(body), { 'stripe-signature': 't=1,v1=not-valid' }),
    WebhookSignatureError,
  );
});
