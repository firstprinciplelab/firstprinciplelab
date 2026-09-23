'use strict';

import { createHash } from 'node:crypto';
import { nowIso } from '../Support/canonical.js';
import { FileIntegrityError, FileValidationError } from '../Errors/FileErrors.js';
import { auditId, outboxId } from '../Support/ids.js';
import FILE_EVENTS from '../Events/FileEvents.js';

async function readPrefix(stream, maximum = 8192) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of stream) {
    const value = Buffer.from(chunk);
    const remaining = maximum - bytes;
    if (remaining > 0) chunks.push(value.subarray(0, remaining));
    bytes += value.length;
    if (bytes >= maximum) break;
  }
  return Buffer.concat(chunks);
}

async function hashStream(stream) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of stream) { const value = Buffer.from(chunk); hash.update(value); bytes += value.length; }
  return { sha256: hash.digest('hex'), bytes };
}

export class FileLifecycleService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.store = options.store;
    this.typePolicy = options.typePolicy;
    this.previewPolicy = options.previewPolicy;
    this.classification = options.classification;
    this.scanners = options.scanners;
    this.workflow = options.workflow;
  }

  async processVersion(versionId) {
    let version = await this.repository.getVersion(versionId);
    if (!version) throw new FileValidationError('File version does not exist.');
    const asset = await this.repository.getAsset(version.assetId);
    const actor = this.workflow.systemActor(asset.organizationId);
    if (!version.quarantineKey) throw new FileValidationError('File version has no quarantined bytes.');

    try {
      if (version.state === 'CONTENT_RECEIVED') {
        const prefix = await readPrefix(await this.store.openQuarantineRead(version.quarantineKey));
        const type = this.typePolicy.inspect({
          originalName: version.originalName,
          declaredMimeType: version.declaredMimeType,
          prefix,
        });
        version = await this.repository.updateVersion(version.id, version.recordVersion, {
          extension: type.extension,
          detectedMimeType: type.detectedMimeType,
          metadata: { ...version.metadata, typeValidation: { allowed: true, ...type } },
        });
        await this.workflow.transition(version.id, 'validate_type', {
          actor, idempotencyKey: `type:${version.id}:${version.sha256}`,
          reason: 'Server-side type and signature validation passed.',
        });
      }

      version = await this.repository.getVersion(version.id);
      if (version.state === 'TYPE_VALIDATION') {
        const integrity = await hashStream(await this.store.openQuarantineRead(version.quarantineKey));
        if (integrity.sha256 !== version.sha256 || integrity.bytes !== Number(version.bytes)) {
          throw new FileIntegrityError('Independent file integrity verification did not match the upload digest.');
        }
        version = await this.repository.updateVersion(version.id, version.recordVersion, {
          verifiedAt: nowIso(),
          metadata: { ...version.metadata, integrity: { verified: true, ...integrity } },
        });
        await this.workflow.transition(version.id, 'verify_integrity', {
          actor, idempotencyKey: `integrity:${version.id}:${version.sha256}`,
          reason: 'Independent SHA-256 and byte-length verification passed.',
        });
      }

      version = await this.repository.getVersion(version.id);
      if (version.state === 'INTEGRITY_VERIFICATION') {
        const scan = await this.scanners.scan({
          asset, version,
          openStream: () => this.store.openQuarantineRead(version.quarantineKey),
        });
        version = await this.repository.updateVersion(version.id, version.recordVersion, {
          scanStatus: scan.status,
          scanResults: scan.results,
        });
        await this.workflow.transition(version.id, 'complete_security_scan', {
          actor, idempotencyKey: `scan:${version.id}:${version.sha256}`,
          reason: 'Required file security scans passed.',
        });
      }

      version = await this.repository.getVersion(version.id);
      if (version.state === 'SECURITY_SCAN') {
        const classification = this.classification.normalize(version.classification || asset.classification);
        const preview = this.previewPolicy.evaluate(version);
        const storageKey = `assets/${asset.id}/${version.id}.blob`;
        await this.store.promote(version.quarantineKey, storageKey);
        version = await this.repository.updateVersion(version.id, version.recordVersion, {
          classification,
          previewMode: preview.mode,
          storageKey,
          quarantineKey: null,
          promotedAt: nowIso(),
          metadata: { ...version.metadata, preview },
        });
        await this.workflow.transition(version.id, 'classify', {
          actor, idempotencyKey: `classify:${version.id}:${classification}`,
          reason: 'File classification and safe-preview policy were recorded.',
        });
      }

      version = await this.repository.getVersion(version.id);
      if (version.state === 'CLASSIFICATION') {
        await this.workflow.transition(version.id, 'submit_internal_review', {
          actor, idempotencyKey: `review-submit:${version.id}`,
          reason: 'Technical processing completed; internal review is required.',
        });
      }

      version = await this.repository.getVersion(version.id);
      await this.repository.appendAudit({
        id: auditId(version.id, 'processed', version.sha256), assetId: asset.id, versionId: version.id,
        engagementId: asset.scopeId, action: 'file.version.processed', actorId: actor.id,
        organizationId: asset.organizationId, state: version.state, createdAt: nowIso(),
      });
      await this.repository.appendOutbox({
        id: outboxId(version.id, FILE_EVENTS.VERSION_PROCESSED), event: FILE_EVENTS.VERSION_PROCESSED,
        aggregateType: 'file-version', aggregateId: version.id, organizationId: asset.organizationId,
        payload: { assetId: asset.id, versionId: version.id, state: version.state },
        status: 'PENDING', attempts: 0, fence: 0, nextAttemptAt: nowIso(), leaseExpiresAt: null,
        createdAt: nowIso(), updatedAt: nowIso(),
      });
      return Object.freeze({ asset, version, rejected: false });
    } catch (error) {
      if (error instanceof FileValidationError) {
        const latest = await this.repository.getVersion(version.id);
        try {
          await this.workflow.transition(latest.id, 'reject', {
            actor,
            idempotencyKey: `reject:${latest.id}:${error.code || error.name}`,
            reason: error.message,
          });
        } catch {}
        await this.repository.appendAudit({
          id: auditId(latest.id, 'rejected', error.code || error.name), assetId: asset.id,
          versionId: latest.id, engagementId: asset.scopeId, action: 'file.version.rejected',
          actorId: actor.id, organizationId: asset.organizationId,
          error: { code: error.code || null, message: error.message }, createdAt: nowIso(),
        });
        return Object.freeze({ asset, version: await this.repository.getVersion(latest.id), rejected: true, error });
      }
      throw error;
    }
  }
}

export default FileLifecycleService;
