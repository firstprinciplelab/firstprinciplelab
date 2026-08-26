'use strict';
import { resolveMicroserviceSchema, ensureCollection, dropIndexes } from './_resolve-microservice-schema.js';
export default class CreateMicroserviceAudit {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) { const Schema = resolveMicroserviceSchema(context, this); await ensureCollection(Schema, 'microservice_audit'); await Schema.table('microservice_audit', (collection) => { collection.index({ service: 1, operation: 1, created_at: -1 }, { name: 'microservice_audit_operation' }); collection.index({ request_id: 1 }, { sparse: true, name: 'microservice_audit_request' }); collection.index({ correlation_id: 1, created_at: -1 }, { sparse: true, name: 'microservice_audit_correlation' }); collection.index({ tenant_id: 1, created_at: -1 }, { sparse: true, name: 'microservice_audit_tenant' }); collection.index({ principal_id: 1, created_at: -1 }, { sparse: true, name: 'microservice_audit_principal' }); collection.index({ severity: 1, created_at: -1 }, { name: 'microservice_audit_severity' }); }, { failFast: true }); }
  async down(context = {}) { const Schema = resolveMicroserviceSchema(context, this); await dropIndexes(Schema, 'microservice_audit', ['microservice_audit_operation','microservice_audit_request','microservice_audit_correlation','microservice_audit_tenant','microservice_audit_principal','microservice_audit_severity']); }
}
