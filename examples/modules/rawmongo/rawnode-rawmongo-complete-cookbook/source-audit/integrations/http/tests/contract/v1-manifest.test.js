'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as runtime from '../../src/index.js';
import { RawRequest } from '../../src/http/request.js';
import { RawResponse } from '../../src/http/response.js';

const baseline = JSON.parse(await readFile(new URL('../fixtures/v1-public-manifest.json', import.meta.url), 'utf8'));

function members(value, functionsOnly = false) {
  const names = new Set();
  let object = value;
  while (object && object !== Object.prototype && object !== Function.prototype) {
    for (const name of Object.getOwnPropertyNames(object)) {
      if (name === 'constructor') continue;
      if (!functionsOnly) names.add(name);
      else { try { if (typeof value[name] === 'function') names.add(name); } catch {} }
    }
    object = Object.getPrototypeOf(object);
  }
  return names;
}

function assertSubset(expected, actual, label) {
  for (const name of expected) assert.ok(actual.has(name), `${label} is missing v1 member ${name}`);
}

test('the captured v1 public manifest remains an additive subset of the enterprise surface', () => {
  assertSubset(baseline.moduleExports, new Set(Object.keys(runtime)), 'module exports');
  assertSubset(baseline.factoryStatics, new Set(Object.getOwnPropertyNames(runtime.default)), 'factory statics');

  const app = runtime.default({ profile: 'compat' });
  assertSubset(baseline.applicationMethods, members(app, true), 'application');
  assertSubset(baseline.requestPrototype, members(RawRequest.prototype), 'request prototype');
  assertSubset(baseline.responsePrototype, members(RawResponse.prototype), 'response prototype');
});

test('compat profile retains historical response, setting and chain semantics', () => {
  const app = runtime.default();
  assert.equal(app.profile(), 'compat');
  assert.equal(app.set('answer', 42), app);
  assert.equal(app.get('answer'), 42);
  assert.equal(app.get('/compat', (_req, res) => res.send('ok')), app);
  assert.equal(app.onNotFound(() => {}), app);
  assert.equal(app.onError(() => {}), app);
});
