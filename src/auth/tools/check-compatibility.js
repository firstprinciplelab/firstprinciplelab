#!/usr/bin/env node
'use strict';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as Auth from '../index.js';

const baseline = JSON.parse(await readFile(new URL('../tests/fixtures/v1-public-manifest.json', import.meta.url), 'utf8'));
for (const name of baseline.exports) assert.ok(name in Auth, `Missing v1 export: ${name}`);
for (const [name, methods] of Object.entries(baseline.methods)) {
  const value = Auth[name];
  assert.ok(value, `Missing v1 symbol: ${name}`);
  for (const method of methods) assert.equal(typeof value.prototype?.[method], 'function', `${name}.${method} is missing`);
}

const session = new Map();
const adapter = {
  async get(key, fallback) { return session.has(key) ? session.get(key) : fallback; },
  async set(key, value) { session.set(key, value); return value; },
  async remove(key) { return session.delete(key); },
  async regenerate() { return this; },
};
const hasher = { async hash(value){return `fake$${value}`;}, async verify(value, hash){return hash === `fake$${value}`;}, needsRehash(){return false;} };
const auth = new Auth.AuthManager({
  profile: 'test', defaults: { guard: 'web', provider: 'users' },
  guards: { web: { driver: 'session', provider: 'users', remember: false, sessionKey: 'login_web' } },
  providers: { users: { driver: 'memory', users: [{ id: '1', email: 'one@example.test', password_hash: 'fake$password', status: 'active' }], passwordField: 'password_hash' } },
  hashing: { secret: '0123456789abcdef0123456789abcdef' }, keys: { masterKey: '0123456789abcdef0123456789abcdef' },
  mfa: { enabled: false, store: 'memory' }, atomic: { driver: 'memory', required: true }, diagnostics: { failFast: false }, security: { allowMemoryProviderInProduction: true },
}, { hasher, logger: { debug(){}, info(){}, warn(){}, error(){}, log(){} } });
try {
  const context = { req: { id: 'compat', headers: {}, method: 'POST', url: '/' }, session };
  const attempted = await auth.attempt(context, { email: 'one@example.test', password: 'password' });
  assert.equal(attempted === true || attempted?.id === '1', true);
  assert.equal((await auth.user(context)).id, '1');
  assert.equal(await auth.check(context), true);
  const loggedOut = await auth.logout(context);
  assert.equal(loggedOut === true || loggedOut === auth || loggedOut != null, true);
  assert.equal(await auth.guest(context), true);
} finally { await auth.close(); }
process.stdout.write(`Compatibility verified across ${baseline.exports.length} exports, ${Object.keys(baseline.methods).length} class contracts, and legacy login/logout probes\n`);
