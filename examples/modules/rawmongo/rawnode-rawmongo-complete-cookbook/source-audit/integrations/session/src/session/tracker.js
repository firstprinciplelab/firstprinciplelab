'use strict';

// src/session/tracker.js
// Revisioned deep mutation journal. Existing dirty-tracker methods remain intact.

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isTrackable(value) {
  return Array.isArray(value) || isPlainObject(value);
}

function segment(value) {
  if (typeof value === 'symbol') return value.description ? `[${value.description}]` : '[symbol]';
  return String(value);
}

function joinPath(base, property) {
  const next = segment(property);
  return base ? `${base}.${next}` : next;
}

export class SessionMutationJournal {
  constructor(options = {}) {
    this.maxOperations = Number.isSafeInteger(options.maxOperations) ? Math.max(16, options.maxOperations) : 4096;
    this.revision = 0;
    this.committedRevision = 0;
    this.changedPaths = new Set();
    this.deletedPaths = new Set();
    this.operations = [];
    this.droppedOperations = 0;
    this.paused = 0;
  }

  record(type = 'touch', path = '*', details = undefined) {
    if (this.paused > 0) return this.revision;
    const revision = ++this.revision;
    const normalizedPath = String(path || '*');
    if (type === 'delete' || type === 'clear') this.deletedPaths.add(normalizedPath);
    else this.changedPaths.add(normalizedPath);
    if (this.operations.length < this.maxOperations) {
      this.operations.push({ revision, type, path: normalizedPath, details });
    } else {
      this.droppedOperations++;
    }
    return revision;
  }

  semantic(type, path, details = undefined) {
    return this.record(type, path, details);
  }

  isDirty() { return this.revision > this.committedRevision; }
  hasChangesSince(revision = this.committedRevision) { return this.revision > Number(revision || 0); }

  markCommitted(revision = this.revision) {
    this.committedRevision = Math.max(this.committedRevision, Math.min(this.revision, Number(revision) || 0));
    if (this.operations.length) this.operations = this.operations.filter((entry) => entry.revision > this.committedRevision);
    if (!this.isDirty()) {
      this.changedPaths.clear();
      this.deletedPaths.clear();
    }
    return this.committedRevision;
  }

  reset() {
    this.committedRevision = this.revision;
    this.changedPaths.clear();
    this.deletedPaths.clear();
    this.operations.length = 0;
    this.droppedOperations = 0;
  }

  runUntracked(callback) {
    this.paused++;
    try { return callback(); }
    finally { this.paused--; }
  }


  checkpoint() {
    return Object.freeze({
      revision: this.revision,
      committedRevision: this.committedRevision,
      changedPaths: [...this.changedPaths],
      deletedPaths: [...this.deletedPaths],
      operations: this.operations.map((entry) => ({ ...entry })),
      droppedOperations: this.droppedOperations,
    });
  }

  rollback(checkpoint) {
    if (!checkpoint || !Number.isSafeInteger(checkpoint.revision)) return false;
    this.revision = checkpoint.revision;
    this.committedRevision = Math.min(checkpoint.committedRevision ?? this.committedRevision, this.revision);
    this.changedPaths = new Set(checkpoint.changedPaths || []);
    this.deletedPaths = new Set(checkpoint.deletedPaths || []);
    this.operations = (checkpoint.operations || []).map((entry) => ({ ...entry }));
    this.droppedOperations = Number(checkpoint.droppedOperations) || 0;
    return true;
  }

  snapshot() {
    return Object.freeze({
      revision: this.revision,
      committedRevision: this.committedRevision,
      dirty: this.isDirty(),
      changedPaths: Object.freeze([...this.changedPaths]),
      deletedPaths: Object.freeze([...this.deletedPaths]),
      operations: Object.freeze(this.operations.map((entry) => Object.freeze({ ...entry }))),
      droppedOperations: this.droppedOperations,
    });
  }

  changesSince(revision = 0) {
    return this.operations.filter((entry) => entry.revision > revision).map((entry) => ({ ...entry }));
  }
}

/**
 * Creates a deep Proxy and a revisioned journal.
 * Compatibility methods: markDirty(), isDirty(), resetDirty().
 */
