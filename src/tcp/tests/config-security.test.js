'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTcpOptions, validateTcpOptions } from '../config/index.js';
import { compileSchema, validateEventName } from '../utils/ProtocolGuards.js';
import { RateLimiter } from '../security/RateLimiter.js';
import { Authorizer } from '../security/Authorizer.js';
import { redactSensitive } from '../security/SensitiveDataRedactor.js';

test('enterprise profile enables finite production limits while compat remains available', () => {
  const enterprise = normalizeTcpOptions({ profile: 'enterprise' });
  const compat = normalizeTcpOptions({ profile: 'compat' });
  assert.ok(enterprise.server.maxConnections > 0);
  assert.equal(compat.server.maxConnections, 0);
  assert.equal(validateTcpOptions({ profile: 'unknown' }).ok, false);
});

test('schema compiler is bounded and blocks prototype keys', () => {
  const validate = compileSchema({ id: 'string', tags: ['string'], count: 'integer?' }, { allowUnknownKeys: false });
  assert.equal(validate({ id: '1', tags: ['a'], count: 2 }), true);
  assert.equal(validate({ id: '1', tags: ['a'], extra: true }), false);
  const polluted = Object.create(null); polluted.__proto__ = 'string';
  assert.throws(() => compileSchema(polluted), /Blocked TCP schema key/);
});

test('event names, rate limits, authorization, and redaction are deterministic', async () => {
  assert.equal(validateEventName('billing:paid').ok, true);
  assert.equal(validateEventName('bad event').ok, false);
  const limiter = new RateLimiter({ limit: 2, windowMs: 1000, maxEntries: 2 });
  assert.equal(limiter.consume('a', 1, 0).allowed, true);
  assert.equal(limiter.consume('a', 1, 1).allowed, true);
  assert.equal(limiter.consume('a', 1, 2).allowed, false);
  const authorizer = new Authorizer({ authorize: (_action, subject) => subject === 'ok' });
  assert.equal(await authorizer.allows('read', 'ok'), true);
  await assert.rejects(authorizer.authorize('read', 'no'), (error) => error.code === 'TCP_FORBIDDEN');
  const value = redactSensitive({ token: 'secret', nested: { password: 'hidden', safe: 1 } });
  assert.notEqual(value.token, 'secret');
  assert.equal(value.nested.safe, 1);
});
