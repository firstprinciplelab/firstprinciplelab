
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import Phone, { HttpTransport, ProviderError } from '../../index.mjs';
import { silentLogger } from '../helpers.mjs';

async function server(handler) {
  const instance = http.createServer(handler); await new Promise((resolve) => instance.listen(0, '127.0.0.1', resolve));
  const address = instance.address(); return { instance, url: `http://127.0.0.1:${address.port}` };
}

test('Twilio provider uses the shared transport and preserves the raw response', async () => {
  let received = null;
  const mock = await server((req, res) => { const chunks = []; req.on('data', (chunk) => chunks.push(chunk)); req.on('end', () => { received = { authorization: req.headers.authorization, body: Buffer.concat(chunks).toString() }; res.writeHead(201, { 'content-type': 'application/json' }); res.end(JSON.stringify({ sid: 'SM123', status: 'queued' })); }); });
  const phone = new Phone({ profile: 'production', defaultProvider: 'twilio', providers: { twilio: { accountSid: 'AC123', authToken: 'secret', fromNumber: '+15555550000', endpoint: `${mock.url}/Messages.json` } }, retryOptions: { attempts: 1, delay: 0 }, logger: silentLogger });
  try {
    const raw = await phone.sendSMS({ to: '+15555550123', message: 'hello' });
    assert.equal(raw.sid, 'SM123'); assert.match(received.authorization, /^Basic /); assert.match(received.body, /To=%2B15555550123/); assert.match(received.body, /Body=hello/);
  } finally { await phone.close(); await new Promise((resolve) => mock.instance.close(resolve)); }
});

test('transport rejects oversized provider responses without unbounded buffering', async () => {
  const mock = await server((_req, res) => { res.writeHead(200); res.end('x'.repeat(4096)); });
  const transport = new HttpTransport({ maxResponseBytes: 1024, timeoutMs: 1000 });
  try { await assert.rejects(() => transport.request(`${mock.url}/large`), (error) => error instanceof ProviderError && error.code === 'PHONE_RESPONSE_TOO_LARGE'); }
  finally { transport.close(); await new Promise((resolve) => mock.instance.close(resolve)); }
});