export function createMutationTracker(target, options = {}) {
  const deep = options.deep !== false;
  const journal = options.journal instanceof SessionMutationJournal
    ? options.journal
    : new SessionMutationJournal(options);
  const proxyByTarget = new WeakMap();
  const targetByProxy = new WeakMap();

  let mutationGuard = typeof options.beforeMutation === 'function' ? options.beforeMutation : null;

  const beforeMutation = (operation) => {
    if (typeof mutationGuard !== 'function') return;
    mutationGuard({ ...operation, revision: journal.revision + 1 });
  };

  const unwrap = (value) => targetByProxy.get(value) || value;

  const wrap = (object, basePath = '') => {
    if (!deep || !isTrackable(object)) return object;
    const existing = proxyByTarget.get(object);
    if (existing) return existing;

    const proxy = new Proxy(object, {
      get(current, property, receiver) {
        const value = Reflect.get(current, property, receiver);
        return wrap(value, joinPath(basePath, property));
      },

      set(current, property, value) {
        if (typeof property === 'string' && DANGEROUS_KEYS.has(property)) return false;
        const previous = Reflect.get(current, property, current);
        const next = unwrap(value);
        if (Object.is(previous, next)) return true;
        const path = joinPath(basePath, property);
        beforeMutation({ type: 'set', path, previous, value: next });
        const applied = Reflect.set(current, property, next, current);
        if (applied && !(Array.isArray(current) && property === 'length')) journal.record('set', path);
        return applied;
      },

      deleteProperty(current, property) {
        if (!Object.prototype.hasOwnProperty.call(current, property)) return true;
        const path = joinPath(basePath, property);
        beforeMutation({ type: 'delete', path, previous: current[property] });
        const applied = Reflect.deleteProperty(current, property);
        if (applied) journal.record('delete', path);
        return applied;
      },

      defineProperty(current, property, descriptor) {
        if (typeof property === 'string' && DANGEROUS_KEYS.has(property)) return false;
        const frameworkDefinition = descriptor?.enumerable === false && options.trackNonEnumerable !== true;
        if (frameworkDefinition || journal.paused > 0) return Reflect.defineProperty(current, property, descriptor);
        const path = joinPath(basePath, property);
        beforeMutation({ type: 'define', path, descriptor });
        const applied = Reflect.defineProperty(current, property, descriptor);
        if (applied) journal.record('define', path);
        return applied;
      },
    });

    proxyByTarget.set(object, proxy);
    targetByProxy.set(proxy, object);
    return proxy;
  };

  const proxy = wrap(target);

  return {
    target,
    proxy,
    journal,
    unwrap,
    markDirty(path = '*', type = 'touch', details = undefined) {
      beforeMutation({ type, path, details });
      return journal.record(type, path, details);
    },
    recordOperation(type, path, details = undefined) {
      beforeMutation({ type, path, details });
      return journal.semantic(type, path, details);
    },
    mutate(type, path, callback, details = undefined) {
      beforeMutation({ type, path, details });
      const result = journal.runUntracked(callback);
      if (result && typeof result.then === 'function') {
        return result.then((value) => { journal.semantic(type, path, details); return value; });
      }
      journal.semantic(type, path, details);
      return result;
    },
    setMutationGuard(callback) { mutationGuard = typeof callback === 'function' ? callback : null; return this; },
    isDirty: () => journal.isDirty(),
    resetDirty: () => journal.reset(),
    markCommitted: (revision) => journal.markCommitted(revision),
    revision: () => journal.revision,
    committedRevision: () => journal.committedRevision,
    hasChangesSince: (revision) => journal.hasChangesSince(revision),
    changesSince: (revision) => journal.changesSince(revision),
    operationsSince: (revision) => journal.changesSince(revision),
    checkpoint: () => journal.checkpoint(),
    rollback: (checkpoint) => journal.rollback(checkpoint),
    snapshot: () => journal.snapshot(),
    runUntracked: (callback) => journal.runUntracked(callback),
    suspend: (callback) => journal.runUntracked(callback),
  };
}

export function isPlainObjectSession(value) {
  return isPlainObject(value);
}
