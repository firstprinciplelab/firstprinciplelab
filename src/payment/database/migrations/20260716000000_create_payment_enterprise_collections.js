'use strict';

const COLLECTIONS = Object.freeze([
  'payment_transactions',
  'payment_attempts',
  'payment_ledger',
  'payment_webhook_inbox',
  'payment_outbox',
  'payment_idempotency',
  'payment_reconciliation',
]);

/**
 * RawNode Payment enterprise persistence indexes.
 *
 * The migration accepts an injected Schema implementation, but also resolves
 * the framework Schema facade lazily when copied into a RawNode application.
 * No framework import is performed at module evaluation time, which keeps the
 * standalone payment package installable and testable on its own.
 */
export default class CreatePaymentEnterpriseCollections {
  constructor(schema = null) {
    this.schema = schema;
  }

  async up() {
    const Schema = await resolveSchema(this.schema);
    for (const name of COLLECTIONS) await ensureCollection(Schema, name);

    await Schema.table('payment_transactions', (collection) => {
      collection.index(
        { tenant_id: 1, id: 1 },
        { unique: true, name: 'payment_transactions_identity' },
      );
      collection.index(
        { tenant_id: 1, provider: 1, provider_id: 1 },
        { name: 'payment_transactions_provider_lookup', sparse: true },
      );
      collection.index(
        { tenant_id: 1, status: 1, created_at: -1 },
        { name: 'payment_transactions_status_timeline' },
      );
      collection.index(
        { tenant_id: 1, currency: 1, created_at: -1 },
        { name: 'payment_transactions_currency_timeline' },
      );
      collection.index({ request_id: 1 }, { name: 'payment_transactions_request', sparse: true });
      collection.index({ operation_id: 1 }, { name: 'payment_transactions_operation', unique: true });
      collection.index({ idempotency_key_hash: 1 }, { name: 'payment_transactions_idempotency', sparse: true });
    }, { failFast: true });

    await Schema.table('payment_attempts', (collection) => {
      collection.index(
        { tenant_id: 1, id: 1 },
        { unique: true, name: 'payment_attempts_identity' },
      );
      collection.index(
        { operation_id: 1, attempt: 1 },
        { unique: true, name: 'payment_attempts_operation_attempt' },
      );
      collection.index(
        { transaction_id: 1, created_at: 1 },
        { name: 'payment_attempts_transaction' },
      );
      collection.index(
        { provider: 1, status: 1, created_at: -1 },
        { name: 'payment_attempts_provider_status' },
      );
      collection.index(
        { idempotency_key_hash: 1 },
        { name: 'payment_attempts_idempotency', sparse: true },
      );
      collection.index(
        { provider_request_id: 1 },
        { name: 'payment_attempts_provider_request', sparse: true },
      );
    }, { failFast: true });

    await Schema.table('payment_ledger', (collection) => {
      collection.index(
        { tenant_id: 1, sequence: 1 },
        { unique: true, name: 'payment_ledger_sequence' },
      );
      collection.index(
        { operation_id: 1, sequence: 1 },
        { name: 'payment_ledger_operation' },
      );
      collection.index(
        { payment_id: 1, sequence: 1 },
        { name: 'payment_ledger_payment' },
      );
      collection.index({ hash: 1 }, { unique: true, name: 'payment_ledger_hash' });
      collection.index({ created_at: 1 }, { name: 'payment_ledger_timeline' });
    }, { failFast: true });

    await Schema.table('payment_webhook_inbox', (collection) => {
      collection.index({ key: 1 }, { unique: true, name: 'payment_webhook_unique_event' });
      collection.index(
        { provider: 1, status: 1, received_at: 1 },
        { name: 'payment_webhook_processing' },
      );
      collection.index(
        { tenant_id: 1, event_type: 1, received_at: -1 },
        { name: 'payment_webhook_tenant_type' },
      );
      collection.index(
        { status: 1, next_attempt_at: 1 },
        { name: 'payment_webhook_retry' },
      );
      collection.index(
        { status: 1, processing_lease_expires_at: 1 },
        { name: 'payment_webhook_processing_lease' },
      );
    }, { failFast: true });

    await Schema.table('payment_outbox', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'payment_outbox_identity' });
      collection.index(
        { status: 1, next_attempt_at: 1, created_at: 1 },
        { name: 'payment_outbox_pending' },
      );
      collection.index(
        { status: 1, dispatch_lease_expires_at: 1 },
        { name: 'payment_outbox_dispatch_lease' },
      );
      collection.index(
        { tenant_id: 1, event: 1, created_at: -1 },
        { name: 'payment_outbox_tenant_event' },
      );
      collection.index(
        { operation_id: 1, event: 1 },
        { name: 'payment_outbox_operation_event' },
      );
    }, { failFast: true });

    await Schema.table('payment_idempotency', (collection) => {
      collection.index({ key: 1 }, { unique: true, name: 'payment_idempotency_key' });
      collection.index(
        { expires_at: 1 },
        { expireAfterSeconds: 0, name: 'payment_idempotency_ttl' },
      );
      collection.index(
        { status: 1, updated_at: 1 },
        { name: 'payment_idempotency_status' },
      );
      collection.index(
        { owner: 1, updated_at: 1 },
        { name: 'payment_idempotency_owner', sparse: true },
      );
    }, { failFast: true });

    await Schema.table('payment_reconciliation', (collection) => {
      collection.index(
        { tenant_id: 1, provider: 1, provider_id: 1 },
        { unique: true, name: 'payment_reconciliation_provider_item' },
      );
      collection.index(
        { status: 1, next_attempt_at: 1 },
        { name: 'payment_reconciliation_pending' },
      );
      collection.index({ created_at: -1 }, { name: 'payment_reconciliation_timeline' });
    }, { failFast: true });
  }

  async down() {
    const Schema = await resolveSchema(this.schema);
    for (const name of [...COLLECTIONS].reverse()) {
      if (typeof Schema.dropIfExists === 'function') await Schema.dropIfExists(name);
      else await Schema.drop(name);
    }
  }
}

async function ensureCollection(Schema, name) {
  if (typeof Schema.ensureCollection === 'function') return Schema.ensureCollection(name);
  try { return await Schema.create(name, () => {}); }
  catch (error) {
    if (/already exists|namespace exists|duplicate/i.test(error?.message || '')) return null;
    throw error;
  }
}

async function resolveSchema(explicit) {
  if (explicit?.table && (explicit.ensureCollection || explicit.create)) return explicit;

  const globalSchema = globalThis.Schema
    || globalThis.app?.resolve?.('schema')
    || globalThis.app?.resolve?.('database.schema')
    || globalThis.app?.container?.resolve?.('schema');
  if (globalSchema?.table && (globalSchema.ensureCollection || globalSchema.create)) return globalSchema;

  const candidates = ['rawnode', '#database', '#database/schema'];
  for (const specifier of candidates) {
    try {
      const module = await import(specifier);
      const Schema = module.Schema || module.default?.Schema || module.default;
      if (Schema?.table && (Schema.ensureCollection || Schema.create)) return Schema;
    } catch {}
  }

  throw new Error(
    'RawNode Payment migration requires a Schema facade. Inject it in the migration constructor or run the migration inside a bootstrapped RawNode application.',
  );
}
