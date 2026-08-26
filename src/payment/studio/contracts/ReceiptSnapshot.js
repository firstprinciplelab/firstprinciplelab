'use strict';

import { PaymentReceiptInvalidError } from '../errors/PaymentStudioError.js';
import {
  clone,
  normalizeCurrency,
  normalizeMinorAmount,
  stableStringify,
} from '../support/index.js';

const MAX_LINE_ITEMS = 10_000;
const MAX_TIMELINE_ITEMS = 1_000;
const MAX_TEXT = 2_000;

export class ReceiptSnapshot {
  constructor(input = {}) {
    const schemaVersion = positiveInteger(input.schemaVersion ?? 1, 'schemaVersion');
    const id = requiredText(input.id, 'id', 256);
    const number = requiredText(input.number, 'number', 256);
    const type = requiredText(input.type || 'payment', 'type', 64);
    const amount = money(input.amount ?? 0, 'amount');
    const refundedAmount = money(input.refundedAmount ?? 0, 'refundedAmount');
    if (refundedAmount > amount) invalid('refundedAmount cannot exceed amount.', {
      amount,
      refundedAmount,
    });

    const currency = normalizeCurrency(input.currency || 'USD');
    const createdAt = date(input.createdAt || Date.now(), 'createdAt');
    const paidAt = input.paidAt == null ? null : date(input.paidAt, 'paidAt');
    const lineItems = list(input.lineItems, MAX_LINE_ITEMS, 'lineItems')
      .map((item, index) => normalizeLineItem(item, index));
    const timeline = list(input.timeline, MAX_TIMELINE_ITEMS, 'timeline')
      .map((entry, index) => normalizeTimelineEntry(entry, index));
    const totals = normalizeTotals(input.totals || {}, amount, refundedAmount);

    this.schemaVersion = schemaVersion;
    this.id = id;
    this.number = number;
    this.type = type;
    this.transactionId = optionalText(input.transactionId, 512);
    this.operationId = optionalText(input.operationId, 512);
    this.provider = optionalText(input.provider, 128);
    this.providerReference = optionalText(input.providerReference, 512);
    this.tenantId = optionalText(input.tenantId, 512);
    this.status = requiredText(input.status || 'unknown', 'status', 128);
    this.amount = amount;
    this.currency = currency;
    this.refundedAmount = refundedAmount;
    this.merchant = frozenObject(input.merchant || {}, 'merchant');
    this.customer = frozenObject(input.customer || {}, 'customer');
    this.paymentMethod = frozenObject(input.paymentMethod || {}, 'paymentMethod');
    this.lineItems = Object.freeze(lineItems);
    this.totals = frozenObject(totals, 'totals');
    this.timeline = Object.freeze(timeline);
    this.metadata = frozenObject(input.metadata || {}, 'metadata');
    this.locale = requiredText(input.locale || 'en', 'locale', 64);
    this.createdAt = createdAt;
    this.paidAt = paidAt;
    this.integrity = input.integrity == null
      ? null
      : frozenObject(input.integrity, 'integrity');

    // Prove at construction time that the public snapshot is deterministic and
    // serializable. This rejects getters, cycles, BigInt values, and functions
    // before a receipt reaches persistence, rendering, or integrity verification.
    stableStringify(this);
    Object.freeze(this);
  }

  static create(value) {
    return value instanceof ReceiptSnapshot ? value : new ReceiptSnapshot(value);
  }

  toJSON() {
    return clone(this, { circular: 'throw' });
  }
}

function normalizeLineItem(input, index) {
  const item = frozenObject(input || {}, `lineItems[${index}]`);
  const quantity = positiveInteger(item.quantity ?? 1, `lineItems[${index}].quantity`);
  const unitAmount = money(item.unitAmount ?? item.unit_amount ?? item.amount ?? 0, `lineItems[${index}].unitAmount`);
  const computed = unitAmount * quantity;
  if (!Number.isSafeInteger(computed)) invalid(`lineItems[${index}] total exceeds safe integer limits.`);
  const total = money(item.total ?? computed, `lineItems[${index}].total`);
  if (total !== computed) {
    invalid(`lineItems[${index}].total must equal unitAmount × quantity.`, {
      unitAmount,
      quantity,
      total,
      expected: computed,
    });
  }
  return deepFreeze({
    ...item,
    id: optionalText(item.id, 256) || String(index + 1),
    description: requiredText(item.description || item.name || 'Item', `lineItems[${index}].description`, MAX_TEXT),
    quantity,
    unitAmount,
    total,
  });
}

function normalizeTimelineEntry(input, index) {
  const entry = frozenObject(input || {}, `timeline[${index}]`);
  return deepFreeze({
    ...entry,
    type: requiredText(entry.type || entry.event || 'event', `timeline[${index}].type`, 256),
    at: date(entry.at || entry.createdAt || Date.now(), `timeline[${index}].at`),
  });
}

function normalizeTotals(input, amount, refundedAmount) {
  const source = frozenObject(input || {}, 'totals');
  const subtotal = money(source.subtotal ?? amount, 'totals.subtotal');
  const tax = money(source.tax ?? 0, 'totals.tax');
  const discount = money(source.discount ?? 0, 'totals.discount');
  const fee = money(source.fee ?? 0, 'totals.fee');
  const total = money(source.total ?? amount, 'totals.total');
  const refunded = money(source.refunded ?? refundedAmount, 'totals.refunded');
  const net = money(source.net ?? (total - refunded), 'totals.net');
  if (total !== amount) invalid('totals.total must equal receipt amount.', { amount, total });
  if (refunded !== refundedAmount) {
    invalid('totals.refunded must equal refundedAmount.', { refundedAmount, refunded });
  }
  if (net !== total - refunded) invalid('totals.net must equal total - refunded.', { net, expected: total - refunded });
  return { ...source, subtotal, tax, discount, fee, total, refunded, net };
}

function money(value, field) {
  try {
    return normalizeMinorAmount(value);
  } catch (cause) {
    invalid(`${field} must be a non-negative safe integer in minor units.`, { field, value }, cause);
  }
}

function positiveInteger(value, field) {
  const normalized = Number(value);
  if (!Number.isSafeInteger(normalized) || normalized <= 0) {
    invalid(`${field} must be a positive safe integer.`, { field, value });
  }
  return normalized;
}

function requiredText(value, field, maximum) {
  const normalized = String(value ?? '').trim();
  if (!normalized) invalid(`${field} is required.`, { field });
  if (Buffer.byteLength(normalized) > maximum) {
    invalid(`${field} exceeds ${maximum} bytes.`, { field, maximum });
  }
  return normalized;
}

function optionalText(value, maximum) {
  if (value == null || value === '') return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  if (Buffer.byteLength(normalized) > maximum) invalid(`Receipt text exceeds ${maximum} bytes.`, { maximum });
  return normalized;
}

function date(value, field) {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) invalid(`${field} must be a valid date.`, { field, value });
  return parsed.toISOString();
}

function list(value, maximum, field) {
  if (!Array.isArray(value || [])) invalid(`${field} must be an array.`, { field });
  if ((value || []).length > maximum) invalid(`${field} exceeds ${maximum} entries.`, { field, maximum });
  return value || [];
}

function frozenObject(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    invalid(`${field} must be an object.`, { field });
  }
  return deepFreeze(clone(value, { circular: 'throw' }));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const item of Object.values(value)) deepFreeze(item);
  return value;
}

function invalid(message, details = null, cause = null) {
  throw new PaymentReceiptInvalidError(message, { details, cause });
}

export default ReceiptSnapshot;
