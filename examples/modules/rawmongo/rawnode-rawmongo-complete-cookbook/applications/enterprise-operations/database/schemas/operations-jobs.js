import { RawMongoSchemaDefinition } from '#rawmongo/migrations';

export default new RawMongoSchemaDefinition({
  name: 'operations-jobs',
  collection: 'operations_jobs',
  indexes: [
    { key: { tenant_id: 1, name: 1 }, options: { unique: true, name: 'operations_jobs_tenant_name' } },
    { key: { state: 1, updated_at: -1 }, options: { name: 'operations_jobs_state' } },
  ],
});
