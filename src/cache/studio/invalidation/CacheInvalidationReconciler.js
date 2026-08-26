'use strict';

import { resolveService } from '../support/index.js';

export class CacheInvalidationReconciler {
  constructor(options = {}) {
    this.app = options.app || null;
  }

  snapshot() {
    const invalidation = resolveService(this.app, [
      'cache.invalidation',
      'cache.manager',
    ], null);
    const bus = invalidation?.bus
      || invalidation?._bus
      || invalidation?.snapshot?.()
      || null;
    return Object.freeze({
      ok: Boolean(invalidation),
      available: Boolean(invalidation),
      bus: bus?.snapshot?.() || bus || null,
    });
  }

  async reconcile(options = {}) {
    const manager = resolveService(this.app, ['cache.manager'], null);
    if (!manager) throw new Error('Cache manager is unavailable.');
    const bus = manager._bus || null;
    if (typeof bus?.reconcile === 'function') {
      return await bus.reconcile(options);
    }
    if (typeof manager.reconcileInvalidation === 'function') {
      return await manager.reconcileInvalidation(options);
    }
    return Object.freeze({
      ok: false,
      supported: false,
      reason: 'invalidation-reconciliation-unavailable',
    });
  }
}

export default CacheInvalidationReconciler;
