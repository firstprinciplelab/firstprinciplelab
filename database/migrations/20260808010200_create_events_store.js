'use strict';
import { resolveSchema, ensureCollection, dropIndexes } from './_resolve-schema.js';
export default class CreateEventsStore {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of ['events_store','events_streams','events_counters','events_snapshots']) await ensureCollection(Schema, name);
    await Schema.table('events_store', (collection) => {
      collection.index({ streamId: 1, streamVersion: 1 }, { unique: true, name: 'events_store_stream_version' });
      collection.index({ globalPosition: 1 }, { unique: true, name: 'events_store_global_position' });
      collection.index({ eventName: 1, globalPosition: 1 }, { name: 'events_store_event_position' });
      collection.index({ tenantId: 1, globalPosition: 1 }, { sparse: true, name: 'events_store_tenant_position' });
      collection.index({ correlationId: 1 }, { sparse: true, name: 'events_store_correlation' });
      collection.index({ causationId: 1 }, { sparse: true, name: 'events_store_causation' });
      collection.index({ occurredAt: 1 }, { name: 'events_store_occurred' });
    }, { failFast: true });
    await Schema.table('events_streams', (collection) => {
      collection.index({ tenantId: 1, updatedAt: -1 }, { sparse: true, name: 'events_streams_tenant' });
      collection.index({ updatedAt: -1 }, { name: 'events_streams_updated' });
    }, { failFast: true });
    await Schema.table('events_snapshots', (collection) => {
      collection.index({ version: 1, savedAt: -1 }, { name: 'events_snapshots_version' });
      collection.index({ savedAt: -1 }, { name: 'events_snapshots_saved' });
    }, { failFast: true });
  }
  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    await dropIndexes(Schema, 'events_store', ['events_store_stream_version','events_store_global_position','events_store_event_position','events_store_tenant_position','events_store_correlation','events_store_causation','events_store_occurred']);
    await dropIndexes(Schema, 'events_streams', ['events_streams_tenant','events_streams_updated']);
    await dropIndexes(Schema, 'events_snapshots', ['events_snapshots_version','events_snapshots_saved']);
  }
}
