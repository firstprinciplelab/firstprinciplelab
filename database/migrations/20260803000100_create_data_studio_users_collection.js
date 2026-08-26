'use strict';
import { resolveDataStudioSchema } from './_resolve-data-studio-schema.js';
export default class CreateDataStudioUsersCollection {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) { const Schema = resolveDataStudioSchema(context, this); await Schema.ensureCollection('data_studio_users'); await Schema.table('data_studio_users', (collection) => { collection.index({ tenant_id: 1, email: 1, deleted_at: 1 }, { unique: true, name: 'data_studio_users_unique_email' }); collection.index({ tenant_id: 1, status: 1, updated_at: -1 }, { name: 'data_studio_users_status_timeline' }); }, { failFast: true }); }
  async down(context = {}) { if (context?.allowDestructive !== true) throw new Error('Dropping data_studio_users requires allowDestructive=true.'); const Schema = resolveDataStudioSchema(context, this); await Schema.drop('data_studio_users'); }
}
