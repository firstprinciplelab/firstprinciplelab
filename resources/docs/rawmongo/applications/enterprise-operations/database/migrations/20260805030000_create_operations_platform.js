import { Schema } from '#rawmongo/migrations';

export default class CreateOperationsPlatform {
  async up() {
    for (const name of ['operations_jobs', 'operations_events', '_rawmongo_online_migrations', '_rawmongo_backfills']) await Schema.ensureCollection(name);
    await Schema.table('operations_jobs', (collection) => {
      collection.index({ tenant_id: 1, name: 1 }, { unique: true, name: 'operations_jobs_tenant_name' });
      collection.index({ state: 1, updated_at: -1 }, { name: 'operations_jobs_state' });
    }, { failFast: true });
    await Schema.table('operations_events', (collection) => {
      collection.index({ tenant_id: 1, occurred_at: -1 }, { name: 'operations_events_timeline' });
      collection.index({ correlation_id: 1 }, { sparse: true, name: 'operations_events_correlation' });
    }, { failFast: true });
  }
  async down() {
    await Schema.drop('operations_events');
    await Schema.drop('operations_jobs');
  }
}
