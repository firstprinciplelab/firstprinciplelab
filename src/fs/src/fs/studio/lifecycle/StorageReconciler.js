'use strict';

import { safeError } from '../support/index.js';

export class StorageReconciler {
  constructor(options = {}) {
    this.engineResolver = options.engineResolver || (() => options.engine || null);
    this.events = options.events || null;
  }

  status(options = {}) {
    const engine = this.engineResolver();
    return engine?.reconciliationStatus?.(options) || [];
  }

  async plan(options = {}) {
    const entries = await Promise.resolve(this.status({ status: options.status || 'pending', limit: options.limit || 1000 }));
    return { ok: true, generatedAt: new Date().toISOString(), entries: Array.isArray(entries) ? entries : entries?.items || [], count: Array.isArray(entries) ? entries.length : entries?.items?.length || 0 };
  }

  async apply(plan, options = {}) {
    const engine = this.engineResolver();
    const registry = engine?.reconciliation;
    const resolved = [];
    const failed = [];
    for (const entry of plan?.entries || []) {
      try {
        if (typeof options.handler === 'function') await options.handler(entry, { engine, registry });
        else if (entry?.details?.destination && entry?.details?.sourceDeleted === false && options.removeDuplicateSource === true) {
          await engine.remove(entry.details.source, {}, options.context || {});
        }
        if (registry?.resolve) await registry.resolve(entry.id, { resolution: options.resolution || 'operator-reviewed', resolvedAt: new Date().toISOString() });
        resolved.push(entry.id);
      } catch (error) {
        failed.push({ id: entry?.id || null, error: safeError(error) });
        if (options.failFast) throw error;
      }
    }
    await this.events?.dispatch?.('storage:reconciliation:resolved', { resolved: resolved.length, failed: failed.length }).catch?.(() => {});
    return { ok: failed.length === 0, resolved, failed };
  }
}

export default StorageReconciler;
