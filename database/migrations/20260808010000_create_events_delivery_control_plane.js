'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class CreateEventsDeliveryControlPlane {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of ['events_outbox', 'events_inbox', 'events_jobs']) await ensureCollection(Schema, name);
    await Schema.table('events_outbox', (collection) => {
      collection.index({ idempotencyKey: 1 }, { unique: true, sparse: true, name: 'events_outbox_idempotency' });
      collection.index({ status: 1, availableAt: 1, leaseUntil: 1, createdAt: 1 }, { name: 'events_outbox_claim' });
      collection.index({ event: 1, status: 1, createdAt: -1 }, { name: 'events_outbox_event_status' });
      collection.index({ 'context.tenantId': 1, status: 1, createdAt: -1 }, { sparse: true, name: 'events_outbox_tenant_status' });
      collection.index({ 'context.correlationId': 1 }, { sparse: true, name: 'events_outbox_correlation' });
      collection.index({ status: 1, updatedAt: -1 }, { name: 'events_outbox_status_timeline' });
    }, { failFast: true });
    await Schema.table('events_inbox', (collection) => {
      collection.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'events_inbox_expiry' });
      collection.index({ status: 1, processingUntil: 1 }, { name: 'events_inbox_processing' });
      collection.index({ handler: 1, eventId: 1 }, { sparse: true, name: 'events_inbox_handler_event' });
      collection.index({ idempotencyKey: 1 }, { sparse: true, name: 'events_inbox_idempotency' });
    }, { failFast: true });
    await Schema.table('events_jobs', (collection) => {
      collection.index({ status: 1, priority: -1, availableAt: 1, leaseUntil: 1, createdAt: 1 }, { name: 'events_jobs_claim' });
      collection.index({ name: 1, status: 1, createdAt: -1 }, { name: 'events_jobs_name_status' });
      collection.index({ tenantId: 1, status: 1, createdAt: -1 }, { sparse: true, name: 'events_jobs_tenant_status' });
      collection.index({ partitionKey: 1, status: 1, createdAt: 1 }, { sparse: true, name: 'events_jobs_partition_order' });
      collection.index({ status: 1, completedAt: 1 }, { sparse: true, name: 'events_jobs_completed' });
    }, { failFast: true });
  }
  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    await dropIndexes(Schema, 'events_outbox', ['events_outbox_idempotency','events_outbox_claim','events_outbox_event_status','events_outbox_tenant_status','events_outbox_correlation','events_outbox_status_timeline']);
    await dropIndexes(Schema, 'events_inbox', ['events_inbox_expiry','events_inbox_processing','events_inbox_handler_event','events_inbox_idempotency']);
    await dropIndexes(Schema, 'events_jobs', ['events_jobs_claim','events_jobs_name_status','events_jobs_tenant_status','events_jobs_partition_order','events_jobs_completed']);
  }
}
