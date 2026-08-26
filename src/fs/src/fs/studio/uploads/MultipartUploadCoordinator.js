'use strict';

import { normalizeObjectPath, randomId } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class MultipartUploadCoordinator {
  constructor(options = {}) { this.engineResolver = options.engineResolver || (() => options.engine || null); this.sessions = options.sessions; this.registry = options.registry || null; this.events = options.events || null; }
  engine() { const engine = this.engineResolver(); if (!engine) throw new StorageStudioConfigurationError('RNFS engine is required for multipart uploads.'); return engine; }

  async create(input = {}, options = {}) {
    if (typeof input === 'string') input = { ...options, definition: input };
    const engine = this.engine();
    let descriptor = null;
    if (input.definition && this.registry) { const instance = this.registry.instantiate(input.definition, input.data || {}, input.context || {}); descriptor = instance.describe?.() || instance; }
    const disk = input.disk || descriptor?.disk || 'local';
    const filename = input.filename || descriptor?.path?.split('/').pop() || 'upload.bin';
    const objectPath = normalizeObjectPath(input.path || descriptor?.path || `${descriptor?.id || 'uploads'}/${randomId('multipart')}/${filename}`);
    const uri = input.uri || `${disk}://${disk}/${objectPath}`;
    const result = await engine.createMultipart(uri, { contentType: input.contentType, contentLength: input.contentLength, metadata: input.metadata, signal: input.signal }, input.context || {});
    const session = await this.sessions.create({ asset: input.definition || input.asset || descriptor?.name || 'GenericFile', disk, destinationUri: uri, filename, declaredContentType: input.contentType || null, expectedBytes: input.contentLength ?? input.expectedBytes, expectedSha256: input.expectedSha256, multipart: { uploadId: result.uploadId || result.id, provider: result.provider || null }, tenantId: input.tenantId, metadata: input.metadata });
    const active = await this.sessions.transition(session.id, 'uploading', { result: { multipartCreated: true, uploadId: result.uploadId || result.id || null } });
    await this.events?.dispatch?.('storage:upload:created', { sessionId: session.id, definition: session.asset, uri, mode: 'multipart' }).catch?.(() => {});
    return { ok: true, session: active.toJSON?.() || active, multipart: result, uri };
  }

  async uploadPart(sessionId, partNumber, input, options = {}) {
    const session = await this.sessions.get(sessionId);
    const result = await this.engine().uploadPart(session.destinationUri, { uploadId: session.multipart?.uploadId, partNumber: Number(partNumber), input, contentLength: options.contentLength }, { signal: options.signal }, options.context || {});
    const updated = await this.sessions.addPart(sessionId, { partNumber: Number(partNumber), etag: result.etag || result.ETag || null, bytes: options.contentLength || result.bytes || null, checksum: result.checksum || null });
    return { ok: true, session: updated.toJSON?.() || updated, result };
  }

  async complete(sessionId, options = {}) {
    const session = await this.sessions.get(sessionId);
    const parts = Array.isArray(options.parts) ? options.parts : session.parts;
    const result = await this.engine().completeMultipart(session.destinationUri, { uploadId: session.multipart?.uploadId, parts }, { signal: options.signal }, options.context || {});
    await this.sessions.complete(sessionId, result);
    await this.events?.dispatch?.('storage:upload:completed', { sessionId, uri: session.destinationUri, mode: 'multipart' }).catch?.(() => {});
    return { ok: true, session: (await this.sessions.get(sessionId)).toJSON?.() || await this.sessions.get(sessionId), result };
  }

  async abort(sessionId, options = {}) {
    const session = await this.sessions.get(sessionId);
    const result = await this.engine().abortMultipart(session.destinationUri, { uploadId: session.multipart?.uploadId }, { signal: options.signal }, options.context || {});
    await this.sessions.abort(sessionId, result);
    return { ok: true, session: (await this.sessions.get(sessionId)).toJSON?.() || await this.sessions.get(sessionId), result };
  }
}
export default MultipartUploadCoordinator;
