'use strict';
import { Model } from '#rawmongo';
export default class DataStudioOrder extends Model {
  static collectionName = 'data_studio_orders';
  static schema = Object.freeze({
    tenant_id: Object.freeze({ type: 'objectId', required: true }),
    user_id: Object.freeze({ type: 'objectId', required: true }),
    status: Object.freeze({ type: 'string', enum: ['draft','paid','cancelled'], default: 'draft' }),
    total_minor: Object.freeze({ type: 'integer', required: true, min: 0 }),
    currency: Object.freeze({ type: 'string', required: true, default: 'USD' }),
  });
  static fillable = Object.freeze(['tenant_id','user_id','status','total_minor','currency']);
}
