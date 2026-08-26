'use strict';

const { test } = require('node:test');
const { strictEqual, ok } = require('node:assert/strict');
const crypto = require('crypto');
const { promisify } = require('node:util');
const { verifyMailgunSignature, verifySendGridSignature } = require('../src/submodules/security/webhook_verify');

const generateKeyPair = promisify(crypto.generateKeyPair);

test('mailgun verify (happy path)', () => {
  const signingKey = 'test_signing_key';
  const timestamp = Math.floor(Date.now()/1000).toString();
  const token = 'tok123';
  const sig = crypto.createHmac('sha256', signingKey).update(timestamp + token, 'utf8').digest('hex');

  const res = verifyMailgunSignature({ timestamp, token, signature: sig }, signingKey, { toleranceSec: 300 });
  ok(res.ok === true);
});

test('sendgrid verify (ed25519 happy path)', async () => {
  const { publicKey, privateKey } = await generateKeyPair('ed25519');
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' });

  const timestamp = Math.floor(Date.now()/1000).toString();
  const nonce = 'nonce-xyz';
  const body = JSON.stringify([{ event: 'delivered', email: 'a@ex.com', timestamp: Math.floor(Date.now()/1000) }]);
  const data = Buffer.concat([Buffer.from(timestamp), Buffer.from(nonce), Buffer.from(body)]);
  const sig = crypto.sign(null, data, privateKey).toString('base64');

  const headers = {
    'X-Twilio-Email-Event-Webhook-Signature': sig,
    'X-Twilio-Email-Event-Webhook-Timestamp': timestamp,
    'X-Twilio-Email-Event-Webhook-Nonce': nonce
  };
  const res = verifySendGridSignature(body, headers, pubPem, { toleranceSec: 300 });
  ok(res.ok === true);
});


