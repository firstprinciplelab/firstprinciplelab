'use strict';

export class PaymentHealth {
  constructor(options = {}) {
    this.providers = options.providers || null;
    this.stores = options.stores || {};
    this.queue = options.queue || null;
    this.bulkhead = options.bulkhead || null;
    this.circuits = options.circuits || null;
    this.ledger = options.ledger || null;
  }

  async snapshot(context = {}) {
    const providers = await this.providers?.health?.(context) || {};
    const stores = {};
    for (const [name, store] of Object.entries(this.stores)) {
      try {
        stores[name] = typeof store?.health === 'function'
          ? await store.health(context)
          : (store?.snapshot?.() || { status: store ? 'unknown' : 'missing' });
      } catch (error) {
        stores[name] = { ok: false, status: 'unhealthy', error: error?.message || String(error) };
      }
    }
    const circuits = this.circuits?.snapshot?.()
      || (this.circuits instanceof Map
        ? Object.fromEntries(Array.from(this.circuits, ([name, circuit]) => [name, circuit.snapshot?.() || null]))
        : {});
    const unhealthyProvider = Object.values(providers).some((item) => item?.ok === false || item?.status === 'unhealthy');
    const unhealthyStore = Object.values(stores).some((item) => item?.ok === false || item?.status === 'unhealthy' || item?.status === 'missing');
    return {
      ok: !unhealthyProvider && !unhealthyStore,
      status: unhealthyProvider || unhealthyStore ? 'degraded' : 'healthy',
      providers,
      stores,
      queue: this.queue?.snapshot?.() || null,
      bulkhead: this.bulkhead?.snapshot?.() || null,
      circuits,
      ledger: this.ledger?.snapshot?.() || null,
      checkedAt: new Date().toISOString(),
    };
  }
}

export default PaymentHealth;
