'use strict';
import { resolveMicroserviceSchema, ensureCollection, dropIndexes } from './_resolve-microservice-schema.js';
export default class CreateMicroserviceDeadLetters {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) { const Schema = resolveMicroserviceSchema(context, this); await ensureCollection(Schema, 'microservice_dead_letters'); await Schema.table('microservice_dead_letters', (collection) => { collection.index({ id: 1 }, { unique: true, name: 'microservice_dead_letter_id' }); collection.index({ service: 1, operation: 1, failed_at: -1 }, { name: 'microservice_dead_letter_operation' }); collection.index({ correlation_id: 1 }, { sparse: true, name: 'microservice_dead_letter_correlation' }); collection.index({ replay_state: 1, failed_at: -1 }, { name: 'microservice_dead_letter_replay_state' }); collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'microservice_dead_letter_expiry' }); }, { failFast: true }); }
  async down(context = {}) { const Schema = resolveMicroserviceSchema(context, this); await dropIndexes(Schema, 'microservice_dead_letters', ['microservice_dead_letter_id','microservice_dead_letter_operation','microservice_dead_letter_correlation','microservice_dead_letter_replay_state','microservice_dead_letter_expiry']); }
}
