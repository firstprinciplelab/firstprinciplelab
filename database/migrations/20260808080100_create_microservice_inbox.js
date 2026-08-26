'use strict';
import { resolveMicroserviceSchema, ensureCollection, dropIndexes } from './_resolve-microservice-schema.js';
export default class CreateMicroserviceInbox {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) { const Schema = resolveMicroserviceSchema(context, this); await ensureCollection(Schema, 'microservice_inbox'); await Schema.table('microservice_inbox', (collection) => { collection.index({ message_id: 1, service: 1, operation: 1 }, { unique: true, name: 'microservice_inbox_message' }); collection.index({ service: 1, operation: 1, state: 1, updated_at: -1 }, { name: 'microservice_inbox_operation_state' }); collection.index({ correlation_id: 1 }, { sparse: true, name: 'microservice_inbox_correlation' }); collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'microservice_inbox_expiry' }); }, { failFast: true }); }
  async down(context = {}) { const Schema = resolveMicroserviceSchema(context, this); await dropIndexes(Schema, 'microservice_inbox', ['microservice_inbox_message','microservice_inbox_operation_state','microservice_inbox_correlation','microservice_inbox_expiry']); }
}
