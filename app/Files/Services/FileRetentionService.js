'use strict';

import { nowIso } from '../Support/canonical.js';
import { auditId } from '../Support/ids.js';

export class FileRetentionService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.store = options.store;
    this.workflow = options.workflow;
  }

  async plan(now = new Date()) {
    const assets = await this.repository.listAssets({ status: 'ACTIVE' });
    const due = [];
    for (const asset of assets) {
      if (!asset.retentionUntil || new Date(asset.retentionUntil).getTime() > now.getTime()) continue;
      const version = await this.repository.getVersion(asset.currentVersionId);
      if (version && ['RETAINED', 'REVOKED', 'REJECTED'].includes(version.state)) {
        due.push({ asset, version });
      }
    }
    return due;
  }

  async apply(item, actor, reason) {
    let version = await this.repository.getVersion(item.version.id);
    if (!version) return null;

    if (version.state !== 'RETAINED') {
      await this.workflow.transition(version.id, 'retain', {
        actor,
        idempotencyKey: `retention-retain:${version.id}`,
        reason,
      });
      version = await this.repository.getVersion(version.id);
    }

    const result = await this.workflow.transition(version.id, 'delete', {
      actor,
      idempotencyKey: `retention-delete:${version.id}`,
      reason,
    });
    const latest = await this.repository.getVersion(version.id);
    if (latest.storageKey) await this.store.delete(latest.storageKey);
    if (latest.quarantineKey) await this.store.deleteQuarantine(latest.quarantineKey);
    const asset = await this.repository.getAsset(item.asset.id);
    await this.repository.updateAsset(asset.id, asset.version, {
      status: 'DELETED', deletedAt: nowIso(),
    });
    await this.repository.appendAudit({
      id: auditId(asset.id, 'retention-delete'), assetId: asset.id,
      versionId: latest.id, engagementId: asset.scopeId,
      action: 'file.retention.deleted', actorId: actor.id,
      organizationId: actor.organizationId, reason, createdAt: nowIso(),
    });
    return result;
  }
}

export default FileRetentionService;
