import { DataSchemaDefinition } from '#rawmongo/studio';

export class OperationsSchemaDefinition extends DataSchemaDefinition {
  static id = 'operations-jobs-schema';
  static collection = 'operations_jobs';
  static indexes = Object.freeze([
    Object.freeze({ key: Object.freeze({ tenant_id: 1, name: 1 }), options: Object.freeze({ unique: true, name: 'operations_jobs_tenant_name' }) }),
    Object.freeze({ key: Object.freeze({ state: 1, updated_at: -1 }), options: Object.freeze({ name: 'operations_jobs_state' }) }),
  ]);
}

export default OperationsSchemaDefinition;
