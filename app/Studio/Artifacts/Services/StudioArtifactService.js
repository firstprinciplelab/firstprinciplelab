'use strict';

import { createFileGrant } from '#app/Files/Contracts/FileGrant.js';
import { createFileAcknowledgement } from '#app/Files/Contracts/FileAcknowledgement.js';
import { grantId, acknowledgementId, auditId, outboxId } from '#app/Files/Support/ids.js';
import { nowIso, stableId } from '#app/Files/Support/canonical.js';
import FILE_EVENTS from '#app/Files/Events/FileEvents.js';
import { FileNotFoundError, FileValidationError } from '#app/Files/Errors/FileErrors.js';

export class StudioArtifactService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.uploads = options.uploads;
    this.downloads = options.downloads;
    this.workflow = options.workflow;
    this.access = options.access;
    this.classification = options.classification;
    this.studio = options.studio;
  }

  async listInternal(engagementId, actor) {
    const engagement = await this.studio.engagementService.getEngagement(engagementId);
    if (engagement.organizationId !== actor.organizationId) throw new FileNotFoundError();
    const assets = await this.repository.listAssets({ scopeType: 'studio-engagement', scopeId: engagement.id });
    return Promise.all(assets.map(async (asset) => ({ asset, version: await this.repository.getVersion(asset.currentVersionId) })));
  }

  async listClient(engagementId, actor) {
    const engagement = await this.studio.engagementService.getEngagement(engagementId);
    if (engagement.clientOrganizationId !== actor.organizationId) throw new FileNotFoundError();
    const assets = await this.repository.listAssets({ scopeType: 'studio-engagement', scopeId: engagement.id, clientOrganizationId: actor.organizationId });
    const output = [];
    for (const asset of assets) {
      const version = await this.repository.getVersion(asset.currentVersionId);
      try {
        const grant = await this.access.assertClient(actor, asset, version, this.repository);
        output.push({ asset, version, grant });
      } catch {}
    }
    return output;
  }

  async show(assetId, actor, client = false) {
    const asset = await this.repository.getAsset(assetId);
    if (!asset) throw new FileNotFoundError();
    const version = await this.repository.getVersion(asset.currentVersionId);
    if (client) await this.access.assertClient(actor, asset, version, this.repository);
    else this.access.assertInternal(actor, asset, 'studio.artifacts.read');
    const [versions, grants, acknowledgements, audit, workflow] = await Promise.all([
      this.repository.listVersions(asset.id),
      this.repository.listGrants({ assetId: asset.id }),
      this.repository.listAcknowledgements({ assetId: asset.id }),
      this.repository.listAudit({ assetId: asset.id }),
      this.workflow.snapshot(version.id),
    ]);
    return Object.freeze({ asset, version, versions, grants, acknowledgements, audit, workflow });
  }

  async approveInternalReview(assetId, input, actor) {
    const { asset, version } = await this.show(assetId, actor, false);
    return this.workflow.transition(version.id, 'approve_internal_review', {
      actor,
      expectedVersion: input.expectedVersion,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
    });
  }

  async publishToClient(assetId, input, actor) {
    const { asset, version } = await this.show(assetId, actor, false);
    this.classification.assertClientShareable(version.classification);
    const grant = createFileGrant({
      id: grantId(version.id, 'ORGANIZATION', asset.clientOrganizationId),
      assetId: asset.id, versionId: version.id, organizationId: asset.organizationId,
      subjectType: 'ORGANIZATION', subjectId: asset.clientOrganizationId,
      permissions: ['read', 'download', 'acknowledge'],
      createdBy: actor.id, createdAt: nowIso(),
    });
    await this.repository.createGrant(grant);
    const result = await this.workflow.transition(version.id, 'publish_to_client', {
      actor,
      expectedVersion: input.expectedVersion,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
    });
    await this.repository.appendOutbox({
      id: outboxId(version.id, FILE_EVENTS.CLIENT_AVAILABLE), event: FILE_EVENTS.CLIENT_AVAILABLE,
      aggregateType: 'file-version', aggregateId: version.id, organizationId: asset.organizationId,
      payload: { assetId: asset.id, versionId: version.id, clientOrganizationId: asset.clientOrganizationId },
      status: 'PENDING', attempts: 0, fence: 0, nextAttemptAt: nowIso(), leaseExpiresAt: null,
      createdAt: nowIso(), updatedAt: nowIso(),
    });
    return Object.freeze({ result, grant });
  }

  async acknowledge(assetId, input, actor) {
    const { asset, version } = await this.show(assetId, actor, true);
    const key = String(input.idempotencyKey || stableId('ack', asset.id, actor.id, input.decision));
    const acknowledgement = createFileAcknowledgement({
      id: acknowledgementId(version.id, actor.id, key), assetId: asset.id, versionId: version.id,
      actorId: actor.id, organizationId: actor.organizationId,
      decision: input.decision, notes: input.notes, idempotencyKey: key, createdAt: nowIso(),
    });
    const stored = await this.repository.createAcknowledgement(acknowledgement);
    const transitionId = acknowledgement.decision === 'REVISION_REQUESTED' ? 'request_revision' : 'acknowledge';
    const result = await this.workflow.transition(version.id, transitionId, {
      actor,
      expectedVersion: input.expectedVersion,
      idempotencyKey: `workflow:${key}`,
      reason: acknowledgement.notes || acknowledgement.decision,
    });
    await this.repository.appendAudit({
      id: auditId(stored.id, 'acknowledgement'), assetId: asset.id, versionId: version.id,
      engagementId: asset.scopeId, action: 'file.client.acknowledged', actorId: actor.id,
      organizationId: actor.organizationId, decision: stored.decision, createdAt: nowIso(),
    });
    return Object.freeze({ acknowledgement: stored, result });
  }

  async transition(assetId, transitionId, input, actor) {
    const { version } = await this.show(assetId, actor, false);
    const result = await this.workflow.transition(version.id, transitionId, {
      actor,
      expectedVersion: input.expectedVersion,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
    });
    if (transitionId === 'delete') {
      const latest = await this.repository.getVersion(version.id);
      if (latest.storageKey) await this.downloads.store.delete(latest.storageKey);
    }
    return result;
  }
}

export default StudioArtifactService;
