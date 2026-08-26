'use strict';
import { Model } from '#rawmongo';
export default class DataStudioUser extends Model {
  static collectionName = 'data_studio_users';
  static schema = Object.freeze({
    tenant_id: Object.freeze({ type: 'objectId', required: true }),
    email: Object.freeze({ type: 'string', required: true, trim: true, lowercase: true, maxBytes: 320 }),
    name: Object.freeze({ type: 'string', required: true, trim: true, maxBytes: 255 }),
    status: Object.freeze({ type: 'string', enum: ['active','suspended','pending'], default: 'pending' }),
  });
  static fillable = Object.freeze(['tenant_id','email','name','status']);
  static hidden = Object.freeze([]);
}
