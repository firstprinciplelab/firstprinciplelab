import { Model } from '#rawmongo/orm';

export class TenantModel extends Model {
  static tenantKey = 'tenant_id';
  static tenancy = Object.freeze({ required: true, field: 'tenant_id' });
}

export default TenantModel;
