'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CredentialBroker, AuthenticationStatus } from '../index.js';

test('credential broker rejects conflicting header and cookie credentials', async () => {
  const broker = new CredentialBroker({ conflictPolicy: 'reject', cookieNames: ['auth_token'] });
  const result = await broker.extract({ req: { headers: { authorization: 'Bearer header-token', cookie: 'auth_token=cookie-token' } } });
  assert.equal(result.ok, false);
  assert.equal(result.status, AuthenticationStatus.CREDENTIALS_CONFLICT);
  assert.deepEqual([...result.conflict.sources].sort(), ['cookie', 'header']);
});

test('credential broker rejects duplicate and oversized authorization headers', async () => {
  const broker = new CredentialBroker({ maxHeaderBytes: 256, maxTokenBytes: 32 });
  const duplicate = await broker.extract({ req: { headers: { authorization: ['Bearer a', 'Bearer b'] } } });
  assert.equal(duplicate.status, AuthenticationStatus.CREDENTIALS_MALFORMED);
  const oversized = await broker.extract({ req: { headers: { authorization: `Bearer ${'x'.repeat(300)}` } } });
  assert.equal(oversized.status, AuthenticationStatus.CREDENTIALS_MALFORMED);
  assert.equal(oversized.errors[0].statusCode, 413);
});

test('query credentials are absent unless explicitly enabled', async () => {
  const disabled = new CredentialBroker({ allowQueryTokens: false });
  const none = await disabled.extract({ req: { url: '/?token=secret', headers: { host: 'example.test' } } }, { queryKey: 'token' });
  assert.equal(none.selected, null);
  const enabled = new CredentialBroker({ allowQueryTokens: true });
  const value = await enabled.extract({ req: { url: '/?token=secret', headers: { host: 'example.test' } } }, { queryKey: 'token', allowQueryTokens: true });
  assert.equal(value.selected.value, 'secret');
  assert.equal(value.selected.source, 'query');
});
