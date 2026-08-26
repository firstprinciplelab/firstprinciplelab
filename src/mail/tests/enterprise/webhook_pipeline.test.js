'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { WebhookPipeline, MemorySuppressionStore } = require('../../src/submodules/enterprise');

test('webhook pipeline verifies mailgun event and updates suppression', async () => {
  const signingKey = 'signing-test';
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const token = 'tok';
  const signature = crypto.createHmac('sha256', signingKey).update(timestamp + token).digest('hex');
  const body = {
    signature: { timestamp, token, signature },
    'event-data': {
      event: 'complained',
      recipient: 'bad@example.com',
      timestamp: Number(timestamp),
      message: { headers: { 'message-id': 'm1' } },
    },
  };

  const suppression = new MemorySuppressionStore();
  const pipeline = new WebhookPipeline({ config: { mailgun: { signingKey } }, suppression });
  const res = await pipeline.handle('mailgun', { rawBody: JSON.stringify(body), parsedBody: body, headers: {} });
  assert.equal(res.ok, true);
  assert.equal(res.events[0].type, 'complained');
  assert.equal(await suppression.has('bad@example.com'), true);

  const duplicate = await pipeline.handle('mailgun', { rawBody: JSON.stringify(body), parsedBody: body, headers: {} });
  assert.equal(duplicate.duplicate, true);
});
