'use strict';

const COLLECTIONS = Object.freeze(['rnfs_objects', 'rnfs_reconciliation']);

export default class CreateRNFSEnterpriseCollections {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of COLLECTIONS) await ensureCollection(Schema, name);

    await Schema.table('rnfs_objects', (collection) => {
      collection.index({ uri: 1 }, { unique: true, name: 'rnfs_objects_uri' });
      collection.index({ inodeId: 1 }, { unique: true, sparse: true, name: 'rnfs_objects_inode' });
      collection.index({ tenantId: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_tenant_mount_path' });
      collection.index({ scheme: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_mount_path' });
      collection.index({ ownerId: 1, updatedAt: -1 }, { sparse: true, name: 'rnfs_objects_owner_updated' });
      collection.index({ tags: 1 }, { sparse: true, name: 'rnfs_objects_tags' });
      collection.index({ status: 1, updatedAt: 1 }, { sparse: true, name: 'rnfs_objects_status_updated' });
      collection.index({ tenantId: 1, metadataRevision: 1 }, { name: 'rnfs_objects_tenant_revision' });
      collection.index({ deletedAt: 1 }, { sparse: true, name: 'rnfs_objects_deleted' });
    }, { failFast: true });

    await Schema.table('rnfs_reconciliation', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'rnfs_reconciliation_id' });
      collection.index({ state: 1, createdAt: 1 }, { name: 'rnfs_reconciliation_pending' });
      collection.index({ operationId: 1 }, { sparse: true, name: 'rnfs_reconciliation_operation' });
      collection.index({ correlationId: 1, createdAt: -1 }, { sparse: true, name: 'rnfs_reconciliation_correlation' });
      collection.index({ tenantId: 1, mount: 1, createdAt: -1 }, { sparse: true, name: 'rnfs_reconciliation_tenant_mount' });
      collection.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'rnfs_reconciliation_expiry' });
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of [...COLLECTIONS].reverse()) {
      if (typeof Schema.dropIfExists === 'function') await Schema.dropIfExists(name);
      else await Schema.drop(name);
    }
  }
}

function resolveSchema(context = {}, instance = null) {
  const app = context?.app || context?.application || globalThis.app || null;
  const schema = instance?.Schema
    || context?.Schema
    || context?.schema
    || safeResolve(app, 'schema')
    || safeResolve(app, 'database.schema')
    || globalThis.Schema
    || null;
  if (!schema || typeof schema.table !== 'function') {
    throw new TypeError('RawNode Schema service is required. Inject it in the migration constructor or pass { Schema } to up/down.');
  }
  return schema;
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}

async function ensureCollection(Schema, name) {
  if (typeof Schema.ensureCollection === 'function') return Schema.ensureCollection(name);
  if (typeof Schema.create !== 'function') throw new TypeError('Schema must expose ensureCollection() or create().');
  try { return await Schema.create(name, () => {}); }
  catch (error) {
    if (/already exists|namespace exists|duplicate/i.test(error?.message || '')) return null;
    throw error;
  }
}
