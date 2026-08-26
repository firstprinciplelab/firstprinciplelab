'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveResumeRegistry } from '../../src/live/src/vnext/resume/LiveResumeRegistry.js';

test('resume tokens are signed, bounded, refreshable, and explicit on miss', () => {
  let now = 5_000;
  const registry = new LiveResumeRegistry({ secret: 'resume-test-secret', ttlMs: 1_000, clock: () => now });
  const issued = registry.issue({ id: () => 'connection-1', rooms: new Set(['public.chat']) }, {
    protocolVersion: 3,
    capabilities: ['resume'],
    identityHash: 'user-hash',
    operationIds: ['op-one'],
  });

  const resolved = registry.resolve(issued.token);
  assert.equal(resolved.ok, true);
  assert.deepEqual(resolved.record.rooms, ['public.chat']);

  const refreshed = registry.refresh(issued.token, { rooms: ['public.chat', 'public.news'] });
  assert.equal(refreshed.ok, true);
  assert.deepEqual(registry.resolve(refreshed.token).record.rooms, ['public.chat', 'public.news']);

  assert.equal(registry.resolve(`${issued.token}tampered`).ok, false);
  now += 1_001;
  const expired = registry.resolve(refreshed.token);
  assert.equal(expired.ok, false);
  assert.equal(expired.rehydrate, true);
});

test('refresh moves a resume record behind earlier expirations', () => {
  let now = 0;
  const registry = new LiveResumeRegistry({
    secret: 'resume-secret-used-only-for-tests',
    ttlMs: 1_000,
    maxEntries: 8,
    clock: () => now,
  });
  const first = registry.issue({ id: () => 'first', rooms: new Set() });
  now = 500;
  const second = registry.issue({ id: () => 'second', rooms: new Set() });
  now = 900;
  const refreshed = registry.refresh(first.token);
  assert.equal(refreshed.ok, true);

  now = 1_501;
  registry.prune();
  assert.equal(registry.resolve(second.token).ok, false);
  assert.equal(registry.resolve(refreshed.token).ok, true);
});
