'use strict';
import { resolveMicroserviceSchema, ensureCollection, dropIndexes } from './_resolve-microservice-schema.js';
export default class CreateMicroserviceIdempotency {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) { const Schema = resolveMicroserviceSchema(context, this); await ensureCollection(Schema, 'microservice_idempotency'); await Schema.table('microservice_idempotency', (collection) => { collection.index({ key: 1 }, { unique: true, name: 'microservice_idempotency_key' }); collection.index({ service: 1, operation: 1, state: 1, updated_at: -1 }, { name: 'microservice_idempotency_operation_state' }); collection.index({ request_hash: 1 }, { sparse: true, name: 'microservice_idempotency_request_hash' }); collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'microservice_idempotency_expiry' }); }, { failFast: true }); }
  async down(context = {}) { const Schema = resolveMicroserviceSchema(context, this); await dropIndexes(Schema, 'microservice_idempotency', ['microservice_idempotency_key','microservice_idempotency_operation_state','microservice_idempotency_request_hash','microservice_idempotency_expiry']); }
}
