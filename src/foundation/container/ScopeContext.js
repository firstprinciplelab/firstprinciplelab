'use strict';

let scopeCounter = 0;
const SCOPE_META = Symbol.for('rawnode.container.scope-meta');

export function createScopeContext(name, initial = null, parent = null, metadata = null) {
  const store = initial instanceof Map ? initial : new Map();

  if (!(initial instanceof Map) && initial && typeof initial === 'object') {
    for (const key of Reflect.ownKeys(initial)) store.set(key, initial[key]);
  }

  if (!store[SCOPE_META]) {
    Object.defineProperty(store, SCOPE_META, {
      configurable: false,
      enumerable: false,
      writable: false,
      value: {
        id: `scope-${++scopeCounter}`,
        name: String(name || 'scope'),
        parent: parent || null,
        metadata: metadata && typeof metadata === 'object' ? { ...metadata } : Object.create(null),
        createdAt: Date.now(),
        closedAt: null,
        state: 'active',
        disposers: [],
      },
    });
  }

  return store;
}

export function getScopeMeta(store) {
  return store?.[SCOPE_META] || null;
}

export function registerScopeDisposer(store, record) {
  const meta = getScopeMeta(store);
  if (!meta || meta.state !== 'active') return false;
  meta.disposers.push(record);
  return true;
}

export function findScope(store, name = null) {
  let current = store || null;
  while (current) {
    const meta = getScopeMeta(current);
    if (!meta) return null;
    if (name === null || meta.name === name) return current;
    current = meta.parent;
  }
  return null;
}

export function scopeSnapshot(store) {
  const meta = getScopeMeta(store);
  if (!meta) return null;
  return {
    id: meta.id,
    name: meta.name,
    state: meta.state,
    createdAt: meta.createdAt,
    closedAt: meta.closedAt,
    ageMs: (meta.closedAt || Date.now()) - meta.createdAt,
    size: store.size,
    disposerCount: meta.disposers.length,
    metadata: { ...meta.metadata },
    parentId: getScopeMeta(meta.parent)?.id || null,
  };
}

export async function disposeScope(store, reason = 'scope-exit') {
  const meta = getScopeMeta(store);
  if (!meta || meta.state === 'closed' || meta.state === 'closing') return [];

  meta.state = 'closing';
  const errors = [];

  for (let i = meta.disposers.length - 1; i >= 0; i--) {
    const record = meta.disposers[i];
    try {
      await record.dispose(reason);
    } catch (error) {
      errors.push({ ...record, error });
    }
  }

  meta.disposers.length = 0;
  meta.state = 'closed';
  meta.closedAt = Date.now();
  return errors;
}

export function disposeScopeSync(store, reason = 'scope-exit') {
  const meta = getScopeMeta(store);
  if (!meta || meta.state === 'closed' || meta.state === 'closing') return [];

  meta.state = 'closing';
  const errors = [];

  for (let i = meta.disposers.length - 1; i >= 0; i--) {
    const record = meta.disposers[i];
    try {
      const result = record.dispose(reason);
      if (result && typeof result.then === 'function') {
        queueMicrotask(() => result.catch(() => {}));
      }
    } catch (error) {
      errors.push({ ...record, error });
    }
  }

  meta.disposers.length = 0;
  meta.state = 'closed';
  meta.closedAt = Date.now();
  return errors;
}

export { SCOPE_META };
