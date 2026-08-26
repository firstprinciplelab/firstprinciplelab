'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveOperationJournal } from '../../resources/assets/js/live/delivery/LiveOperationJournal.js';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(String(key)) ? this.map.get(String(key)) : null; }
  setItem(key, value) { this.map.set(String(key), String(value)); }
  removeItem(key) { this.map.delete(String(key)); }
  clear() { this.map.clear(); }
}

test('browser operation journal is bounded and treats ambiguous timeout as outcomeUnknown', () => {
  globalThis.sessionStorage = new MemoryStorage();
  const journal = new LiveOperationJournal({ maxEntries: 16, ttlMs: 60_000, storageKey: 'journal-test' });
  for (let index = 0; index < 20; index++) {
    journal.admit({ operationId: `op:${index}`, componentId: 'counter', action: 'increment' });
  }
  assert.equal(journal.snapshot().entries, 16);
  assert.equal(journal.get('op:0'), null);

  journal.transition('op:19', 'written');
  const timedOut = journal.timeout('op:19');
  assert.equal(timedOut.state, 'outcomeUnknown');
  assert.equal(timedOut.error.code, 'LIVE_ACTION_TIMEOUT');
  assert.equal(journal.pending().some((record) => record.operationId === 'op:19'), true);

  const restored = new LiveOperationJournal({ maxEntries: 16, ttlMs: 60_000, storageKey: 'journal-test' });
  assert.equal(restored.get('op:19').state, 'outcomeUnknown');
  assert.ok(restored.snapshot().stats.restored > 0);
});
