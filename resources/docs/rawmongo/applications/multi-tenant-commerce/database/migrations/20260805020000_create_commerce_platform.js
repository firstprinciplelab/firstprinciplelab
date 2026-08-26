import { Schema } from '#rawmongo/migrations';

export default class CreateCommercePlatform {
  async up() {
    for (const name of ['commerce_products', 'commerce_inventory', 'commerce_orders', 'commerce_order_items', 'rawmongo_outbox', 'commerce_audit']) await Schema.ensureCollection(name);
    await Schema.table('commerce_products', (collection) => {
      collection.index({ tenant_id: 1, sku: 1 }, { unique: true, name: 'commerce_products_tenant_sku' });
      collection.index({ tenant_id: 1, active: 1, name: 1 }, { name: 'commerce_products_catalog' });
    }, { failFast: true });
    await Schema.table('commerce_inventory', (collection) => {
      collection.index({ tenant_id: 1, product_id: 1 }, { unique: true, name: 'commerce_inventory_product' });
    }, { failFast: true });
    await Schema.table('commerce_orders', (collection) => {
      collection.index({ tenant_id: 1, idempotency_key: 1 }, { unique: true, name: 'commerce_orders_idempotency' });
      collection.index({ tenant_id: 1, customer_id: 1, created_at: -1 }, { name: 'commerce_orders_customer_timeline' });
      collection.index({ tenant_id: 1, status: 1, created_at: -1 }, { name: 'commerce_orders_status_timeline' });
      collection.index({ tenant_id: 1, customer_email_lookup: 1 }, { sparse: true, name: 'commerce_orders_email_lookup' });
    }, { failFast: true });
    await Schema.table('commerce_order_items', (collection) => {
      collection.index({ tenant_id: 1, order_id: 1 }, { name: 'commerce_order_items_order' });
      collection.index({ tenant_id: 1, product_id: 1, created_at: -1 }, { name: 'commerce_order_items_product_timeline' });
    }, { failFast: true });
    await Schema.table('rawmongo_outbox', (collection) => {
      collection.index({ status: 1, next_attempt_at: 1, lease_expires_at: 1 }, { name: 'commerce_outbox_claim' });
      collection.index({ tenant_id: 1, event: 1, created_at: -1 }, { name: 'commerce_outbox_tenant_event' });
    }, { failFast: true });
  }
  async down() {
    for (const name of ['commerce_order_items', 'commerce_orders', 'commerce_inventory', 'commerce_products']) await Schema.drop(name);
  }
}
