import { DataModelDefinition } from '#rawmongo/studio';

export class OperationsModelDefinition extends DataModelDefinition {
  static id = 'operations-jobs';
  static model = 'App/Models/OperationsJob';
  static collection = 'operations_jobs';
  static fields = Object.freeze({
    tenant_id: Object.freeze({ type: 'string', required: true }),
    name: Object.freeze({ type: 'string', required: true }),
    state: Object.freeze({ type: 'string', required: true }),
    checkpoint: Object.freeze({ type: 'object', required: false }),
    updated_at: Object.freeze({ type: 'date', required: true }),
  });
  static indexes = Object.freeze([
    Object.freeze({ key: Object.freeze({ tenant_id: 1, name: 1 }), options: Object.freeze({ unique: true, name: 'operations_jobs_tenant_name' }) }),
    Object.freeze({ key: Object.freeze({ state: 1, updated_at: -1 }), options: Object.freeze({ name: 'operations_jobs_state' }) }),
  ]);
  static tenancy = Object.freeze({ enabled: true, required: true, field: 'tenant_id' });
}

export default OperationsModelDefinition;
