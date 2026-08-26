'use strict';

import { deepFreeze, randomId } from '../support/index.js';
import { StorageUploadStateError } from '../errors/StorageStudioError.js';

const STATES = new Set(['created', 'uploading', 'uploaded', 'verifying', 'completed', 'aborted', 'expired', 'failed', 'quarantined']);
const TERMINAL = new Set(['completed', 'aborted', 'expired', 'failed', 'quarantined']);
const TRANSITIONS = Object.freeze({
  created: new Set(['uploading', 'uploaded', 'aborted', 'expired', 'failed']),
  uploading: new Set(['uploaded', 'aborted', 'expired', 'failed']),
  uploaded: new Set(['verifying', 'completed', 'quarantined', 'aborted', 'failed']),
  verifying: new Set(['completed', 'quarantined', 'failed']),
  completed: new Set(), aborted: new Set(), expired: new Set(), failed: new Set(), quarantined: new Set(),
});

export class UploadSession {
  constructor(input = {}) {
    const now = new Date().toISOString();
    this.schemaVersion = 1;
    this.id = String(input.id || randomId('upload'));
    this.asset = String(input.asset || input.definition || 'GenericFile');
    this.status = STATES.has(input.status) ? input.status : 'created';
    this.disk = input.disk || null;
    this.destinationUri = input.destinationUri || null;
    this.stagingUri = input.stagingUri || null;
    this.filename = input.filename || null;
    this.declaredContentType = input.declaredContentType || input.contentType || null;
    this.expectedBytes = Number.isFinite(Number(input.expectedBytes)) ? Math.max(0, Number(input.expectedBytes)) : null;
    this.expectedSha256 = input.expectedSha256 || null;
    this.multipart = input.multipart ? deepFreeze({ ...input.multipart }) : null;
    this.parts = Object.freeze([...(input.parts || [])].map((part) => Object.freeze({ ...part })));
    this.tenantId = input.tenantId || null;
    this.actorId = input.actorId || null;
    this.correlationId = input.correlationId || null;
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    this.result = input.result ? deepFreeze({ ...input.result }) : null;
    this.error = input.error ? deepFreeze({ ...input.error }) : null;
    this.createdAt = input.createdAt || now;
    this.updatedAt = input.updatedAt || now;
    this.expiresAt = input.expiresAt || null;
    Object.freeze(this);
  }

  static create(input = {}) { return input instanceof this ? input : new this(input); }
  get terminal() { return TERMINAL.has(this.status); }
  get expired() { return !!this.expiresAt && Date.parse(this.expiresAt) <= Date.now(); }

  transition(status, patch = {}) {
    if (!STATES.has(status)) throw new StorageUploadStateError(`Unknown upload state [${status}].`);
    if (!TRANSITIONS[this.status]?.has(status) && status !== this.status) throw new StorageUploadStateError(`Upload session may not transition from [${this.status}] to [${status}].`, { details: { id: this.id, from: this.status, to: status } });
    return new UploadSession({ ...this.toJSON(), ...patch, status, updatedAt: new Date().toISOString() });
  }

  withPart(part) { return new UploadSession({ ...this.toJSON(), parts: [...this.parts.filter((item) => item.partNumber !== part.partNumber), part].sort((a, b) => a.partNumber - b.partNumber), updatedAt: new Date().toISOString() }); }
  toJSON() { return { schemaVersion: this.schemaVersion, id: this.id, asset: this.asset, status: this.status, disk: this.disk, destinationUri: this.destinationUri, stagingUri: this.stagingUri, filename: this.filename, declaredContentType: this.declaredContentType, expectedBytes: this.expectedBytes, expectedSha256: this.expectedSha256, multipart: this.multipart, parts: this.parts, tenantId: this.tenantId, actorId: this.actorId, correlationId: this.correlationId, metadata: this.metadata, result: this.result, error: this.error, createdAt: this.createdAt, updatedAt: this.updatedAt, expiresAt: this.expiresAt }; }
}

export default UploadSession;
