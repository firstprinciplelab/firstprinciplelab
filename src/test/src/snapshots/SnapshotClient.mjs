'use strict';

import { serializeSnapshot } from './serializer.mjs';
import { formatDiff } from '../assertions/diff.mjs';

export class SnapshotClient {
  constructor({ records = {}, update = false, file = null, maxBytes = 16 * 1024 * 1024 } = {}) {
    this.file = file;
    this.records = { ...(records || {}) };
    this.update = update === true;
    this.maxBytes = maxBytes;
    this.used = new Set();
    this.changes = [];
    this.stats = { matched: 0, added: 0, updated: 0, failed: 0 };
  }

  beginTest(path) { return this.createScope(path); }
  createScope(path) {
    const client = this;
    const testPath = Array.from(path || ['unknown']);
    let ordinal = 0;
    return {
      serialize: (value) => client.serialize(value),
      match(value, name = undefined) {
        ordinal += 1;
        return client._match(testPath, ordinal, value, name);
      },
    };
  }
  serialize(value) { return serializeSnapshot(value); }

  checkpoint() {
    return { records: { ...this.records }, changes: this.changes.length, used: new Set(this.used), stats: { ...this.stats } };
  }
  rollback(checkpoint) {
    if (!checkpoint) return;
    this.records = { ...checkpoint.records };
    this.changes.length = checkpoint.changes;
    this.used = new Set(checkpoint.used);
    this.stats = { ...checkpoint.stats };
  }

  _match(testPath, ordinal, value, name = undefined) {
    const key = name ? `${testPath.join(' > ')} :: ${String(name)}` : `${testPath.join(' > ')} :: ${ordinal}`;
    const actual = this.serialize(value);
    if (Buffer.byteLength(actual) > this.maxBytes) {
      const error = new Error(`Snapshot '${key}' exceeds the configured ${this.maxBytes}-byte limit.`);
      error.code = 'RNT_SNAPSHOT_TOO_LARGE';
      throw error;
    }
    this.used.add(key);
    const expected = this.records[key];
    if (expected === actual) {
      this.stats.matched++;
      return { key, matched: true, status: 'matched', actual, expected };
    }
    if (this.update) {
      const status = expected === undefined ? 'added' : 'updated';
      this.records[key] = actual;
      this.changes.push({ key, status, value: actual });
      this.stats[status]++;
      return { key, matched: true, status, actual, expected };
    }
    this.stats.failed++;
    return {
      key,
      matched: false,
      status: expected === undefined ? 'missing' : 'mismatch',
      actual,
      expected,
      message: expected === undefined ? `Snapshot '${key}' does not exist.` : `Snapshot '${key}' does not match.`,
      diff: expected === undefined ? actual : formatDiff(actual, expected),
    };
  }

  transaction() {
    return {
      file: this.file,
      records: this.records,
      used: Array.from(this.used),
      changes: this.changes,
      stats: this.stats,
    };
  }
}
