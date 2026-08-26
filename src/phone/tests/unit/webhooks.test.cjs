'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { SignatureVerifier, ReplayGuard, WebhookVerificationError } = require('../../index.cjs');

test('HMAC webhook signatures use constant-time comparison semantics and reject tampering', () => {
  const verifier = new SignatureVerifier();
  const secret = 'webhook-secret';
  const rawBody = Buffer.from(JSON.stringify({ id: 'evt-1', status: 'delivered' }));
  const signature = createHmac('sha256', secret).update(rawBody).digest('hex');
  assert.equal(verifier.verifyHmac({ rawBody, headers: { 'x-signature': signature } }, { secret }), true);
  assert.throws(() => verifier.verifyHmac({ rawBody: Buffer.from('tampered'), headers: { 'x-signature': signature } }, { secret }), WebhookVerificationError);
});

test('replay guard rejects duplicate and stale webhook events', () => {
  const guard = new ReplayGuard({ windowMs: 1000 });
  assert.equal(guard.assert('evt-1', Date.now()), true);
  assert.throws(() => guard.assert('evt-1', Date.now()), (error) => error.code === 'PHONE_WEBHOOK_REPLAY');
  assert.throws(() => guard.assert('evt-2', Date.now() - 5000), (error) => error.code === 'PHONE_WEBHOOK_STALE');
});
