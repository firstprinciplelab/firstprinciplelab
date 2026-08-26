'use strict';

import { Schema } from '../../src/index.js';

export default class UpgradeEditorEnterprise {
  async up() {
    await Schema.ensureCollection('editor_documents');
    await Schema.ensureCollection('editor_operations');
    await Schema.ensureCollection('editor_revisions');
    await Schema.ensureCollection('editor_outbox');

    await Schema.table('editor_documents', (collection) => {
      collection.index({ tenant_id: 1, workspace_id: 1, id: 1 }, { unique: true, name: 'editor_documents_unique_scope' });
      collection.index({ tenant_id: 1, workspace_id: 1, updated_at: -1 }, { name: 'editor_documents_updated_scope' });
      collection.index({ tenant_id: 1, workspace_id: 1, status: 1, updated_at: -1 }, { name: 'editor_documents_status_scope' });
      collection.index({ tenant_id: 1, workspace_id: 1, 'meta.slug': 1 }, { name: 'editor_documents_slug_scope', sparse: true });
      collection.index({ schema_version: 1 }, { name: 'editor_documents_schema_version' });
    }, { failFast: true });

    await Schema.table('editor_operations', (collection) => {
      collection.index(
        { tenant_id: 1, workspace_id: 1, document_id: 1, operation_id: 1 },
        { unique: true, name: 'editor_operations_unique_identity' },
      );
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, version: 1 }, { name: 'editor_operations_replay' });
      collection.index({ tenant_id: 1, actor_id: 1, created_at: -1 }, { name: 'editor_operations_actor_audit' });
      collection.index({ status: 1, created_at: 1 }, { name: 'editor_operations_status' });
    }, { failFast: true });

    await Schema.table('editor_revisions', (collection) => {
      collection.index(
        { tenant_id: 1, workspace_id: 1, document_id: 1, version: 1 },
        { unique: true, name: 'editor_revisions_unique_version' },
      );
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, created_at: -1 }, { name: 'editor_revisions_timeline' });
      collection.index({ operation_id: 1 }, { name: 'editor_revisions_operation' });
    }, { failFast: true });

    await Schema.table('editor_outbox', (collection) => {
      collection.index({ status: 1, next_attempt_at: 1, created_at: 1 }, { name: 'editor_outbox_pending' });
      collection.index({ tenant_id: 1, document_id: 1, created_at: -1 }, { name: 'editor_outbox_document' });
      collection.index(
        { tenant_id: 1, workspace_id: 1, document_id: 1, operation_id: 1, event: 1 },
        { unique: true, name: 'editor_outbox_operation_event' },
      );
    }, { failFast: true });
  }

  async down() {
    for (const [collection, indexes] of Object.entries({
      editor_documents: ['editor_documents_unique_scope', 'editor_documents_updated_scope', 'editor_documents_status_scope', 'editor_documents_slug_scope', 'editor_documents_schema_version'],
      editor_operations: ['editor_operations_unique_identity', 'editor_operations_replay', 'editor_operations_actor_audit', 'editor_operations_status'],
      editor_revisions: ['editor_revisions_unique_version', 'editor_revisions_timeline', 'editor_revisions_operation'],
      editor_outbox: ['editor_outbox_pending', 'editor_outbox_document', 'editor_outbox_operation_event'],
    })) {
      for (const index of indexes) await Schema.dropIndexIfExists(collection, index);
    }
  }
}
