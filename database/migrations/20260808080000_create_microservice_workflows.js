'use strict';
import { resolveMicroserviceSchema, ensureCollection, dropIndexes } from './_resolve-microservice-schema.js';
export default class CreateMicroserviceWorkflows {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) { const Schema = resolveMicroserviceSchema(context, this); await ensureCollection(Schema, 'microservice_workflows'); await Schema.table('microservice_workflows', (collection) => { collection.index({ id: 1 }, { unique: true, name: 'microservice_workflow_id' }); collection.index({ name: 1, state: 1, updatedAt: -1 }, { name: 'microservice_workflow_name_state' }); collection.index({ correlationId: 1 }, { sparse: true, name: 'microservice_workflow_correlation' }); collection.index({ state: 1, updatedAt: -1 }, { name: 'microservice_workflow_state' }); collection.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'microservice_workflow_expiry' }); }, { failFast: true }); }
  async down(context = {}) { const Schema = resolveMicroserviceSchema(context, this); await dropIndexes(Schema, 'microservice_workflows', ['microservice_workflow_id','microservice_workflow_name_state','microservice_workflow_correlation','microservice_workflow_state','microservice_workflow_expiry']); }
}
