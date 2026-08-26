
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, sign } from 'node:crypto';
import { TwilioProvider, TelnyxProvider, BandwidthProvider } from '../../index.mjs';

const context = { logger: { info() {}, warn() {}, error() {} } };

test('Twilio form webhooks validate the exact URL and sorted parameters', async () => {
  const provider = new TwilioProvider({ accountSid: 'AC-test', authToken: 'secret', fromNumber: '+15555550000', webhookUrl: 'https://example.test/hooks/twilio' }, context);
  const body = { MessageSid: 'SM1', MessageStatus: 'delivered' };
  let payload = 'https://example.test/hooks/twilio'; for (const key of Object.keys(body).sort()) payload += `${key}${body[key]}`;
  const signature = createHmac('sha1', 'secret').update(payload).digest('base64');
  assert.equal(await provider.verifyWebhook({ headers: { 'x-twilio-signature': signature, 'content-type': 'application/x-www-form-urlencoded' }, body }), true);
  assert.equal(await provider.verifyWebhook({ headers: { 'x-twilio-signature': signature }, body: { ...body, MessageStatus: 'failed' } }), false);
});

test('Telnyx Ed25519 webhooks enforce signatures and replay windows', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const provider = new TelnyxProvider({ apiKey: 'key', fromNumber: '+15555550000', publicKey: publicKey.export({ type: 'spki', format: 'pem' }) }, context);
  const timestamp = String(Math.floor(Date.now() / 1000)); const rawBody = Buffer.from(JSON.stringify({ data: { id: 'evt-1', event_type: 'message.delivered', payload: { id: 'msg-1' } } }));
  const signature = sign(null, Buffer.concat([Buffer.from(timestamp), Buffer.from('|'), rawBody]), privateKey).toString('base64');
  const request = { headers: { 'telnyx-timestamp': timestamp, 'telnyx-signature-ed25519': signature }, rawBody };
  assert.equal(await provider.verifyWebhook(request), true);
  assert.equal(await provider.verifyWebhook(request), false, 'the same signed event must be rejected as a replay');
});

test('Bandwidth webhook HMAC verification uses the raw payload', async () => {
  const provider = new BandwidthProvider({ apiToken: 'token', apiSecret: 'secret', userId: 'user', fromNumber: '+15555550000', webhookSecret: 'hook-secret' }, context);
  const rawBody = Buffer.from('[{"type":"message-delivered","message":{"id":"m1"}}]');
  const signature = createHmac('sha256', 'hook-secret').update(rawBody).digest('base64');
  assert.equal(await provider.verifyWebhook({ headers: { 'x-bandwidth-signature-sha-256': signature }, rawBody }), true);
});
