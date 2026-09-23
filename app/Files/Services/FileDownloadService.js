'use strict';

import { Readable } from 'node:stream';
import { createDownloadIntent } from '../Contracts/DownloadIntent.js';
import { downloadIntentId, auditId, outboxId } from '../Support/ids.js';
import { nowIso } from '../Support/canonical.js';
import FILE_EVENTS from '../Events/FileEvents.js';
import { FileNotFoundError, FileValidationError } from '../Errors/FileErrors.js';

export function createRevocationAwareStream(source, options = {}) {
  const recheckBytes = Math.max(1, Number(options.recheckBytes || 4 * 1024 * 1024));
  const recheckMs = Math.max(100, Number(options.recheckMs || 5_000));
  const assertAccess = options.assertAccess;
  if (typeof assertAccess !== 'function') throw new TypeError('assertAccess() is required.');

  return Readable.from((async function* guarded() {
    let bytesSinceCheck = 0;
    let lastCheck = Date.now();
    await assertAccess();
    for await (const chunk of source) {
      const value = Buffer.from(chunk);
      bytesSinceCheck += value.length;
      const due = bytesSinceCheck >= recheckBytes || Date.now() - lastCheck >= recheckMs;
      if (due) {
        await assertAccess();
        bytesSinceCheck = 0;
        lastCheck = Date.now();
      }
      yield value;
    }
    await assertAccess();
  })());
}

export class FileDownloadService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.store = options.store;
    this.tokens = options.tokens;
    this.access = options.access;
    this.preview = options.preview;
    this.config = options.config;
  }

  async resolveAccess(asset, version, actor) {
    const internal = String(actor.organizationId) === String(asset.organizationId);
    if (internal) this.access.assertInternal(actor, asset, 'studio.artifacts.download');
    else await this.access.assertClient(actor, asset, version, this.repository, 'client.artifacts.download');
    return internal;
  }

  async createIntent(assetId, actor, options = {}) {
    const asset = await this.repository.getAsset(assetId);
    if (!asset) throw new FileValidationError('File asset was not found.');
    const version = await this.repository.getVersion(options.versionId || asset.currentVersionId);
    if (!version) throw new FileValidationError('File version was not found.');
    await this.resolveAccess(asset, version, actor);

    const disposition = options.disposition === 'inline' ? 'inline' : 'attachment';
    if (disposition === 'inline' && !this.preview.evaluate(version).allowed) {
      throw new FileValidationError('This file type is download-only.');
    }
    const id = downloadIntentId();
    const proof = this.tokens.issue({
      intentId: id,
      assetId: asset.id,
      versionId: version.id,
      actorId: actor.id,
      organizationId: actor.organizationId,
      sessionId: actor.sessionId,
    });
    const intent = createDownloadIntent({
      id,
      assetId: asset.id,
      versionId: version.id,
      actorId: actor.id,
      organizationId: actor.organizationId,
      sessionId: actor.sessionId,
      tokenDigest: proof.digest,
      disposition,
      maxUses: this.config.download.maxUses,
      expiresAt: proof.expiresAt,
    });
    await this.repository.createDownloadIntent(intent);
    await this.repository.appendAudit({
      id: auditId(intent.id, 'download-intent'),
      assetId: asset.id,
      versionId: version.id,
      engagementId: asset.scopeId,
      action: 'file.download-intent.created',
      actorId: actor.id,
      organizationId: actor.organizationId,
      disposition,
      createdAt: nowIso(),
    });
    return Object.freeze({ intent, token: proof.token, asset, version });
  }

  async consume(intentId, token, actor) {
    const proof = this.tokens.verify(token, {
      intentId,
      actorId: actor.id,
      organizationId: actor.organizationId,
      sessionId: actor.sessionId,
    });
    const consumed = await this.repository.consumeDownloadIntent(intentId, {
      tokenDigest: proof.digest,
      actorId: actor.id,
      organizationId: actor.organizationId,
      sessionId: actor.sessionId,
      versionId: proof.versionId,
    });
    const asset = await this.repository.getAsset(consumed.assetId);
    const version = await this.repository.getVersion(consumed.versionId);
    if (!asset || !version) throw new FileNotFoundError();
    const internal = await this.resolveAccess(asset, version, actor);
    if (!version.storageKey) throw new FileValidationError('File bytes are not available.');

    const assertCurrent = async () => {
      const [latestAsset, latestVersion] = await Promise.all([
        this.repository.getAsset(asset.id),
        this.repository.getVersion(version.id),
      ]);
      if (!latestAsset || !latestVersion || latestVersion.storageKey !== version.storageKey) {
        throw new FileNotFoundError();
      }
      if (internal) this.access.assertInternal(actor, latestAsset, 'studio.artifacts.download');
      else await this.access.assertClient(actor, latestAsset, latestVersion, this.repository, 'client.artifacts.download');
      return true;
    };

    const raw = await this.store.openRead(version.storageKey);
    const stream = createRevocationAwareStream(raw, {
      recheckBytes: this.config.download.recheckBytes,
      recheckMs: this.config.download.recheckMs,
      assertAccess: assertCurrent,
    });
    const preview = this.preview.evaluate(version);
    await this.repository.appendAudit({
      id: auditId(consumed.id, 'download', String(consumed.uses)),
      assetId: asset.id,
      versionId: version.id,
      engagementId: asset.scopeId,
      action: 'file.downloaded',
      actorId: actor.id,
      organizationId: actor.organizationId,
      disposition: consumed.disposition,
      createdAt: nowIso(),
    });
    await this.repository.appendOutbox({
      id: outboxId(consumed.id, FILE_EVENTS.DOWNLOADED, String(consumed.uses)),
      event: FILE_EVENTS.DOWNLOADED,
      aggregateType: 'file-version',
      aggregateId: version.id,
      organizationId: asset.organizationId,
      payload: {
        assetId: asset.id,
        versionId: version.id,
        clientOrganizationId: asset.clientOrganizationId,
      },
      status: 'PENDING',
      attempts: 0,
      fence: 0,
      nextAttemptAt: nowIso(),
      leaseExpiresAt: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
    return Object.freeze({ asset, version, intent: consumed, stream, preview });
  }
}

export default FileDownloadService;
