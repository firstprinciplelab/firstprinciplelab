// database/migrations/20260719000400_upgrade_invoice_add.js

import { Schema } from '#rawmongo';

async function ensure(name) {
  if (typeof Schema.ensureCollection === 'function') return Schema.ensureCollection(name);
  try {
    return await Schema.create(name, () => {});
  } catch (error) {
    if (/already exists|NamespaceExists/i.test(String(error?.message || error))) return false;
    throw error;
  }
}

export default class UpgradeInvoiceAdd {
  async up() {
    await ensure('invoices');
    await ensure('invoice_sequences');
    await ensure('invoice_activity_logs');

    await Schema.table('invoice_sequences', (collection) => {
      collection.index(
        { key: 1 },
        { unique: true, name: 'invoice_sequences_key_unique' },
      );
      collection.index(
        { prefix: 1, year: 1 },
        { name: 'invoice_sequences_prefix_year' },
      );
      collection.index(
        { updatedAt: -1 },
        { name: 'invoice_sequences_updated' },
      );
    }, { failFast: true });

    await Schema.table('invoices', (collection) => {
      collection.index(
        { client_request_id: 1 },
        {
          unique: true,
          partialFilterExpression: { client_request_id: { $type: 'string' } },
          name: 'invoices_client_request_id_unique',
        },
      );
      collection.index(
        { source: 1, creation_action: 1, createdAt: -1 },
        { name: 'invoices_creation_timeline' },
      );
      collection.index(
        { created_by: 1, createdAt: -1 },
        { name: 'invoices_creator_timeline' },
      );
      collection.index(
        { sequence_key: 1, issue_date: -1 },
        { name: 'invoices_sequence_timeline', sparse: true },
      );
    }, { failFast: true });
  }

  async down() {
    // Intentionally non-destructive. Invoice numbers and idempotency fields are
    // financial/audit data and must not be removed during rollback.
  }
}
