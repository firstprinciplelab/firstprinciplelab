// database/migrations/20260719000300_upgrade_invoice_edit.js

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

export default class UpgradeInvoiceEdit {
  async up() {
    await ensure('invoices');
    await ensure('invoice_activity_logs');

    await Schema.table('invoices', (collection) => {
      collection.index(
        { archived_at: 1, last_edited_at: -1 },
        { name: 'invoices_last_edited_timeline', sparse: true },
      );
      collection.index(
        { source: 1, status: 1, version: 1 },
        { name: 'invoices_source_status_version' },
      );
      collection.index(
        { client_email: 1, issue_date: -1 },
        { name: 'invoices_client_email_timeline', sparse: true },
      );
      collection.index(
        { last_edited_by: 1, last_edited_at: -1 },
        { name: 'invoices_editor_timeline', sparse: true },
      );
    }, { failFast: true });
  }

  async down() {
    // No collection is dropped. This migration adds optional fields and indexes
    // to existing financial records and is intentionally non-destructive.
  }
}
