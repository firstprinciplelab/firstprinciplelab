'use strict';

import { EditorPublicationError } from '../errors/EditorStudioError.js';

export class EditorPublicationManager {
  constructor(options = {}) {
    this.engineResolver = options.engineResolver || (() => null);
    this.registry = options.registry;
    this.compiler = options.compiler;
    this.renderer = options.renderer;
    this.projector = options.projector;
    this.repository = options.repository;
    this.validator = options.validator;
    this.events = options.events || null;
    this.storageResolver = options.storageResolver || (() => null);
  }

  async publish(documentId, options = {}) {
    const engine = options.engine || this.engineResolver?.();
    if (!engine?.get) throw new EditorPublicationError('Editor engine is unavailable.');
    const document = await engine.get(documentId, { ...(options.context || {}), bypassCache: options.bypassCache === true });
    if (!document) throw new EditorPublicationError(`Editor document [${documentId}] was not found.`, { code: 'EDITOR_PUBLICATION_DOCUMENT_NOT_FOUND', statusCode: 404 });
    const definitionName = options.definition || document.meta?.definition;
    if (!definitionName) throw new EditorPublicationError('Document does not declare an editor definition.', { code: 'EDITOR_PUBLICATION_DEFINITION_REQUIRED' });
    const definition = this.registry.instantiate(definitionName, options.variables || {}, options.context || {});
    const manifest = this.compiler.compile(definition, { throw: true });
    const workflowState = document.status || document.meta?.workflowState || 'draft';
    if (manifest.publisher.requireWorkflow && !manifest.workflow.publishStates.includes(workflowState) && options.forceWorkflow !== true) {
      throw new EditorPublicationError(`Document workflow state [${workflowState}] is not publishable.`, { code: 'EDITOR_PUBLICATION_WORKFLOW_REJECTED', details: { workflowState, allowed: manifest.workflow.publishStates } });
    }
    const rendered = await this.renderer.render(definition, { document, variables: options.variables || {}, manifest, formats: manifest.publisher.formats, context: options.context, requireWrapper: false });
    if (!rendered.ok) throw new EditorPublicationError('Editor document failed publication rendering.', { code: 'EDITOR_PUBLICATION_RENDER_FAILED', details: rendered.report });
    let snapshot = this.projector.project({ document, manifest, rendered, context: options.context, metadata: { ...(options.metadata || {}), reason: options.reason || null, publishedView: manifest.publisher.view || null } });
    this.validator?.validate?.(snapshot, { throw: true });
    snapshot = await this.repository.save(snapshot, { allowFilesystem: options.allowFilesystem === true });
    await this.emit('editor:publication:created', projection(snapshot));
    await this.exportStorage(snapshot, manifest, options);
    return snapshot;
  }

  async unpublish(id, options = {}) { const snapshot = await this.repository.setStatus(id, 'unpublished', options); if (snapshot) await this.emit('editor:publication:unpublished', projection(snapshot)); return snapshot; }
  async rollback(id, options = {}) { const source = await this.repository.find(id, options); if (!source) throw new EditorPublicationError(`Publication [${id}] was not found.`, { code: 'EDITOR_PUBLICATION_NOT_FOUND', statusCode: 404 }); const restored = await this.repository.setStatus(id, 'active', { ...options, reason: options.reason || 'rollback' }); await this.emit('editor:publication:rolled-back', projection(restored)); return restored; }
  async list(options = {}) { return this.repository.list(options); }
  async find(id, options = {}) { return this.repository.find(id, options); }
  async latest(documentId, options = {}) { return this.repository.latest(documentId, options); }

  async exportStorage(snapshot, manifest, options) {
    const target = manifest.publisher.storage;
    if (!target || options.exportStorage === false) return null;
    const storage = this.storageResolver?.();
    if (!storage) throw new EditorPublicationError('Storage publisher is configured, but Storage Studio/RNFS is unavailable.', { code: 'EDITOR_PUBLICATION_STORAGE_UNAVAILABLE' });
    if (typeof storage.write === 'function') {
      const uri = typeof target === 'string' ? `${target.replace(/\/$/, '')}/${snapshot.documentId}/${snapshot.id}.json` : target.uri;
      return storage.write(uri, Buffer.from(JSON.stringify(snapshot.toJSON())), { contentType: 'application/json' });
    }
    return null;
  }
  async emit(event, payload) { try { if (typeof this.events?.dispatchDeferred === 'function') this.events.dispatchDeferred(event, payload); else if (typeof this.events?.dispatch === 'function') await this.events.dispatch(event, payload); else this.events?.emit?.(event, payload); } catch {} }
}
function projection(snapshot) { return snapshot ? { publicationId: snapshot.id, documentId: snapshot.documentId, documentVersion: snapshot.documentVersion, definitionId: snapshot.definitionId, tenantId: snapshot.tenantId, workspaceId: snapshot.workspaceId, publishedAt: snapshot.publishedAt, status: snapshot.status, integrity: snapshot.integrity?.digest || null } : null; }
export default EditorPublicationManager;
