'use strict';

const COLLECTIONS = Object.freeze([
  'payment_receipts',
  'payment_receipt_deliveries',
  'payment_operation_approvals',
]);

export default class CreatePaymentStudioCollections {
  constructor(Schema = null) {
    this.Schema = Schema;
  }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of COLLECTIONS) await ensureCollection(Schema, name);

    await Schema.table('payment_receipts', (collection) => {
      collection.index({ tenantId: 1, id: 1 }, { unique: true, name: 'payment_receipts_identity' });
      collection.index({ tenantId: 1, number: 1 }, { unique: true, name: 'payment_receipts_number' });
      collection.index({ tenantId: 1, transactionId: 1 }, { unique: true, sparse: true, name: 'payment_receipts_transaction' });
      collection.index({ operationId: 1 }, { sparse: true, name: 'payment_receipts_operation' });
      collection.index({ provider: 1, providerReference: 1 }, { sparse: true, name: 'payment_receipts_provider_reference' });
      collection.index({ tenantId: 1, status: 1, createdAt: -1 }, { name: 'payment_receipts_status_timeline' });
      collection.index({ 'integrity.digest': 1 }, { unique: true, name: 'payment_receipts_integrity' });
      collection.index({ createdAt: -1 }, { name: 'payment_receipts_created' });
    }, { failFast: true });

    await Schema.table('payment_receipt_deliveries', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'payment_receipt_deliveries_identity' });
      collection.index({ receiptId: 1, createdAt: -1 }, { name: 'payment_receipt_deliveries_receipt' });
      collection.index({ receiptId: 1, recipientHash: 1, channel: 1 }, { unique: true, name: 'payment_receipt_deliveries_deduplication' });
      collection.index({ status: 1, nextAttemptAt: 1 }, { name: 'payment_receipt_deliveries_pending' });
      collection.index({ tenantId: 1, createdAt: -1 }, { name: 'payment_receipt_deliveries_tenant_timeline' });
    }, { failFast: true });

    await Schema.table('payment_operation_approvals', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'payment_operation_approvals_identity' });
      collection.index({ digest: 1 }, { name: 'payment_operation_approvals_digest' });
      collection.index({ status: 1, expiresAt: 1 }, { name: 'payment_operation_approvals_status_expiry' });
      collection.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'payment_operation_approvals_ttl' });
      collection.index({ requestedBy: 1, requestedAt: -1 }, { sparse: true, name: 'payment_operation_approvals_requester' });
      collection.index({ approvedBy: 1, approvedAt: -1 }, { sparse: true, name: 'payment_operation_approvals_approver' });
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
    throw new TypeError('RawNode Schema service is required for the Payment Studio migration.');
  }
  return schema;
}

async function ensureCollection(Schema, name) {
  if (typeof Schema.ensureCollection === 'function') return await Schema.ensureCollection(name);
  try { return await Schema.create(name, () => {}); }
  catch (error) {
    if (/already exists|namespace exists|duplicate/i.test(error?.message || '')) return null;
    throw error;
  }
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}
