'use strict';

import { ConfigSnapshot } from './ConfigSnapshot.js';
import { deepFreeze, diffValues, safeClone } from '../internal/primitives.js';
import { HistoryStore } from '../storage/HistoryStore.js';

export class SnapshotCell {
  constructor(options = {}) {
    this.freezeSnapshots = options.freezeSnapshots === true;
    this.version = 0;
    this.generation = 0;
    this.history = options.history instanceof HistoryStore ? options.history : new HistoryStore(options.history || options);
    const initial = options.initial && typeof options.initial === 'object' ? safeClone(options.initial) : Object.create(null);
    if (this.freezeSnapshots) deepFreeze(initial);
    this.current = new ConfigSnapshot(initial, { version: 0, generation: 0, source: 'initial', actor: 'system' });
    this.history.add({ ...this.current.describe(), changedPathCount: 0, changedPaths: [] }, this.current.value);
  }

  read() { return this.current.value; }
  snapshot() { return this.current; }

  commit(candidate, options = {}) {
    const before = this.current;
    const generation = Number(options.generation || ++this.generation);
    if (generation < this.current.generation) return { committed: false, stale: true, snapshot: this.current, changes: [] };
    const value = options.clone === false ? candidate : safeClone(candidate || Object.create(null));
    if (this.freezeSnapshots || options.freeze === true) deepFreeze(value);
    const next = new ConfigSnapshot(value, {
      version: ++this.version,
      generation,
      previousHash: before.hash,
      source: options.source,
      actor: options.actor,
      metadata: options.metadata,
    });
    const changes = diffValues(before.value, next.value, { limit: options.diffLimit || 4096 });
    this.current = next;
    this.history.add({ ...next.describe(), changedPathCount: changes.length, changedPaths: changes.map((change) => change.path) }, next.value);
    return { committed: true, stale: false, before, snapshot: next, changes };
  }

  rollback(version, options = {}) {
    const target = this.history.get(version);
    if (!target) return { committed: false, missing: true, version };
    return this.commit(target.snapshot, { ...options, source: options.source || 'rollback', metadata: { ...(options.metadata || {}), rolledBackTo: Number(version) } });
  }

  describe() { return Object.freeze({ ...this.current.describe(), history: this.history.snapshot() }); }
}

export default SnapshotCell;
