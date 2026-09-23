'use strict';

import { createHandoffPackage } from '#app/Files/Contracts/HandoffPackage.js';
import { handoffId, outboxId, auditId } from '#app/Files/Support/ids.js';
import { nowIso, safeText } from '#app/Files/Support/canonical.js';
import FILE_EVENTS from '#app/Files/Events/FileEvents.js';
import TarGzipBuilder from '#app/Files/Handoff/TarGzipBuilder.js';
import TarGzipVerifier from '#app/Files/Handoff/TarGzipVerifier.js';
import HandoffManifestCompiler from '../Handoff/HandoffManifestCompiler.js';
import { FileValidationError } from '#app/Files/Errors/FileErrors.js';

export class HandoffPackageService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.store = options.store;
    this.uploads = options.uploads;
    this.studio = options.studio;
    this.builder = options.builder || new TarGzipBuilder();
    this.verifier = options.verifier || new TarGzipVerifier();
    this.manifests = options.manifests || new HandoffManifestCompiler();
  }

  async request(engagementId, input, actor) {
    const engagement = await this.studio.engagementService.getEngagement(engagementId);
    if (engagement.organizationId !== actor.organizationId) {
      throw new FileValidationError('Engagement is unavailable.');
    }
    const key = safeText(input.idempotencyKey, 200);
    if (!key) throw new FileValidationError('A handoff idempotency key is required.');
    const id = handoffId(engagement.id, key);
    const existing = await this.repository.getHandoff(id);
    if (existing) return existing;

    const packageRecord = createHandoffPackage({
      id,
      engagementId: engagement.id,
      organizationId: engagement.organizationId,
      clientOrganizationId: engagement.clientOrganizationId,
      sourceVersionIds: input.sourceVersionIds || [],
      idempotencyKey: key,
      createdBy: actor.id,
    });

    return this.repository.withTransaction(async (repository, session = null) => {
      let stored;
      try { stored = await repository.createHandoff(packageRecord, { session }); }
      catch (error) {
        const recovered = await repository.getHandoff(id, { session });
        if (recovered) return recovered;
        throw error;
      }
      await repository.appendOutbox({
        id: outboxId(stored.id, FILE_EVENTS.HANDOFF_REQUESTED, key),
        event: FILE_EVENTS.HANDOFF_REQUESTED,
        aggregateType: 'studio-handoff', aggregateId: stored.id,
        organizationId: actor.organizationId,
        payload: { handoffId: stored.id },
        status: 'PENDING', attempts: 0, fence: 0,
        nextAttemptAt: nowIso(), leaseExpiresAt: null,
        createdAt: nowIso(), updatedAt: nowIso(),
      }, { session });
      await repository.appendAudit({
        id: auditId(stored.id, 'handoff-requested', key),
        engagementId: engagement.id, action: 'file.handoff.requested',
        actorId: actor.id, organizationId: actor.organizationId,
        handoffId: stored.id, sourceVersionIds: stored.sourceVersionIds,
        createdAt: nowIso(),
      }, { session });
      return stored;
    });
  }

  async build(handoffRecord) {
    const engagement = await this.studio.engagementService.getEngagement(handoffRecord.engagementId);
    const all = await this.repository.listAssets({
      scopeType: 'studio-engagement', scopeId: engagement.id,
    });
    const files = [];
    for (const asset of all) {
      const version = await this.repository.getVersion(asset.currentVersionId);
      if (!version || !['CLIENT_AVAILABLE', 'CLIENT_ACKNOWLEDGED'].includes(version.state)) continue;
      if (
        handoffRecord.sourceVersionIds.length
        && !handoffRecord.sourceVersionIds.includes(version.id)
      ) continue;
      files.push({ asset, version });
    }
    if (!files.length) {
      throw new FileValidationError('No client-available files were selected for handoff.');
    }
    const manifest = this.manifests.compile({
      engagement, files, createdBy: handoffRecord.createdBy,
    });
    const actor = {
      id: 'fpl-handoff-system', name: 'First Principle Lab Handoff System',
      organizationId: engagement.organizationId,
      roles: ['workflow.administrator', 'studio.artifact-operator'],
      permissions: ['studio.**', 'studio.files.**'], authenticated: true,
    };
    const generated = await this.uploads.createGenerated({
      engagementId: engagement.id,
      kind: 'HANDOFF_PACKAGE',
      title: `${engagement.title} — Handoff Package`,
      description: 'Integrity-addressed Studio handoff package.',
      originalName: `${engagement.id}-handoff.tar.gz`,
      declaredMimeType: 'application/gzip',
      classification: 'CLIENT_CONFIDENTIAL',
    }, actor, async (destination) => {
      const entries = [
        {
          name: 'manifest.json', size: Buffer.byteLength(manifest.json),
          openStream: async () => (await import('node:stream')).Readable.from(
            Buffer.from(manifest.json),
          ),
        },
        ...files.map(({ asset, version }) => ({
          name: `files/${asset.id}/${version.safeName}`,
          size: version.bytes,
          openStream: () => this.store.openRead(version.storageKey),
        })),
      ];
      await this.builder.build(entries, destination);
    });

    const archiveStream = generated.version.storageKey
      ? await this.store.openRead(generated.version.storageKey)
      : await this.store.openQuarantineRead(generated.version.quarantineKey);
    const verified = await this.verifier.verify(archiveStream, {
      expectedManifestFingerprint: manifest.fingerprint,
    });
    const archiveInformation = generated.version.storageKey
      ? await this.store.stat(generated.version.storageKey)
      : await this.store.statQuarantine(generated.version.quarantineKey);

    const latest = await this.repository.getHandoff(handoffRecord.id);
    const updated = await this.repository.updateHandoff(latest.id, latest.version, {
      generatedAssetId: generated.asset.id,
      generatedVersionId: generated.version.id,
      manifestFingerprint: manifest.fingerprint,
      archiveSha256: generated.version.sha256,
      archiveBytes: archiveInformation.bytes,
      integrityStatus: 'VERIFIED',
      integrityVerifiedAt: nowIso(),
      integrityEntryCount: verified.entries.length,
      state: 'BUILT_PENDING_REVIEW',
      completedAt: nowIso(),
    });
    await this.repository.appendAudit({
      id: auditId(updated.id, 'handoff-built', manifest.fingerprint),
      engagementId: engagement.id, action: 'file.handoff.built', actorId: actor.id,
      organizationId: engagement.organizationId, handoffId: updated.id,
      generatedVersionId: generated.version.id,
      manifestFingerprint: manifest.fingerprint,
      archiveSha256: generated.version.sha256,
      archiveBytes: archiveInformation.bytes,
      integrityStatus: 'VERIFIED',
      createdAt: nowIso(),
    });
    return Object.freeze({ handoff: updated, generated, manifest, verified });
  }
}

export default HandoffPackageService;
