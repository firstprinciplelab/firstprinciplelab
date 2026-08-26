'use strict';

/**
 * Reusable store conformance probe. It throws on the first violated contract and
 * returns a compact report when every invariant passes.
 */
export async function runSessionStoreContractSuite(factory, options = {}) {
  if (typeof factory !== 'function') throw new TypeError('runSessionStoreContractSuite(factory) requires a store factory.');
  const store = await factory();
  const id = options.id || `contract:${Date.now()}:${Math.random().toString(16).slice(2)}`;
  const checks = [];
  const assert = (condition, name, details = null) => { if (!condition) throw Object.assign(new Error(`Session store contract failed: ${name}`), { code: 'SESSION_STORE_CONTRACT_FAILED', details }); checks.push({ name, ok: true }); };
  try {
    const created = typeof store.compareAndSwap === 'function'
      ? await store.compareAndSwap(id, { count: 1 }, 60_000, 0, {})
      : await store.set(id, { count: 1 }, 60_000, {});
    assert(created?.ok !== false, 'create', created);
    const first = await (store.getWithMeta?.(id) || store.get(id));
    assert(!!first, 'read_after_create');
    const version = first.version ?? created?.version ?? 1;
    if (typeof store.compareAndSwap === 'function') {
      const [left, right] = await Promise.all([
        store.compareAndSwap(id, { count: 2 }, 60_000, version, {}),
        store.compareAndSwap(id, { count: 3 }, 60_000, version, {}),
      ]);
      assert([left, right].filter((result) => result?.ok === true).length === 1, 'atomic_cas_single_winner', { left, right });
      assert([left, right].filter((result) => result?.conflict === true).length === 1, 'atomic_cas_conflict', { left, right });
    }
    if (typeof store.touch === 'function') assert(await store.touch(id, 60_000) !== false, 'touch');
    if (typeof store.ttl === 'function') assert((await store.ttl(id)) == null || (await store.ttl(id)) >= 0, 'ttl');
    assert(await store.destroy(id) !== false, 'destroy');
    assert((await store.get(id)) == null, 'read_after_destroy');
    return { ok: true, driver: store.name || store.constructor?.name || 'custom', checks };
  } finally {
    try { await store.destroy?.(id); } catch {}
    if (options.close !== false) await store.close?.();
  }
}
export default runSessionStoreContractSuite;
