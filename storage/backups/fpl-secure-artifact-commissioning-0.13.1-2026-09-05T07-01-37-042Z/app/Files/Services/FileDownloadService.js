'use strict';

import { createDownloadIntent } from '../Contracts/DownloadIntent.js';
import { downloadIntentId, auditId, outboxId } from '../Support/ids.js';
import { nowIso } from '../Support/canonical.js';
import FILE_EVENTS from '../Events/FileEvents.js';
import { FileValidationError } from '../Errors/FileErrors.js';

export class FileDownloadService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.store = options.store;
    this.tokens = options.tokens;
    this.access = options.access;
    this.preview = options.preview;
    this.config = options.config;
  }

  async createIntent(assetId, actor, options = {}) {
    const asset = await this.repository.getAsset(assetId);
    if (!asset) throw new FileValidationError('File asset was not found.');
    const version = await this.repository.getVersion(options.versionId || asset.currentVersionId);
    if (!version) throw new FileValidationError('File version was not found.');

    const internal = String(actor.organizationId) === String(asset.organizationId);
    if (internal) this.access.assertInternal(actor, asset, 'studio.artifacts.download');
    else await this.access.assertClient(actor, asset, version, this.repository, 'client.artifacts.download');

    const disposition = options.disposition === 'inline' ? 'inline' : 'attachment';
    if (disposition === 'inline' && !this.preview.evaluate(version).allowed) {
      throw new FileValidationError('This file type is download-only.');
    }
    const id = downloadIntentId();
    const proof = this.tokens.issue({
      intentId: id, assetId: asset.id, versionId: version.id,
      actorId: actor.id, organizationId: actor.organizationId, sessionId: actor.sessionId,
    });
    const intent = createDownloadIntent({
      id, assetId: asset.id, versionId: version.id, actorId: actor.id,
      organizationId: actor.organizationId, sessionId: actor.sessionId,
      tokenDigest: proof.digest, disposition,
      maxUses: this.config.download.maxUses,
      expiresAt: proof.expiresAt,
    });
    await this.repository.createDownloadIntent(intent);
    await this.repository.appendAudit({
      id: auditId(intent.id, 'download-intent'), assetId: asset.id, versionId: version.id,
      engagementId: asset.scopeId, action: 'file.download-intent.created', actorId: actor.id,
      organizationId: actor.organizationId, disposition, createdAt: nowIso(),
    });
    return Object.freeze({ intent, token: proof.token, asset, version });
  }

  async consume(intentId, token, actor) {
    const proof = this.tokens.verify(token, {
      intentId, actorId: actor.id, organizationId: actor.organizationId, sessionId: actor.sessionId,
    });
    const consumed = await this.repository.consumeDownloadIntent(intentId, {
      tokenDigest: proof.digest, actorId: actor.id, organizationId: actor.organizationId,
      sessionId: actor.sessionId, versionId: proof.versionId,
    });
    const asset = await this.repository.getAsset(consumed.assetId);
    const version = await this.repository.getVersion(consumed.versionId);
    const internal = String(actor.organizationId) === String(asset.organizationId);
    if (internal) this.access.assertInternal(actor, asset, 'studio.artifacts.download');
    else await this.access.assertClient(actor, asset, version, this.repository, 'client.artifacts.download');
    if (!version.storageKey) throw new FileValidationError('File bytes are not available.');
    const stream = await this.store.openRead(version.storageKey);
    const preview = this.preview.evaluate(version);
    await this.repository.appendAudit({
      id: auditId(consumed.id, 'download', String(consumed.uses)), assetId: asset.id,
      versionId: version.id, engagementId: asset.scopeId, action: 'file.downloaded',
      actorId: actor.id, organizationId: actor.organizationId, disposition: consumed.disposition,
      createdAt: nowIso(),
    });
    await this.repository.appendOutbox({
      id: outboxId(consumed.id, FILE_EVENTS.DOWNLOADED, String(consumed.uses)),
      event: FILE_EVENTS.DOWNLOADED, aggregateType: 'file-version', aggregateId: version.id,
      organizationId: asset.organizationId,
      payload: { assetId: asset.id, versionId: version.id, clientOrganizationId: asset.clientOrganizationId },
      status: 'PENDING', attempts: 0, fence: 0, nextAttemptAt: nowIso(), leaseExpiresAt: null,
      createdAt: nowIso(), updatedAt: nowIso(),
    });
    return Object.freeze({ asset, version, intent: consumed, stream, preview });
  }
}

export default FileDownloadService;
