'use strict';

import { resolveSchema } from './_resolve-schema.js';

export default class CreateEditorHistoryCollections {
  constructor(Schema = null) {
    this.Schema = Schema;
  }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);

    await Schema.create('editor_operations', (collection) => {
      collection.index('document_id');
      collection.index('operation_id');
      collection.index('type');
      collection.index('actor_id');
      collection.index('version');
      collection.index('created_at');
    });

    await Schema.create('editor_revisions', (collection) => {
      collection.index('document_id');
      collection.index('version');
      collection.index('operation_id');
      collection.index('actor_id');
      collection.index('created_at');
    });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);

    await Schema.drop('editor_revisions');
    await Schema.drop('editor_operations');
  }
}