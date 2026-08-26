import { RawMongoSchemaDefinition } from '#rawmongo/migrations';

export default new RawMongoSchemaDefinition({
  name: 'commerce-orders',
  collection: 'commerce_orders',
  indexes: [
    { key: { tenant_id: 1, idempotency_key: 1 }, options: { unique: true, name: 'commerce_orders_idempotency' } },
    { key: { tenant_id: 1, status: 1, created_at: -1 }, options: { name: 'commerce_orders_status_timeline' } },
  ],
});
