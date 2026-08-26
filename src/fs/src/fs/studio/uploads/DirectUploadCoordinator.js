'use strict';

import { normalizeObjectPath, randomId } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class DirectUploadCoordinator {
  constructor(options = {}) {
    this.engineResolver = options.engineResolver || (() => options.engine || null);
    this.sessions = options.sessions;
    this.integrity = options.integrity || null;
    this.registry = options.registry || null;
    this.events = options.events || null;
  }
  engine() { const engine = this.engineResolver(); if (!engine) throw new StorageStudioConfigurationError('RNFS engine is required for direct uploads.'); return engine; }

  async create(input = {}, options = {}) {
    if (typeof input === 'string') input = { ...options, definition: input };
    const engine = this.engine();
    let descriptor = null;
    if (input.definition && this.registry) {
      const instance = this.registry.instantiate(input.definition, input.data || {}, input.context || {});
      descriptor = instance.describe?.() || instance;
    }
    const disk = input.disk || descriptor?.disk || 'local';
    const filename = input.filename || descriptor?.path?.split('/').pop() || 'upload.bin';
    const objectPath = normalizeObjectPath(input.path || descriptor?.path || `${descriptor?.id || 'uploads'}/${randomId('direct')}/${filename}`);
    const uri = input.uri || `${disk}://${disk}/${objectPath}`;
    const session = await this.sessions.create({ asset: input.definition || input.asset || descriptor?.name || 'GenericFile', disk, destinationUri: uri, filename, declaredContentType: input.contentType, expectedBytes: input.contentLength ?? input.expectedBytes, expectedSha256: input.expectedSha256, tenantId: input.tenantId, metadata: input.metadata });
    const presigned = await engine.presign(uri, { method: input.method || 'PUT', expiresIn: input.expiresIn || 900_000, contentType: input.contentType, contentLength: input.contentLength ?? input.expectedBytes, checksum: input.expectedSha256, signal: input.signal }, input.context || {});
    const active = await this.sessions.transition(session.id, 'uploading', { result: { presigned: true, expiresAt: presigned?.expiresAt || null } });
    await this.events?.dispatch?.('storage:upload:created', { sessionId: session.id, definition: session.asset, uri, mode: 'direct' }).catch?.(() => {});
    return { ok: true, session: active.toJSON?.() || active, upload: presigned, uri };
  }

  async finalize(sessionId, options = {}) {
    const engine = this.engine();
    const session = await this.sessions.get(sessionId);
    const stat = await engine.stat(session.destinationUri, { signal: options.signal }, options.context || {});
    const bytes = Number(stat.size ?? stat.bytes ?? stat.contentLength ?? 0);
    if (session.expectedBytes != null && Number(session.expectedBytes) > 0 && bytes !== Number(session.expectedBytes)) throw new StorageStudioConfigurationError(`Direct upload size mismatch: expected ${session.expectedBytes}, got ${bytes}.`, { code: 'STORAGE_DIRECT_UPLOAD_SIZE_MISMATCH' });
    let integrity = null;
    if (session.expectedSha256) {
      if (typeof engine.verify === 'function') integrity = await engine.verify(session.destinationUri, { expectedSha256: session.expectedSha256, sha256: session.expectedSha256, signal: options.signal }, options.context || {});
      else if (this.integrity) integrity = this.integrity.verify(await this.integrity.hashUri(engine, session.destinationUri, { signal: options.signal }), session.expectedSha256);
    }
    const result = { uri: session.destinationUri, stat, integrity, finalizedAt: new Date().toISOString() };
    await this.sessions.complete(sessionId, result);
    await this.events?.dispatch?.('storage:upload:completed', { sessionId, uri: session.destinationUri, bytes }).catch?.(() => {});
    return { ok: true, session: (await this.sessions.get(sessionId)).toJSON?.() || await this.sessions.get(sessionId), result };
  }
  complete(sessionId, options = {}) { return this.finalize(sessionId, options); }
}
export default DirectUploadCoordinator;
