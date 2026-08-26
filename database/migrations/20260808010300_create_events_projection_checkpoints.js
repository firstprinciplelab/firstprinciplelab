'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class CreateEventsProjectionCheckpoints {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this); await ensureCollection(Schema, 'events_projection_checkpoints');
    await Schema.table('events_projection_checkpoints', (collection) => {
      collection.index({ tenantId: 1, _id: 1 }, { sparse: true, name: 'events_projection_tenant_name' });
      collection.index({ position: 1 }, { name: 'events_projection_position' });
      collection.index({ updatedAt: -1 }, { name: 'events_projection_updated' });
      collection.index({ leaseUntil: 1 }, { sparse: true, name: 'events_projection_lease' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveSchema(context, this); await dropIndexes(Schema, 'events_projection_checkpoints', ['events_projection_tenant_name','events_projection_position','events_projection_updated','events_projection_lease']); }
}
