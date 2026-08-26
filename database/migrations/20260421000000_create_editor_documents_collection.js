'use strict';

import { resolveSchema } from './_resolve-schema.js';

export default class CreateEditorDocumentsCollection {
  constructor(Schema = null) {
    this.Schema = Schema;
  }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);

    await Schema.create('editor_documents', (collection) => {
      collection.index('updated_at');
      collection.index('title');
      collection.index('meta.slug');
    });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);

    await Schema.drop('editor_documents');
  }
}