'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpClient, FakeTransport, HttpRecorder } from '../../index.js';

test('fake transport, fluent builder, interceptors, and recorder compose', async () => {
  const fake = new FakeTransport().fake('http://service.test/users*', (request) => ({ status: 200, body: { authorization: request.headers.get('authorization'), query: request.url.searchParams.get('page') } }));
  const client = new HttpClient({ config: { profile: 'compat' }, transport: fake });
  const recorder = new HttpRecorder(client);
  try {
    client.interceptors.request((request) => { request.headers.set('X-Trace', 'yes'); return request; });
    const response = await client.acceptJson().withToken('abc').withQueryParameters({ page: 2 }).get('http://service.test/users');
    assert.deepEqual(response.data, { authorization: 'Bearer abc', query: '2' });
    assert.equal(fake.recorded().length, 1);
    assert.equal(recorder.all('request').length, 1);
    fake.assertSent((request) => request.headers.get('x-trace') === 'yes');
  } finally { recorder.close(); await client.close(); }
});

test('fake sequences drive retry behavior', async () => {
  const fake = new FakeTransport();
  fake.sequence('*', [{ status: 503, body: { ok: false } }, { status: 200, body: { ok: true } }]);
  const client = new HttpClient({ config: { profile: 'compat', retry: { maxAttempts: 2, baseDelayMs: 0, maxDelayMs: 0 } }, transport: fake });
  try {
    const response = await client.get('http://service.test/retry');
    assert.equal(response.status, 200);
    assert.equal(response.attempts, 2);
    assert.equal(client.metrics.snapshot().counters.retries, 1);
  } finally { await client.close(); }
});

test('pool limits execution and preserves keyed results', async () => {
  const fake = new FakeTransport().fake('*', { status: 200, body: { ok: true }, delayMs: 5 });
  const client = new HttpClient({ config: { profile: 'compat' }, transport: fake });
  try {
    const result = await client.pool({ one: { url: 'http://service.test/1' }, two: { url: 'http://service.test/2' } }, { concurrency: 1 });
    assert.equal(result.one.status, 200);
    assert.equal(result.two.status, 200);
  } finally { await client.close(); }
});


test('custom transport names become the request default', async () => {
  const fake = new FakeTransport({ preventStray: true }).fake('*', { status: 200, body: { custom: true } });
  const client = new HttpClient({ config: { profile: 'compat' }, transport: fake, transportName: 'fixture' });
  try {
    const response = await client.get('https://fixture.example.test/');
    assert.deepEqual(response.data, { custom: true });
    assert.equal(client.transports.defaultName, 'fixture');
  } finally { await client.close(); }
});
