import { TenantModel } from './TenantModel.js';

export class Product extends TenantModel {
  static collectionName = 'commerce_products';
  static versionKey = 'version';
  static schema = Object.freeze({
    tenant_id: Object.freeze({ type: String, required: true, immutable: true }),
    sku: Object.freeze({ type: String, required: true, uppercase: true, trim: true }),
    name: Object.freeze({ type: String, required: true, trim: true }),
    description: Object.freeze({ type: String, default: '' }),
    price_minor: Object.freeze({ type: Number, required: true, min: 0 }),
    currency: Object.freeze({ type: String, required: true, uppercase: true, default: 'USD' }),
    active: Object.freeze({ type: Boolean, default: true }),
    version: Object.freeze({ type: Number, default: 0 }),
  });
  static fillable = Object.freeze(['tenant_id', 'sku', 'name', 'description', 'price_minor', 'currency', 'active']);
}

export default Product;
