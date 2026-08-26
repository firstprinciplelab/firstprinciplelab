'use strict';

const COLLECTIONS = Object.freeze([
  'editor_publications',
  'editor_comments',
  'editor_workflow_events',
  'editor_studio_manifests',
]);

export default class CreateEditorStudioCollections {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of COLLECTIONS) await Schema.ensureCollection(name);

    await Schema.table('editor_publications', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'editor_publications_id' });
      collection.index({ tenantId: 1, workspaceId: 1, documentId: 1, publishedAt: -1 }, { name: 'editor_publications_document_timeline' });
      collection.index({ tenantId: 1, documentId: 1, documentVersion: 1, definitionFingerprint: 1 }, { unique: true, name: 'editor_publications_version_identity' });
      collection.index({ definitionId: 1, status: 1, publishedAt: -1 }, { name: 'editor_publications_definition_status' });
      collection.index({ 'integrity.digest': 1 }, { sparse: true, name: 'editor_publications_integrity' });
      collection.index({ status: 1, publishedAt: -1 }, { name: 'editor_publications_status' });
    }, { failFast: true });

    await Schema.table('editor_comments', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'editor_comments_id' });
      collection.index({ tenantId: 1, workspaceId: 1, documentId: 1, state: 1, updatedAt: -1 }, { name: 'editor_comments_document_state' });
      collection.index({ documentId: 1, 'anchor.blockId': 1, updatedAt: -1 }, { name: 'editor_comments_block_anchor', sparse: true });
      collection.index({ participants: 1, state: 1, updatedAt: -1 }, { name: 'editor_comments_participant' });
      collection.index({ state: 1, updatedAt: -1 }, { name: 'editor_comments_state' });
    }, { failFast: true });

    await Schema.table('editor_workflow_events', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'editor_workflow_events_id' });
      collection.index({ tenantId: 1, workspaceId: 1, documentId: 1, createdAt: -1 }, { name: 'editor_workflow_events_document' });
      collection.index({ documentId: 1, documentVersion: 1 }, { unique: true, name: 'editor_workflow_events_version' });
      collection.index({ from: 1, to: 1, createdAt: -1 }, { name: 'editor_workflow_events_transition' });
      collection.index({ actorId: 1, createdAt: -1 }, { name: 'editor_workflow_events_actor', sparse: true });
    }, { failFast: true });

    await Schema.table('editor_studio_manifests', (collection) => {
      collection.index({ id: 1, version: 1 }, { unique: true, name: 'editor_studio_manifests_identity' });
      collection.index({ fingerprint: 1 }, { unique: true, name: 'editor_studio_manifests_fingerprint' });
      collection.index({ active: 1, createdAt: -1 }, { name: 'editor_studio_manifests_active' });
      collection.index({ environment: 1, createdAt: -1 }, { name: 'editor_studio_manifests_environment' });
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of [...COLLECTIONS].reverse()) await Schema.drop(name);
  }
}

function resolveSchema(context = {}, instance = null) {
  const app = context?.app || context?.application || globalThis.app || null;
  const schema = instance?.Schema
    || context?.Schema
    || context?.schema
    || safeResolve(app, 'schema')
    || safeResolve(app, 'database.schema')
    || globalThis.Schema
    || null;
  if (!schema || typeof schema.ensureCollection !== 'function' || typeof schema.table !== 'function') {
    throw new TypeError('RawNode Schema service is required for Editor Studio migrations.');
  }
  return schema;
}
function safeResolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }
