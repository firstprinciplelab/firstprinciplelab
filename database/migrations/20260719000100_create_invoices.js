// database/migrations/20260719000100_create_invoices.js

import { Schema } from '#rawmongo';

async function ensureCollection(name) {
  if (typeof Schema.ensureCollection === 'function') {
    return Schema.ensureCollection(name);
  }

  try {
    return await Schema.create(name, () => {});
  } catch (error) {
    if (/already exists|NamespaceExists/i.test(String(error?.message || error))) return false;
    throw error;
  }
}

export default class CreateInvoices {
  async up() {
    await ensureCollection('invoices');

    await Schema.table('invoices', (collection) => {
      collection.index(
        { invoice_number: 1 },
        { name: 'invoices_number_unique', unique: true },
      );

      collection.index(
        { order_id: 1 },
        { name: 'invoices_order_unique', unique: true, sparse: true },
      );

      collection.index(
        { archived_at: 1, issue_date: -1 },
        { name: 'invoices_active_issue_date' },
      );

      collection.index(
        { archived_at: 1, status: 1, issue_date: -1 },
        { name: 'invoices_status_issue_date' },
      );

      collection.index(
        { archived_at: 1, payment_status: 1, issue_date: -1 },
        { name: 'invoices_payment_issue_date' },
      );

      collection.index(
        { archived_at: 1, due_date: 1, balance_due: 1 },
        { name: 'invoices_due_balance' },
      );

      collection.index(
        { client_key: 1, issue_date: -1 },
        { name: 'invoices_client_timeline' },
      );

      collection.index(
        { client_name: 1, issue_date: -1 },
        { name: 'invoices_client_name' },
      );

      collection.index(
        { order_number: 1 },
        { name: 'invoices_order_number', sparse: true },
      );

      collection.index(
        { created_by: 1, createdAt: -1 },
        { name: 'invoices_creator_timeline' },
      );
    }, { failFast: true });
  }

  async down() {
    if (typeof Schema.dropIfExists === 'function') {
      await Schema.dropIfExists('invoices');
      return;
    }
    await Schema.drop('invoices').catch(() => {});
  }
}
