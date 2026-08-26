'use strict';

import { Readable } from 'node:stream';
import { createCountingHashTransform, normalizeObjectPath, randomId, safeError, safeFilename } from '../support/index.js';
import { StorageContentRejectedError, StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class UploadAdmissionService {
  constructor(options = {}) {
    this.registry = options.registry;
    this.engineResolver = options.engineResolver || (() => options.engine || null);
    this.uriResolver = options.uriResolver || ((disk, objectPath) => `${disk}://${disk}/${normalizeObjectPath(objectPath)}`);
    this.contentValidator = options.contentValidator;
    this.mediaInspector = options.mediaInspector;
    this.sessions = options.sessions;
    this.events = options.events || null;
    this.quarantine = options.quarantine || null;
    this.stagingPrefix = options.stagingPrefix || '.staging';
  }

  async admit(definitionName, input, options = {}) {
    const engine = this.engineResolver();
    if (!engine) throw new StorageStudioConfigurationError('RNFS engine is required for upload admission.');
    const definition = this.registry.instantiate(definitionName, options.data || {}, options.context || {});
    const descriptor = definition.describe ? definition.describe() : definition;
    const filename = safeFilename(options.filename || descriptor.path || 'upload.bin');
    const disk = options.disk || descriptor.disk;
    const finalPath = normalizeObjectPath(options.path || descriptor.path || `${descriptor.id}/${randomId('asset')}/${filename}`);
    const destinationUri = options.destinationUri || this.uriResolver(disk, finalPath);
    const stagingPath = normalizeObjectPath(`${this.stagingPrefix}/${randomId('stage')}/${filename}`);
    const stagingUri = options.stagingUri || this.uriResolver(disk, stagingPath);
    const session = options.session || await this.sessions?.create?.({ asset: descriptor.name, disk, destinationUri, stagingUri, filename, declaredContentType: options.contentType, expectedBytes: options.contentLength, expectedSha256: options.expectedSha256, tenantId: options.tenantId, actorId: options.actorId, correlationId: options.correlationId, metadata: options.metadata });
    const source = toReadable(input);
    const transform = createCountingHashTransform({ algorithm: descriptor.integrity?.algorithm || 'sha256', maxBytes: descriptor.policy?.maxBytes || options.maxBytes, sampleBytes: options.sampleBytes || 256 * 1024 });
    source.on?.('error', (error) => transform.destroy(error));
    source.pipe(transform);
    try {
      await this.sessions?.transition?.(session?.id, 'uploading');
      const writeResult = await engine.write(stagingUri, transform, { contentLength: options.contentLength, contentType: options.contentType, overwrite: false, signal: options.signal, metadata: { admissionState: 'staging', definition: descriptor.name } }, options.context || {});
      const summary = transform.finalSummary();
      await this.sessions?.transition?.(session?.id, 'uploaded', { result: { write: writeResult, bytes: summary.bytes, sha256: summary.digest } });
      const detected = this.mediaInspector.inspectBuffer(summary.sample, { filename, declaredContentType: options.contentType });
      const report = this.contentValidator.validate({ filename, bytes: summary.bytes, declaredContentType: options.contentType, detectedContentType: detected.contentType, detected }, descriptor.policy || {});
      if (options.expectedSha256 && options.expectedSha256.toLowerCase() !== summary.digest.toLowerCase()) throw new StorageContentRejectedError('Uploaded checksum does not match the expected SHA-256.', { details: { expected: options.expectedSha256, actual: summary.digest } });
      await this.sessions?.transition?.(session?.id, 'verifying');
      const moveResult = await engine.move(stagingUri, destinationUri, { signal: options.signal, overwrite: options.overwrite === true }, options.context || {});
      const metadata = {
        ...(descriptor.metadata || {}),
        ...(options.metadata || {}),
        assetDefinition: descriptor.name,
        assetVersion: descriptor.version,
        assetType: descriptor.type,
        visibility: descriptor.visibility,
        filename,
        contentType: detected.contentType,
        declaredContentType: options.contentType || null,
        bytes: summary.bytes,
        sha256: summary.digest,
        integrity: { algorithm: summary.algorithm, digest: summary.digest },
        media: detected,
        tags: descriptor.tags || [],
        tenantId: options.tenantId || descriptor.tenant || null,
        admittedAt: new Date().toISOString(),
      };
      await engine.setMetadata?.(destinationUri, metadata, { merge: true, signal: options.signal }, options.context || {});
      const result = { ok: true, sessionId: session?.id || null, definition: descriptor.name, uri: destinationUri, stagingUri, bytes: summary.bytes, sha256: summary.digest, contentType: detected.contentType, media: detected, metadata, write: writeResult, move: moveResult, report: report.toJSON() };
      await this.sessions?.complete?.(session?.id, result);
      await this.events?.dispatch?.('storage:asset:admitted', result);
      return result;
    } catch (error) {
      try {
        if (descriptor.policy?.quarantineOnFailure !== false && this.quarantine?.quarantine) {
          const quarantined = await this.quarantine.quarantine(stagingUri, { reason: error?.code || 'admission-failed', definition: descriptor.name, context: options.context });
          await this.sessions?.transition?.(session?.id, 'quarantined', { error: safeError(error), result: quarantined });
        } else {
          await engine.remove?.(stagingUri, { signal: options.signal }, options.context || {});
          await this.sessions?.fail?.(session?.id, error);
        }
      } catch {
        try { if (session?.id) await this.sessions?.fail?.(session.id, error); } catch {}
      }
      await this.events?.dispatch?.('storage:upload:failed', { sessionId: session?.id || null, definition: descriptor.name, error: safeError(error) }).catch?.(() => {});
      throw error;
    }
  }
}

function toReadable(input) {
  if (input && typeof input.pipe === 'function') return input;
  if (Buffer.isBuffer(input) || input instanceof Uint8Array || typeof input === 'string') return Readable.from([input]);
  throw new TypeError('Upload input must be a Readable stream, Buffer, Uint8Array, or string.');
}

export default UploadAdmissionService;
