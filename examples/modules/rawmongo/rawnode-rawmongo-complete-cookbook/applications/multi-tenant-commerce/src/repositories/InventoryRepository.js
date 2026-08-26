import { TenantMongoRepository } from '#rawmongo/orm';
import { Inventory } from '../models/Inventory.js';

export class InventoryRepository extends TenantMongoRepository {
  constructor(tenantId, model = Inventory) { super(model, tenantId); }
  async forProduct(productId) { return this.query().where('product_id', String(productId)).first(); }
}

export default InventoryRepository;
