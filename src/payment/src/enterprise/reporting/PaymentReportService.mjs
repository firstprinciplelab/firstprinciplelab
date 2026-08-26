'use strict';

export class PaymentReportService {
  constructor(options = {}) {
    this.paymentStore = options.paymentStore;
    this.attemptStore = options.attemptStore || null;
    this.ledger = options.ledger;
    this.webhookInbox = options.webhookInbox;
    this.outbox = options.outbox;
  }

  async summary(options = {}) {
    const records = await this.paymentStore.list({ ...options, limit: options.limit || 100_000 });
    const totals = {
      operations: records.length,
      succeeded: 0,
      failed: 0,
      ambiguous: 0,
      amountByCurrency: Object.create(null),
      byProvider: Object.create(null),
      byOperation: Object.create(null),
      byStatus: Object.create(null),
    };

    for (const record of records) {
      if (record.success) totals.succeeded++;
      else totals.failed++;
      if (record.error?.ambiguous === true) totals.ambiguous++;
      const provider = record.provider || 'unknown';
      const operation = record.operation || 'unknown';
      const status = record.status || 'unknown';
      totals.byProvider[provider] = (totals.byProvider[provider] || 0) + 1;
      totals.byOperation[operation] = (totals.byOperation[operation] || 0) + 1;
      totals.byStatus[status] = (totals.byStatus[status] || 0) + 1;
      const amount = record.amountMinor ?? record.amount;
      if (record.success && Number.isSafeInteger(amount) && record.currency) {
        const currency = String(record.currency).toUpperCase();
        totals.amountByCurrency[currency] = (totals.amountByCurrency[currency] || 0) + amount;
      }
    }

    return totals;
  }

  async ledgerIntegrity(options = {}) { return this.ledger.verify(options); }
  async payments(options = {}) { return this.paymentStore.list(options); }
  async attempts(options = {}) { return this.attemptStore?.list?.(options) || []; }
  async webhooks(options = {}) { return this.webhookInbox?.list?.(options) || []; }
  async pendingOutbox(limit = 100) { return this.outbox?.pending?.(limit) || []; }

  snapshot() {
    return {
      paymentStore: this.paymentStore?.snapshot?.() || null,
      attemptStore: this.attemptStore?.snapshot?.() || null,
      ledger: this.ledger?.snapshot?.() || null,
      webhookInbox: this.webhookInbox?.snapshot?.() || null,
      outbox: this.outbox?.snapshot?.() || null,
    };
  }
}

export default PaymentReportService;
