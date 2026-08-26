'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPayloadBytes, cloneBounded, getPath, safeUrl, setPath } from '../../resources/assets/js/live/shared/safe.js';

test('browser safety helpers reject prototype paths and oversized payloads', () => {
  const target = {};
  assert.throws(() => setPath(target, '__proto__.polluted', true), /Unsafe state path/);
  assert.equal({}.polluted, undefined);
  assert.throws(() => assertPayloadBytes('x'.repeat(32), 8), /exceeds/);
  setPath(target, 'profile.name', 'RawNode');
  assert.equal(getPath(target, 'profile.name'), 'RawNode');
});

test('bounded cloning and URL policy preserve safe values', () => {
  const copy = cloneBounded({ a: [1, 2, 3] }, { maxDepth: 8, maxBytes: 1024 });
  assert.equal(JSON.stringify(copy), JSON.stringify({ a: [1, 2, 3] }));
  const url = safeUrl('/dashboard', { base: 'https://rawnode.test/app', sameOrigin: true });
  assert.equal(url.origin, 'https://rawnode.test');
  assert.throws(() => safeUrl('https://evil.test/', { base: 'https://rawnode.test/', sameOrigin: true }), /origin/);
});
