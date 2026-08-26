'use strict';

import { deepFreeze, stableStringify } from '../support/index.js';
import { EditorPublicationError } from '../errors/EditorStudioError.js';

export class PublishedDocumentSnapshot {
  constructor(input = {}) {
    if (!input.id || !input.documentId || !input.definitionId) throw new EditorPublicationError('Published document snapshots require id, documentId, and definitionId.');
    this.schemaVersion = Number(input.schemaVersion || 1);
    this.id = String(input.id);
    this.documentId = String(input.documentId);
    this.documentVersion = Number(input.documentVersion || 0);
    this.definitionId = String(input.definitionId);
    this.definitionVersion = Number(input.definitionVersion || 1);
    this.definitionFingerprint = String(input.definitionFingerprint || '');
    this.rendererVersion = String(input.rendererVersion || '1');
    this.status = String(input.status || 'published');
    this.formats = deepFreeze({ ...(input.formats || {}) });
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    this.tenantId = input.tenantId == null ? null : String(input.tenantId);
    this.workspaceId = input.workspaceId == null ? null : String(input.workspaceId);
    this.actorId = input.actorId == null ? null : String(input.actorId);
    this.publishedAt = String(input.publishedAt || new Date().toISOString());
    this.integrity = deepFreeze({ ...(input.integrity || {}) });
    Object.freeze(this);
  }
  static create(input) { return input instanceof PublishedDocumentSnapshot ? input : new PublishedDocumentSnapshot(input); }
  canonical() { const { integrity, ...value } = this.toJSON(); return stableStringify(value); }
  toJSON() { return { schemaVersion: this.schemaVersion, id: this.id, documentId: this.documentId, documentVersion: this.documentVersion, definitionId: this.definitionId, definitionVersion: this.definitionVersion, definitionFingerprint: this.definitionFingerprint, rendererVersion: this.rendererVersion, status: this.status, formats: this.formats, metadata: this.metadata, tenantId: this.tenantId, workspaceId: this.workspaceId, actorId: this.actorId, publishedAt: this.publishedAt, integrity: this.integrity }; }
}
export default PublishedDocumentSnapshot;
