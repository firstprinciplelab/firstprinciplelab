'use strict';

import { randomUUID } from 'node:crypto';
import PublishedDocumentSnapshot from '../contracts/PublishedDocumentSnapshot.js';

export class EditorPublicationProjector {
  constructor(options = {}) { this.integrity = options.integrity; this.clock = options.clock || (() => new Date()); this.idFactory = options.idFactory || (() => `pub_${randomUUID()}`); }
  project(input = {}) {
    const document = input.document || {};
    const manifest = input.manifest || {};
    const rendered = input.rendered?.formats || input.formats || {};
    const preliminary = new PublishedDocumentSnapshot({
      schemaVersion: 1,
      id: input.id || this.idFactory(),
      documentId: document.id,
      documentVersion: document.version || 0,
      definitionId: manifest.id || document.meta?.definition || input.definitionId,
      definitionVersion: manifest.version || document.meta?.definitionVersion || 1,
      definitionFingerprint: manifest.fingerprint || input.definitionFingerprint || '',
      rendererVersion: input.rendererVersion || '1',
      status: input.status || 'published',
      formats: rendered,
      metadata: { ...(document.meta || {}), ...(input.metadata || {}), title: document.title || input.metadata?.title || null },
      tenantId: input.context?.tenantId || document.tenantId || null,
      workspaceId: input.context?.workspaceId || document.workspaceId || null,
      actorId: input.context?.actorId || null,
      publishedAt: (input.publishedAt || this.clock()).toISOString?.() || String(input.publishedAt || this.clock()),
      integrity: {},
    });
    return new PublishedDocumentSnapshot({ ...preliminary.toJSON(), integrity: this.integrity?.sign?.(preliminary) || {} });
  }
}
export default EditorPublicationProjector;
