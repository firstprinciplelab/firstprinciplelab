import { TenantModel } from './TenantModel.js';

export class Inventory extends TenantModel {
  static collectionName = 'commerce_inventory';
  static versionKey = 'version';
  static schema = Object.freeze({
    tenant_id: Object.freeze({ type: String, required: true, immutable: true }),
    product_id: Object.freeze({ type: String, required: true, immutable: true }),
    available: Object.freeze({ type: Number, required: true, min: 0, default: 0 }),
    reserved: Object.freeze({ type: Number, required: true, min: 0, default: 0 }),
    version: Object.freeze({ type: Number, default: 0 }),
  });
  static fillable = Object.freeze(['tenant_id', 'product_id', 'available', 'reserved']);
}

export default Inventory;
