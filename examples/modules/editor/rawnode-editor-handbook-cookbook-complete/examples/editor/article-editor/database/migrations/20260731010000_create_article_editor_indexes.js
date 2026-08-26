'use strict';

function resolveSchema(context = {}, instance = null) {
  const app = context.app || context.application || null;
  const Schema = instance?.Schema || context.Schema || context.schema || app?.resolve?.('schema') || null;
  if (!Schema) throw new TypeError('RawNode Schema is required.');
  return Schema;
}

export default class CreateArticleEditorIndexes {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of ['editor_documents', 'editor_operations', 'editor_revisions', 'editor_outbox']) {
      await Schema.ensureCollection(name);
    }
    await Schema.table('editor_documents', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'article_editor_document_id' });
      collection.index({ status: 1, updated_at: -1 }, { name: 'article_editor_status_updated' });
      collection.index({ 'meta.kind': 1, 'meta.slug': 1 }, { unique: true, sparse: true, name: 'article_editor_slug' });
    }, { failFast: true });
    await Schema.table('editor_operations', (collection) => {
      collection.index({ document_id: 1, operation_id: 1 }, { unique: true, name: 'article_editor_operation_id' });
      collection.index({ document_id: 1, version: 1 }, { name: 'article_editor_operation_replay' });
    }, { failFast: true });
    await Schema.table('editor_revisions', (collection) => {
      collection.index({ document_id: 1, version: 1 }, { unique: true, name: 'article_editor_revision_version' });
    }, { failFast: true });
    await Schema.table('editor_outbox', (collection) => {
      collection.index({ status: 1, next_attempt_at: 1 }, { name: 'article_editor_outbox_pending' });
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    const indexes = {
      editor_documents: ['article_editor_document_id', 'article_editor_status_updated', 'article_editor_slug'],
      editor_operations: ['article_editor_operation_id', 'article_editor_operation_replay'],
      editor_revisions: ['article_editor_revision_version'],
      editor_outbox: ['article_editor_outbox_pending'],
    };
    for (const [collection, names] of Object.entries(indexes)) {
      for (const name of names) await Schema.dropIndexIfExists(collection, name);
    }
  }
}
