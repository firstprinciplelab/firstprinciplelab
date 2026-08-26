#!/usr/bin/env node
'use strict';

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as Session from '../src/session/index.js';

const baseline = JSON.parse(await readFile(new URL('../contracts/v1-public-manifest.json', import.meta.url), 'utf8'));
for (const name of baseline.exports) assert.ok(name in Session, `Missing V1 export: ${name}`);
for (const [name, methods] of Object.entries(baseline.classes)) {
  const value = Session[name];
  assert.equal(typeof value, 'function', `Missing V1 class: ${name}`);
  for (const method of methods) {
    assert.equal(typeof value.prototype?.[method], 'function', `Missing V1 method: ${name}.${method}`);
  }
}

const store = new Session.MemoryStore({ autoPrune: false });
const manager = new Session.SessionManager({
  profile: 'compat',
  secret: Buffer.alloc(32, 7),
  store,
  cookieName: 'rawnode_sid',
  saveUninitialized: false,
  resave: false,
});
try {
  const id = manager.newId();
  const saved = await manager.saveSession(id, { locale: 'en' }, manager.ttlMs(), { expectedVersion: 0 });
  assert.equal(saved.ok, true);
  const token = manager.tokenForStateful(id, {}, { secure: false });
  assert.equal(typeof token, 'string');
  const loaded = await manager.getSession(`rawnode_sid=${encodeURIComponent(token)}`, { secure: false });
  assert.equal(loaded.session.locale, 'en');
  assert.equal(typeof Session.createSessionMiddleware, 'function');
  assert.equal(Session.default, Session.createSessionMiddleware);
} finally {
  await manager.close();
}

process.stdout.write(`Compatibility verified across ${baseline.exports.length} V1 exports, ${Object.keys(baseline.classes).length} classes, and legacy lifecycle probes\n`);
