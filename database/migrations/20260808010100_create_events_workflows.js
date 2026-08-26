'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class CreateEventsWorkflows {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this); await ensureCollection(Schema, 'events_workflows');
    await Schema.table('events_workflows', (collection) => {
      collection.index({ name: 1, status: 1, updatedAt: -1 }, { name: 'events_workflows_name_status' });
      collection.index({ tenantId: 1, status: 1, updatedAt: -1 }, { sparse: true, name: 'events_workflows_tenant_status' });
      collection.index({ correlationId: 1 }, { sparse: true, name: 'events_workflows_correlation' });
      collection.index({ status: 1, wakeAt: 1 }, { sparse: true, name: 'events_workflows_wake' });
      collection.index({ status: 1, leaseUntil: 1 }, { sparse: true, name: 'events_workflows_lease' });
      collection.index({ updatedAt: -1 }, { name: 'events_workflows_timeline' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveSchema(context, this); await dropIndexes(Schema, 'events_workflows', ['events_workflows_name_status','events_workflows_tenant_status','events_workflows_correlation','events_workflows_wake','events_workflows_lease','events_workflows_timeline']); }
}
