'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class CreateAuthOneTimeCredentials {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this); await ensureCollection(Schema, 'auth_one_time_credentials');
    await Schema.table('auth_one_time_credentials', (collection) => {
      collection.index({ purpose: 1, id: 1 }, { unique: true, name: 'auth_one_time_purpose_id' });
      collection.index({ purpose: 1, subject_id: 1, created_at: -1 }, { name: 'auth_one_time_subject_timeline' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, name: 'auth_one_time_expiry' });
      collection.index({ consumed_at: 1 }, { sparse: true, name: 'auth_one_time_consumed' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveSchema(context, this); await dropIndexes(Schema, 'auth_one_time_credentials', ['auth_one_time_purpose_id','auth_one_time_subject_timeline','auth_one_time_expiry','auth_one_time_consumed']); }
}
