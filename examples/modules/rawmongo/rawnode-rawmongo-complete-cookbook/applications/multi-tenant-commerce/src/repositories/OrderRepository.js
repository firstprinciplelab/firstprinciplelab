import { TenantMongoRepository } from '#rawmongo/orm';
import { Order } from '../models/Order.js';

export class OrderRepository extends TenantMongoRepository {
  constructor(tenantId, model = Order) { super(model, tenantId); }
  async byIdempotencyKey(key) { return this.query().where('idempotency_key', String(key)).first(); }
  recent() { return this.query().orderBy('created_at', 'desc'); }
}

export default OrderRepository;
