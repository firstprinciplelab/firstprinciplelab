import { TenantMongoRepository } from '#rawmongo/orm';
import { Product } from '../models/Product.js';

export class ProductRepository extends TenantMongoRepository {
  constructor(tenantId, model = Product) { super(model, tenantId); }
  async bySku(sku) { return this.query().where('sku', String(sku).toUpperCase()).first(); }
  active() { return this.query().where('active', true).orderBy('name', 'asc'); }
}

export default ProductRepository;
