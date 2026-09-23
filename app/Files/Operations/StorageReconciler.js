'use strict';

import { stableId } from '../Support/canonical.js';
import StorageInventory from './StorageInventory.js';

export class StorageReconciler {
  constructor(options = {}) {
    this.repository = options.repository;
    this.store = options.store;
    this.inventory = options.inventory || new StorageInventory(options);
    this.maxItems = Math.max(1, Number(options.maxItems || 100_000));
    this.quarantineMaxAgeMs = Math.max(0, Number(options.quarantineMaxAgeMs || 24 * 60 * 60 * 1000));
  }

  async inspect(options = {}) {
    const inventory = await this.inventory.inspect({ maxItems: options.maxItems || this.maxItems });
    const counts = inventory.counts;
    const critical = Number(counts.missingStored || 0)
      + Number(counts.sizeMismatches || 0)
      + Number(counts.duplicateStored || 0);
    const warning = Number(counts.orphanStored || 0)
      + Number(counts.orphanQuarantine || 0)
      + Number(counts.missingQuarantine || 0)
      + Number(counts.duplicateQuarantine || 0);
    return Object.freeze({
      status: critical ? 'UNHEALTHY' : warning ? 'DEGRADED' : 'HEALTHY',
      inventory,
      issues: Object.freeze([
        ...(critical ? [{ code: 'FILE_STORAGE_AUTHORITY_BROKEN', severity: 'critical', count: critical }] : []),
        ...(warning ? [{ code: 'FILE_STORAGE_RECONCILIATION_REQUIRED', severity: 'warning', count: warning }] : []),
      ]),
    });
  }

  async planQuarantineCleanup(options = {}) {
    const inventory = options.inventory || await this.inventory.inspect({ maxItems: options.maxItems || this.maxItems });
    const now = Number(options.now || Date.now());
    const olderThanMs = Math.max(0, Number(options.olderThanMs ?? this.quarantineMaxAgeMs));
    const candidates = inventory.orphanQuarantine.filter((item) => {
      const timestamp = Date.parse(item.modifiedAt || item.createdAt || '');
      return Number.isFinite(timestamp) && timestamp <= now - olderThanMs;
    });
    return Object.freeze({
      id: stableId('fpl-file-quarantine-plan', inventory.fingerprint, now, olderThanMs),
      inventoryFingerprint: inventory.fingerprint,
      createdAt: new Date(now).toISOString(),
      olderThanMs,
      candidates: Object.freeze(candidates),
      totalBytes: candidates.reduce((sum, item) => sum + Number(item.bytes || 0), 0),
    });
  }

  async applyQuarantineCleanup(plan, actor, reason) {
    const normalizedReason = String(reason || '').trim();
    if (normalizedReason.length < 30) throw new TypeError('Quarantine cleanup requires a reason of at least 30 characters.');
    const current = await this.inventory.inspect({ maxItems: this.maxItems });
    if (current.fingerprint !== plan.inventoryFingerprint) {
      const error = new Error('Storage inventory changed before quarantine cleanup.');
      error.code = 'FILE_STORAGE_INVENTORY_CONFLICT';
      throw error;
    }
    const deleted = [];
    for (const candidate of plan.candidates) {
      if (await this.store.deleteQuarantine(candidate.key)) deleted.push(candidate.key);
    }
    await this.repository.appendOperationsAudit({
      id: stableId('fpl-file-operations-audit', plan.id, actor?.id, 'quarantine-cleanup'),
      action: 'file.quarantine.cleanup',
      actorId: actor?.id || null,
      organizationId: actor?.organizationId || null,
      resourceType: 'storage-inventory',
      resourceId: plan.inventoryFingerprint,
      reason: normalizedReason,
      result: { candidates: plan.candidates.length, deleted: deleted.length, keys: deleted },
      createdAt: new Date().toISOString(),
    });
    return Object.freeze({ planId: plan.id, deleted: Object.freeze(deleted) });
  }
}

export default StorageReconciler;
