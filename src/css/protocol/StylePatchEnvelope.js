'use strict';

import { StyleRevision } from './StyleRevision.js';
import { assertBytes, deepFreeze, randomId, sha256 } from '../intelligence/support.js';

export class StylePatchEnvelope {
  constructor(input = {}, options = {}) {
    this.schemaVersion = Number(input.schemaVersion || 1);
    this.protocol = String(input.protocol || 'rawnode.css.patch.v1');
    this.id = String(input.id || randomId('css-patch'));
    this.application = input.application == null ? null : String(input.application);
    this.tenant = input.tenant == null ? null : String(input.tenant);
    this.theme = input.theme == null ? null : String(input.theme);
    this.baseRevision = input.baseRevision == null ? null : new StyleRevision(input.baseRevision).toJSON();
    this.targetRevision = input.targetRevision == null ? null : new StyleRevision(input.targetRevision).toJSON();
    this.operations = Object.freeze((input.operations || []).map((operation) => Object.freeze({ ...operation })));
    this.idempotencyKey = String(input.idempotencyKey || this.id);
    this.correlationId = input.correlationId == null ? null : String(input.correlationId);
    this.createdAt = input.createdAt || new Date().toISOString();
    this.expiresAt = input.expiresAt == null ? null : Number(input.expiresAt);
    this.metadata = Object.freeze({ ...(input.metadata || {}) });
    this.signature = input.signature == null ? null : String(input.signature);
    this.digest = String(input.digest || sha256(this.signable()));
    this.bytes = assertBytes(this.toJSON({ includeBytes: false }), Number(options.maxBytes || input.maxBytes || 4 * 1024 * 1024), 'Style patch envelope');
    deepFreeze(this);
  }

  signable() { return { schemaVersion: this.schemaVersion, protocol: this.protocol, id: this.id, application: this.application, tenant: this.tenant, theme: this.theme, baseRevision: this.baseRevision, targetRevision: this.targetRevision, operations: this.operations, idempotencyKey: this.idempotencyKey, correlationId: this.correlationId, createdAt: this.createdAt, expiresAt: this.expiresAt, metadata: this.metadata }; }
  expired(now = Date.now()) { return this.expiresAt != null && this.expiresAt <= now; }
  toJSON(options = {}) { const value = { ...this.signable(), digest: this.digest, signature: this.signature }; if (options.includeBytes !== false) value.bytes = this.bytes; return value; }
  withSignature(signature) { return new StylePatchEnvelope({ ...this.toJSON({ includeBytes: false }), signature }, { maxBytes: Math.max(this.bytes * 2, 1024) }); }
}
export default StylePatchEnvelope;
