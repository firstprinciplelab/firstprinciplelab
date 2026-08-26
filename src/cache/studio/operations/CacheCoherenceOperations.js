'use strict';

import { resolveService, redact } from '../support/index.js';

export class CacheCoherenceOperations {
  constructor(options = {}) {
    this.app = options.app || null;
  }

  snapshot() {
    const manager = resolveService(this.app, ['cache.manager'], null);
    const invalidation = resolveService(
      this.app,
      ['cache.invalidation'],
      null,
    );
    return Object.freeze({
      ok: Boolean(manager),
      manager: redact(manager?.snapshot?.() || null),
      invalidation: redact(
        invalidation?.snapshot?.()
        || invalidation?.bus?.snapshot?.()
        || null,
      ),
    });
  }

  async reconcile(options = {}) {
    const manager = resolveService(this.app, ['cache.manager'], null);
    if (typeof manager?.reconcileInvalidation === 'function') {
      return await manager.reconcileInvalidation(options);
    }
    if (typeof manager?._bus?.reconcile === 'function') {
      return await manager._bus.reconcile(options);
    }
    return Object.freeze({
      ok: false,
      supported: false,
      reason: 'coherence-reconciliation-unavailable',
    });
  }
}

export default CacheCoherenceOperations;
