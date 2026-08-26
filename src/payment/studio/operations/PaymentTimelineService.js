'use strict';

import { clone, redact, safeError } from '../support/index.js';

export class PaymentTimelineService {
  constructor(options = {}) { this.manager = options.manager || null; this.receipts = options.receipts || null; this.limit = options.limit || 1000; }
  setManager(manager) { this.manager = manager; return this; }
  async build(identifier, options = {}) {
    const manager = this.manager; const limit = Math.max(1, Math.min(this.limit, Number(options.limit) || 250)); const transaction = await findTransaction(manager, identifier); const operationId = transaction?.operationId || transaction?.operation_id || identifier; const transactionId = transaction?.id || transaction?.transactionId || identifier;
    const [attempts, ledger, webhooks, outbox, receipts] = await Promise.all([safeCall(() => manager?.reports?.attempts?.({ operationId, transactionId, limit }), []), safeCall(() => manager?.ledger?.entries?.({ operationId, paymentId: transactionId, limit }) || manager?.ledger?.list?.({ operationId, paymentId: transactionId, limit }), []), safeCall(() => manager?.webhookInbox?.list?.({ operationId, transactionId, limit }), []), safeCall(() => manager?.outbox?.list?.({ operationId, transactionId, limit }), []), safeCall(() => this.receipts?.list?.({ filter: { $or: [{ transactionId }, { operationId }] }, limit }), [])]);
    const events = [];
    push(events, 'transaction', transaction, transaction?.createdAt || transaction?.created_at); for (const item of normalizeRows(attempts)) push(events, 'attempt', item, item.createdAt || item.created_at); for (const item of normalizeRows(ledger)) push(events, 'ledger', item, item.createdAt || item.created_at); for (const item of normalizeRows(webhooks)) push(events, 'webhook', item, item.receivedAt || item.received_at || item.createdAt); for (const item of normalizeRows(outbox)) push(events, 'outbox', item, item.createdAt || item.created_at); for (const item of normalizeRows(receipts)) push(events, 'receipt', item.toJSON?.() || item, item.createdAt);
    events.sort((a,b) => Date.parse(a.at || 0) - Date.parse(b.at || 0)); return { ok: true, identifier: String(identifier), transaction: redact(clone(transaction)), count: events.length, timeline: events.slice(-limit) };
  }
}
async function findTransaction(manager, id) { const store = manager?.paymentStore || manager?.store; return await safeCall(async () => { for (const method of ['get','find','findById','findOne']) if (typeof store?.[method] === 'function') { const value = method === 'findOne' ? await store[method]({ $or: [{ id: String(id) }, { operation_id: String(id) }, { operationId: String(id) }, { provider_id: String(id) }] }) : await store[method](String(id)); if (value) return value; } return null; }, null); }
function push(events, kind, value, at) { if (!value) return; events.push({ kind, at: timestamp(at), data: redact(clone(value)) }); }
function timestamp(value) { if (!value) return null; const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toISOString() : null; }
function normalizeRows(value) { if (Array.isArray(value)) return value; if (Array.isArray(value?.items)) return value.items; if (Array.isArray(value?.records)) return value.records; if (Array.isArray(value?.attempts)) return value.attempts; return value ? [value] : []; }
async function safeCall(callback, fallback) { try { const result = await callback(); return result ?? fallback; } catch (error) { return { error: safeError(error), items: [] }; } }
export default PaymentTimelineService;
