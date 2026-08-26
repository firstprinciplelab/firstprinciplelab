import { TenantModel } from './TenantModel.js';

export class OrderItem extends TenantModel {
  static collectionName = 'commerce_order_items';
  static schema = Object.freeze({
    tenant_id: Object.freeze({ type: String, required: true, immutable: true }),
    order_id: Object.freeze({ type: String, required: true, immutable: true }),
    product_id: Object.freeze({ type: String, required: true, immutable: true }),
    sku: Object.freeze({ type: String, required: true }),
    quantity: Object.freeze({ type: Number, required: true, min: 1 }),
    unit_price_minor: Object.freeze({ type: Number, required: true, min: 0 }),
    line_total_minor: Object.freeze({ type: Number, required: true, min: 0 }),
  });
  static fillable = Object.freeze([
    'tenant_id', 'order_id', 'product_id', 'sku', 'quantity', 'unit_price_minor', 'line_total_minor',
  ]);
}

export default OrderItem;
