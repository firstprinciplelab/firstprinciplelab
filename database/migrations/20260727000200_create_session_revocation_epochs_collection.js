'use strict';

import { resolveSchema } from './_resolve-schema.js';

export default class CreateSessionRevocationEpochsCollection {
  constructor(Schema = null) {
    this.Schema = Schema;
  }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.ensureCollection('session_revocation_epochs');
    await Schema.table('session_revocation_epochs', (collection) => {
      collection.index(
        { scope: 1, subject_id: 1 },
        { unique: true, name: 'session_revocation_scope_subject' },
      );
      collection.index({ updated_at: -1 }, { name: 'session_revocation_updated' });
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.drop('session_revocation_epochs');
  }
}
