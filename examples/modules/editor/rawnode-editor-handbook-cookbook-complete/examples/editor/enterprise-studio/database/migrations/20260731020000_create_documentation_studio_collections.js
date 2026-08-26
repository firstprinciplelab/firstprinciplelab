'use strict';

import { Schema } from '#rawmongo';

export default class CreateDocumentationStudioCollections {
  async up() {
    await Schema.ensureCollection('editor_comments');
    await Schema.table('editor_comments', (collection) => {
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, updated_at: -1 }, { name: 'editor_comments_document_timeline' });
      collection.index({ tenant_id: 1, workspace_id: 1, id: 1 }, { unique: true, name: 'editor_comments_unique_scope' });
      collection.index({ tenant_id: 1, workspace_id: 1, status: 1, updated_at: -1 }, { name: 'editor_comments_status_timeline' });
    }, { failFast: true });

    await Schema.ensureCollection('editor_workflow_audit');
    await Schema.table('editor_workflow_audit', (collection) => {
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, created_at: -1 }, { name: 'editor_workflow_audit_document_timeline' });
      collection.index({ tenant_id: 1, workspace_id: 1, actor_id: 1, created_at: -1 }, { name: 'editor_workflow_audit_actor_timeline' });
      collection.index({ id: 1 }, { unique: true, name: 'editor_workflow_audit_identity' });
    }, { failFast: true });
  }

  async down() {
    await Schema.drop('editor_workflow_audit');
    await Schema.drop('editor_comments');
  }
}
