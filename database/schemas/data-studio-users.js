'use strict';
import { RawMongoSchemaDefinition } from '#rawmongo';
export default new RawMongoSchemaDefinition({
  name: 'data-studio-users', collection: 'data_studio_users',
  options: { validator: { $jsonSchema: { bsonType: 'object', required: ['tenant_id','email','name','status'], properties: { tenant_id: { bsonType: 'objectId' }, email: { bsonType: 'string' }, name: { bsonType: 'string' }, status: { enum: ['active','suspended','pending'] } } } } },
  indexes: [
    { key: { tenant_id: 1, email: 1, deleted_at: 1 }, options: { unique: true, name: 'data_studio_users_unique_email' } },
    { key: { tenant_id: 1, status: 1, updated_at: -1 }, options: { name: 'data_studio_users_status_timeline' } },
  ],
});
