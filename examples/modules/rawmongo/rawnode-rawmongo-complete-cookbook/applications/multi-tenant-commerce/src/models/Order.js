import { TenantModel } from './TenantModel.js';

export class Order extends TenantModel {
  static collectionName = 'commerce_orders';
  static versionKey = 'version';
  static schema = Object.freeze({
    tenant_id: Object.freeze({ type: String, required: true, immutable: true }),
    idempotency_key: Object.freeze({ type: String, required: true, immutable: true }),
    customer_id: Object.freeze({ type: String, required: true }),
    customer_email: Object.freeze({ type: Object, required: false }),
    customer_email_lookup: Object.freeze({ type: String, required: false }),
    status: Object.freeze({ type: String, default: 'pending' }),
    total_minor: Object.freeze({ type: Number, required: true, min: 0 }),
    currency: Object.freeze({ type: String, required: true, uppercase: true }),
    version: Object.freeze({ type: Number, default: 0 }),
  });
  static fillable = Object.freeze([
    'tenant_id', 'idempotency_key', 'customer_id', 'customer_email', 'customer_email_lookup',
    'status', 'total_minor', 'currency',
  ]);
  static hidden = Object.freeze(['customer_email']);
}

export default Order;
