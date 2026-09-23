'use strict';

import { finished } from 'node:stream/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createFileAsset } from '../Contracts/FileAsset.js';
import { createFileVersion } from '../Contracts/FileVersion.js';
import { assetId, versionId, auditId, outboxId, workflowInstanceId } from '../Support/ids.js';
import { nowIso, safeText } from '../Support/canonical.js';
import { FileConflictError, FileValidationError } from '../Errors/FileErrors.js';
import FILE_EVENTS from '../Events/FileEvents.js';

function safeFilename(value) {
  const base = path.basename(String(value || 'upload'))
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return (base || 'upload').slice(0, 255);
}

export class FileUploadService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.store = options.store;
    this.tokens = options.tokens;
    this.workflow = options.workflow;
    this.config = options.config;
    this.studio = options.studio;
  }

  async createIntent(input = {}, actor) {
    const engagement = await this.studio.engagementService.getEngagement(input.engagementId);
    if (String(engagement.organizationId) !== String(actor.organizationId)) {
      throw new FileValidationError('The engagement is not owned by the current Studio organization.');
    }
    const now = nowIso();
    let asset = input.assetId ? await this.repository.getAsset(input.assetId) : null;
    let sequence = 1;
    let supersedesVersionId = input.supersedesVersionId || null;

    if (asset) {
      if (asset.scopeId !== engagement.id || asset.organizationId !== actor.organizationId) {
        throw new FileValidationError('The existing file asset does not belong to this engagement.');
      }
      const versions = await this.repository.listVersions(asset.id);
      sequence = versions.length ? Math.max(...versions.map((item) => Number(item.sequence))) + 1 : 1;
      supersedesVersionId ||= asset.currentVersionId;
    } else {
      asset = createFileAsset({
        id: assetId(),
        scopeType: 'studio-engagement',
        scopeId: engagement.id,
        organizationId: engagement.organizationId,
        clientOrganizationId: engagement.clientOrganizationId,
        kind: input.kind || 'FILE',
        title: input.title || input.originalName,
        description: input.description || '',
        classification: input.classification || this.config.classification.default,
        retentionUntil: input.retentionUntil || new Date(Date.now() + this.config.retention.defaultDays * 86400000).toISOString(),
        createdBy: actor.id,
        createdAt: now,
      });
    }

    const id = versionId(asset.id, sequence);
    const token = input.generated === true
      ? null
      : this.tokens.issue({
        assetId: asset.id, versionId: id, actorId: actor.id,
        organizationId: actor.organizationId,
      });
    const version = createFileVersion({
      id,
      assetId: asset.id,
      sequence,
      workflowInstanceId: workflowInstanceId(id),
      originalName: safeFilename(input.originalName || `${asset.title}.bin`),
      safeName: safeFilename(input.originalName || `${asset.title}.bin`),
      extension: path.extname(String(input.originalName || '')).slice(1).toLowerCase(),
      declaredMimeType: input.declaredMimeType || 'application/octet-stream',
      expectedBytes: input.expectedBytes,
      classification: input.classification || asset.classification,
      supersedesVersionId,
      uploadTokenDigest: token?.digest || null,
      uploadTokenExpiresAt: token?.expiresAt || null,
      createdBy: actor.id,
      createdAt: now,
      metadata: { generated: input.generated === true },
    });

    await this.repository.withTransaction(async (repository, session = null) => {
      if (!input.assetId) await repository.createAsset(asset, { session });
      await repository.createVersion(version, { session });
      if (input.assetId) {
        asset = await repository.updateAsset(asset.id, asset.version, { currentVersionId: version.id }, { session });
      } else {
        asset = await repository.updateAsset(asset.id, asset.version, { currentVersionId: version.id }, { session });
      }
      await repository.appendAudit({
        id: auditId(version.id, 'intent-created'), assetId: asset.id, versionId: version.id,
        engagementId: engagement.id, action: 'file.intent.created', actorId: actor.id,
        organizationId: actor.organizationId, createdAt: now,
      }, { session });
      await repository.appendOutbox({
        id: outboxId(version.id, FILE_EVENTS.INTENT_CREATED), event: FILE_EVENTS.INTENT_CREATED,
        aggregateType: 'file-version', aggregateId: version.id,
        organizationId: actor.organizationId,
        payload: { assetId: asset.id, versionId: version.id, engagementId: engagement.id },
        status: 'PENDING', attempts: 0, fence: 0,
        nextAttemptAt: now, leaseExpiresAt: null, createdAt: now, updatedAt: now,
      }, { session });
    });

    await this.workflow.ensureInstance(asset, version, actor);
    if (supersedesVersionId) {
      const prior = await this.repository.getVersion(supersedesVersionId);
      if (prior && !prior.successorVersionId) {
        await this.repository.updateVersion(prior.id, prior.recordVersion, { successorVersionId: version.id });
      }
    }
    return Object.freeze({ asset, version, uploadToken: token?.token || null });
  }

  async beginUpload({ assetId: suppliedAssetId, token, fileInfo, actor }) {
    const asset = await this.repository.getAsset(suppliedAssetId);
    if (!asset) throw new FileValidationError('File upload intent does not exist.');
    if (asset.organizationId !== actor.organizationId) throw new FileValidationError('File upload intent is not available.');
    const version = await this.repository.getVersion(asset.currentVersionId);
    if (!version || version.state !== 'UPLOAD_INTENT') throw new FileConflictError('File upload intent is not open.');
    const proof = this.tokens.verify(token, {
      assetId: asset.id, versionId: version.id, actorId: actor.id, organizationId: actor.organizationId,
    });
    if (proof.digest !== version.uploadTokenDigest) throw new FileValidationError('Upload token proof does not match the stored intent.');
    const claimId = `file-upload-${randomUUID()}`;
    const claimed = await this.repository.claimUploadIntent(version.id, proof.digest, { id: claimId }, {
      claimTtlMs: this.config.upload.claimTtlMs,
    });
    const handle = await this.store.beginQuarantineWrite(version.id);
    return Object.freeze({ asset, version: claimed, claimId, handle, fileInfo });
  }

  async completeUpload(context, file, actor) {
    if (!context?.handle) throw new FileValidationError('File upload context is missing.');
    await finished(context.handle.stream);
    const stored = await this.store.commitQuarantine(context.handle);
    if (stored.bytes > this.config.upload.maxFileBytes) throw new FileValidationError('Uploaded file exceeds the configured limit.');
    if (context.version.expectedBytes != null && Number(context.version.expectedBytes) !== Number(stored.bytes)) {
      throw new FileValidationError('Uploaded file size does not match the declared size.');
    }
    const now = nowIso();
    let version = await this.repository.getVersion(context.version.id);
    version = await this.repository.updateVersion(version.id, version.recordVersion, {
      originalName: safeFilename(file?.originalName || version.originalName),
      safeName: safeFilename(file?.filename || version.safeName),
      declaredMimeType: file?.mimeType || version.declaredMimeType,
      bytes: stored.bytes,
      sha256: stored.sha256,
      quarantineKey: stored.quarantineKey,
      receivedAt: now,
      uploadTokenUsedAt: now,
      uploadClaimId: null,
      uploadClaimedAt: null,
    });
    const workflowResult = await this.workflow.transition(version.id, 'receive_content', {
      actor: this.workflow.systemActor(context.asset.organizationId),
      idempotencyKey: `receive:${version.id}:${version.sha256}`,
      reason: 'File content received through the governed upload intent.',
    });
    const outbox = {
      id: outboxId(version.id, FILE_EVENTS.PROCESS_VERSION),
      event: FILE_EVENTS.PROCESS_VERSION,
      aggregateType: 'file-version', aggregateId: version.id,
      organizationId: context.asset.organizationId,
      payload: { assetId: context.asset.id, versionId: version.id },
      status: 'PENDING', attempts: 0, fence: 0,
      nextAttemptAt: now, leaseExpiresAt: null, createdAt: now, updatedAt: now,
    };
    await this.repository.appendOutbox(outbox);
    await this.repository.appendAudit({
      id: auditId(version.id, 'content-received', version.sha256),
      assetId: context.asset.id, versionId: version.id, engagementId: context.asset.scopeId,
      action: 'file.content.received', actorId: actor.id, organizationId: actor.organizationId,
      bytes: version.bytes, sha256: version.sha256, createdAt: now,
    });
    return Object.freeze({ asset: context.asset, version, workflow: workflowResult, queued: true });
  }

  async createGenerated(input, actor, writer) {
    const intent = await this.createIntent({ ...input, generated: true }, actor);
    const handle = await this.store.beginQuarantineWrite(intent.version.id);
    try {
      await writer(handle.stream, intent);
      if (!handle.stream.writableEnded) handle.stream.end();
      await finished(handle.stream);
      const stored = await this.store.commitQuarantine(handle);
      const now = nowIso();
      let version = await this.repository.getVersion(intent.version.id);
      version = await this.repository.updateVersion(version.id, version.recordVersion, {
        bytes: stored.bytes, sha256: stored.sha256, quarantineKey: stored.quarantineKey,
        receivedAt: now, uploadTokenUsedAt: now,
      });
      await this.workflow.transition(version.id, 'receive_content', {
        actor: this.workflow.systemActor(intent.asset.organizationId),
        idempotencyKey: `receive-generated:${version.id}:${version.sha256}`,
        reason: 'Generated file content was received.',
      });
      await this.repository.appendOutbox({
        id: outboxId(version.id, FILE_EVENTS.PROCESS_VERSION), event: FILE_EVENTS.PROCESS_VERSION,
        aggregateType: 'file-version', aggregateId: version.id,
        organizationId: intent.asset.organizationId,
        payload: { assetId: intent.asset.id, versionId: version.id },
        status: 'PENDING', attempts: 0, fence: 0,
        nextAttemptAt: now, leaseExpiresAt: null, createdAt: now, updatedAt: now,
      });
      return Object.freeze({ ...intent, version });
    } catch (error) {
      await this.store.deleteQuarantine(handle.key).catch(() => {});
      throw error;
    }
  }

  async releaseUpload(context) {
    if (!context?.version?.id || !context?.claimId) return false;
    await this.store.deleteQuarantine(context.handle?.key).catch(() => {});
    return this.repository.releaseUploadClaim(context.version.id, context.claimId);
  }
}

export default FileUploadService;
