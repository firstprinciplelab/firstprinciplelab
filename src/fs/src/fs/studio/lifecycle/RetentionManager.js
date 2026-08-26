'use strict';

import { parseDuration } from '../support/index.js';

export class RetentionManager {
  constructor(options = {}) {
    this.engineResolver = options.engineResolver || (() => options.engine || null);
    this.events = options.events || null;
    this.defaultRetentionMs = parseDuration(options.defaultRetentionMs, 0);
  }

  due(record, now = Date.now()) {
    if (!record) return false;
    const expiresAt = record.expiresAt || record.retentionUntil || record.customMeta?.expiresAt;
    if (expiresAt) return new Date(expiresAt).getTime() <= now;
    const retention = parseDuration(record.retentionMs || record.customMeta?.retentionMs, this.defaultRetentionMs);
    const created = new Date(record.createdAt || record.updatedAt || 0).getTime();
    return retention > 0 && Number.isFinite(created) && created + retention <= now;
  }

  async plan(filter = {}, options = {}) {
    const engine = this.engineResolver();
    const records = await engine.search({ ...filter, status: filter.status || 'ready' }, { limit: options.limit || 1000 }, options.context || {});
    const items = Array.isArray(records) ? records : records?.items || [];
    const due = items.filter((item) => this.due(item, options.now || Date.now()));
    return { ok: true, scanned: items.length, due: due.map((item) => ({ uri: item.uri, expiresAt: item.expiresAt || item.retentionUntil || null, revision: item.revision || null })) };
  }

  async apply(plan, options = {}) {
    const engine = this.engineResolver();
    const removed = [];
    const failed = [];
    for (const item of plan?.due || []) {
      try { await engine.remove(item.uri, { metadataRevision: item.revision }, options.context || {}); removed.push(item.uri); }
      catch (error) { failed.push({ uri: item.uri, error: error?.message || String(error), code: error?.code || null }); if (options.failFast) throw error; }
    }
    await this.events?.dispatch?.('storage:retention:applied', { removed: removed.length, failed: failed.length }).catch?.(() => {});
    return { ok: failed.length === 0, removed, failed };
  }
}

export default RetentionManager;
