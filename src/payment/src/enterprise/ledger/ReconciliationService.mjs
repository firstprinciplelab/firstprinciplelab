'use strict';

import { canonicalOperation } from '../operations/OperationCatalog.mjs';

export class ReconciliationService {
  constructor(options = {}) {
    this.paymentStore = options.paymentStore;
    this.providers = options.providers;
    this.ledger = options.ledger || null;
    this.events = options.events || null;
    this.logger = options.logger || null;
  }

  async reconcile(query = {}, options = {}) {
    const records = await this.paymentStore.list({ ...query, limit: options.limit || query.limit || 10_000 });
    const mismatches = [];
    let checked = 0;
    let skipped = 0;

    for (const record of records) {
      if (!record.provider || !record.providerId) { skipped++; continue; }
      const provider = this.providers.get(record.provider);
      if (!provider.supports?.('payments.retrieve')) { skipped++; continue; }
      checked++;
      try {
        const envelope = await provider.execute('payments.retrieve', record.providerId, {
          tenantId: record.tenantId,
          providerAccount: record.providerAccount,
          timeoutMs: options.timeoutMs,
          signal: options.signal,
        });
        const raw = envelope?.raw ?? envelope;
        const normalized = provider.normalize?.(raw, 'payments.retrieve') || raw || {};
        compareRecord(record, normalized, mismatches);
      } catch (error) {
        mismatches.push({
          operationId: record.operationId,
          providerId: record.providerId,
          reason: 'remote_lookup_failed',
          code: error?.code || null,
          message: error?.message || String(error),
        });
      }
    }

    if (mismatches.length) {
      await this.events?.publish?.('payment:reconciliation:mismatch', { query, mismatches }, { tenantId: query.tenantId || null });
      await this.ledger?.append?.({
        tenantId: query.tenantId || null,
        operation: canonicalOperation('payments.retrieve'),
        type: 'reconciliation',
        status: 'mismatch',
        outcome: 'failure',
        metadata: { checked, skipped, mismatches: mismatches.length },
      });
    }

    return { ok: mismatches.length === 0, checked, skipped, mismatches };
  }
}

function compareRecord(local, remote, output) {
  const remoteStatus = String(remote.status || '').toLowerCase();
  const localStatus = String(local.status || '').toLowerCase();
  if (remoteStatus && localStatus && remoteStatus !== localStatus) {
    output.push({ operationId: local.operationId, providerId: local.providerId, reason: 'status_mismatch', local: localStatus, remote: remoteStatus });
  }
  const remoteAmount = Number(remote.amount ?? remote.amountMinor);
  const localAmount = Number(local.amount ?? local.amountMinor);
  if (Number.isSafeInteger(remoteAmount) && Number.isSafeInteger(localAmount) && remoteAmount !== localAmount) {
    output.push({ operationId: local.operationId, providerId: local.providerId, reason: 'amount_mismatch', local: localAmount, remote: remoteAmount });
  }
  const remoteCurrency = remote.currency ? String(remote.currency).toUpperCase() : null;
  const localCurrency = local.currency ? String(local.currency).toUpperCase() : null;
  if (remoteCurrency && localCurrency && remoteCurrency !== localCurrency) {
    output.push({ operationId: local.operationId, providerId: local.providerId, reason: 'currency_mismatch', local: localCurrency, remote: remoteCurrency });
  }
}

export default ReconciliationService;
