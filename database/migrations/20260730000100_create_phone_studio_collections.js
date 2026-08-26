'use strict';

/**
 * RawNode Phone Studio persistence.
 *
 * The core Phone module remains the authority for messages, receipts, queue,
 * outbox, suppressions, inbound messages, and verification. This collection
 * stores immutable rendering/admission snapshots used for reproducibility,
 * retry safety, diagnostics, and audit correlation.
 */
export default class CreatePhoneStudioCollections {
  constructor(Schema = null) {
    this.Schema = Schema;
  }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);

    await Schema.ensureCollection('phone_message_snapshots');
    await Schema.table('phone_message_snapshots', (collection) => {
      collection.index(
        { tenant_id: 1, id: 1 },
        { unique: true, name: 'phone_message_snapshots_identity' },
      );
      collection.index(
        { tenant_id: 1, idempotency_key_hash: 1 },
        { unique: true, sparse: true, name: 'phone_message_snapshots_idempotency' },
      );
      collection.index(
        { definition: 1, created_at: -1 },
        { name: 'phone_message_snapshots_definition_timeline' },
      );
      collection.index(
        { tenant_id: 1, recipient_hashes: 1, created_at: -1 },
        { name: 'phone_message_snapshots_recipient_timeline' },
      );
      collection.index(
        { provider: 1, created_at: -1 },
        { sparse: true, name: 'phone_message_snapshots_provider_timeline' },
      );
      collection.index(
        { digest: 1 },
        { unique: true, name: 'phone_message_snapshots_digest' },
      );
      collection.index(
        { expires_at: 1 },
        { expireAfterSeconds: 0, sparse: true, name: 'phone_message_snapshots_expiry' },
      );
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    await Schema.drop('phone_message_snapshots');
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
  if (!schema || typeof schema.ensureCollection !== 'function' || typeof schema.table !== 'function') {
    throw new TypeError('RawNode Schema service with ensureCollection() and table() is required.');
  }
  return schema;
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}
