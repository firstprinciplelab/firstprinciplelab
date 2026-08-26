'use strict';

import { resolveStorageSchema } from './_resolve-storage-schema.js';

export default class CreateStorageStudioCollections {
  constructor(Schema = null) { this.Schema = Schema; }
  async up(context = {}) {
    const Schema = resolveStorageSchema(context, this);
    for (const name of ['storage_asset_manifests', 'storage_upload_sessions', 'storage_variants', 'storage_quarantine', 'storage_reconciliation']) await Schema.ensureCollection(name);
    await Schema.table('storage_asset_manifests', (c) => {
      c.index({ tenant_id: 1, id: 1 }, { unique: true, name: 'storage_assets_identity' });
      c.index({ uri: 1 }, { unique: true, name: 'storage_assets_uri' });
      c.index({ sha256: 1, status: 1 }, { name: 'storage_assets_sha256_status', sparse: true });
      c.index({ tenant_id: 1, definition: 1, created_at: -1 }, { name: 'storage_assets_definition_timeline' });
      c.index({ tenant_id: 1, tags: 1, updated_at: -1 }, { name: 'storage_assets_tags_timeline' });
      c.index({ status: 1, updated_at: -1 }, { name: 'storage_assets_status' });
    }, { failFast: true });
    await Schema.table('storage_upload_sessions', (c) => {
      c.index({ id: 1 }, { unique: true, name: 'storage_upload_sessions_id' });
      c.index({ tenantId: 1, status: 1, createdAt: -1 }, { name: 'storage_upload_sessions_tenant_status' });
      c.index({ destinationUri: 1, status: 1 }, { name: 'storage_upload_sessions_destination' });
      c.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'storage_upload_sessions_expiry' });
    }, { failFast: true });
    await Schema.table('storage_variants', (c) => {
      c.index({ tenant_id: 1, asset_id: 1, name: 1 }, { unique: true, name: 'storage_variants_identity' });
      c.index({ status: 1, available_at: 1, created_at: 1 }, { name: 'storage_variants_pending' });
      c.index({ source_uri: 1, created_at: -1 }, { name: 'storage_variants_source' });
    }, { failFast: true });
    await Schema.table('storage_quarantine', (c) => {
      c.index({ id: 1 }, { unique: true, name: 'storage_quarantine_id' });
      c.index({ tenant_id: 1, status: 1, created_at: -1 }, { name: 'storage_quarantine_timeline' });
      c.index({ uri: 1 }, { unique: true, name: 'storage_quarantine_uri' });
      c.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'storage_quarantine_expiry' });
    }, { failFast: true });
    await Schema.table('storage_reconciliation', (c) => {
      c.index({ id: 1 }, { unique: true, name: 'storage_reconciliation_id' });
      c.index({ status: 1, createdAt: 1 }, { name: 'storage_reconciliation_pending' });
      c.index({ operationId: 1 }, { name: 'storage_reconciliation_operation', sparse: true });
      c.index({ tenantId: 1, createdAt: -1 }, { name: 'storage_reconciliation_tenant' });
    }, { failFast: true });
  }
  async down(context = {}) { const Schema = resolveStorageSchema(context, this); for (const name of ['storage_reconciliation', 'storage_quarantine', 'storage_variants', 'storage_upload_sessions', 'storage_asset_manifests']) await Schema.drop(name); }
}
