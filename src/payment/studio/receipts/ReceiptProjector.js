'use strict';

import ReceiptSnapshot from '../contracts/ReceiptSnapshot.js';
import ReceiptIntegrity from './ReceiptIntegrity.js';
import ReceiptNumberGenerator from './ReceiptNumberGenerator.js';
import {
  clone,
  formatMoney,
  maskEmail,
  maskProviderReference,
  normalizeCurrency,
  normalizeMinorAmount,
  randomId,
  redact,
} from '../support/index.js';

export class ReceiptProjector {
  constructor(options = {}) {
    this.integrity = options.integrity || new ReceiptIntegrity(options.integrityOptions || {});
    this.numbers = options.numbers || new ReceiptNumberGenerator(options.numbering || {});
    this.merchant = options.merchant || {};
  }

  async project(result, options = {}) {
    const source = result?.transaction || result?.payment || result?.result || result || {};
    const amount = normalizeMinorAmount(first(
      source.amount,
      source.amountMinor,
      source.money?.amount,
      options.amount,
      0,
    ));
    const currency = normalizeCurrency(first(
      source.currency,
      source.money?.currency,
      options.currency,
      'USD',
    ));
    const refundedAmount = normalizeMinorAmount(first(
      source.refundedAmount,
      source.amountRefunded,
      options.refundedAmount,
      0,
    ));
    if (refundedAmount > amount) {
      throw new TypeError('Receipt refunded amount cannot exceed the payment amount.');
    }

    const id = String(options.id || randomId('rcpt'));
    const number = String(options.number || await this.numbers.next({ result: source, options }));
    const paymentMethod = sanitizeMethod(first(
      source.paymentMethod,
      source.payment_method,
      source.method,
      options.paymentMethod,
      {},
    ));
    const customer = sanitizeCustomer(first(source.customer, options.customer, {}));
    const lineItems = sanitizeLineItems(first(
      options.lineItems,
      source.lineItems,
      source.items,
      [],
    ), currency);

    const base = {
      schemaVersion: 1,
      id,
      number,
      type: options.type || (refundedAmount > 0 ? 'refund' : 'payment'),
      transactionId: first(source.id, source.transactionId, source.paymentId, options.transactionId, null),
      operationId: first(source.operationId, source.operation_id, options.operationId, null),
      provider: first(source.provider, options.provider, null),
      providerReference: maskProviderReference(first(
        source.providerId,
        source.provider_id,
        source.providerReference,
        options.providerReference,
        null,
      )),
      tenantId: first(source.tenantId, source.tenant_id, options.tenantId, null),
      status: String(first(source.status, options.status, 'succeeded')),
      amount,
      currency,
      refundedAmount,
      merchant: clone({ ...this.merchant, ...(options.merchant || {}) }, { circular: 'throw' }),
      customer,
      paymentMethod,
      lineItems,
      totals: normalizeTotals(options.totals || source.totals || {}, amount, refundedAmount, currency),
      timeline: sanitizeTimeline(options.timeline || source.timeline || [], source),
      metadata: redact(clone(options.metadata || source.receiptMetadata || {}, { circular: 'throw' })),
      locale: options.locale || 'en',
      createdAt: options.createdAt || new Date().toISOString(),
      paidAt: first(source.paidAt, source.capturedAt, source.createdAt, options.paidAt, null),
      integrity: null,
    };

    const integrity = this.integrity.sign(base);
    return new ReceiptSnapshot({ ...base, integrity });
  }
}

function first(...values) {
  const matched = values.find((value) => value !== undefined && value !== null);
  if (matched !== undefined) return matched;
  return values.at(-1) === null ? null : undefined;
}

function sanitizeMethod(method = {}) {
  return {
    type: method.type || method.paymentMethodType || null,
    brand: method.brand || method.card?.brand || null,
    last4: method.last4 || method.card?.last4 || null,
    expMonth: method.expMonth || method.card?.exp_month || null,
    expYear: method.expYear || method.card?.exp_year || null,
    wallet: method.wallet?.type || method.wallet || null,
    bank: method.bankName || method.bank || null,
  };
}

function sanitizeCustomer(customer = {}) {
  return {
    id: customer.id || null,
    name: customer.name || customer.fullName || null,
    email: customer.email ? maskEmail(customer.email) : null,
    address: customer.address ? {
      city: customer.address.city || null,
      region: customer.address.region || customer.address.state || null,
      country: customer.address.country || null,
      postalCode: customer.address.postalCode || customer.address.postal_code || null,
    } : null,
  };
}

function sanitizeLineItems(items, currency) {
  return (Array.isArray(items) ? items : []).slice(0, 10_000).map((item, index) => {
    const quantity = Number(item.quantity ?? 1);
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 1_000_000) {
      throw new TypeError(`Receipt line item ${index + 1} has an invalid quantity.`);
    }
    const unitAmount = normalizeMinorAmount(item.unitAmount ?? item.unit_amount ?? item.amount ?? 0);
    const computed = unitAmount * quantity;
    if (!Number.isSafeInteger(computed)) {
      throw new TypeError(`Receipt line item ${index + 1} total exceeds safe integer limits.`);
    }
    const total = normalizeMinorAmount(item.total ?? computed);
    return {
      id: item.id || String(index + 1),
      description: String(item.description || item.name || 'Item').slice(0, 2_000),
      quantity,
      unitAmount,
      total,
      displayUnitAmount: formatMoney(unitAmount, currency),
      displayTotal: formatMoney(total, currency),
    };
  });
}

function normalizeTotals(input, total, refunded, currency) {
  const subtotal = normalizeMinorAmount(input.subtotal ?? total);
  const tax = normalizeMinorAmount(input.tax ?? 0);
  const discount = normalizeMinorAmount(input.discount ?? 0);
  const fee = normalizeMinorAmount(input.fee ?? 0);
  const net = total - refunded;
  return {
    subtotal,
    tax,
    discount,
    fee,
    total,
    refunded,
    net,
    display: {
      subtotal: formatMoney(subtotal, currency),
      tax: formatMoney(tax, currency),
      discount: formatMoney(discount, currency),
      fee: formatMoney(fee, currency),
      total: formatMoney(total, currency),
      refunded: formatMoney(refunded, currency),
      net: formatMoney(net, currency),
    },
  };
}

function sanitizeTimeline(timeline, source) {
  const values = Array.isArray(timeline) ? [...timeline] : [];
  if (!values.length) {
    values.push({
      type: source.status || 'payment.recorded',
      at: source.updatedAt || source.createdAt || new Date().toISOString(),
    });
  }
  return values.slice(0, 1_000).map((entry) => {
    const timestamp = new Date(entry.at || entry.createdAt || Date.now());
    if (!Number.isFinite(timestamp.getTime())) throw new TypeError('Receipt timeline contains an invalid date.');
    return {
      type: String(entry.type || entry.event || 'event'),
      status: entry.status || null,
      at: timestamp.toISOString(),
      details: redact(clone(entry.details || {}, { circular: 'throw' })),
    };
  });
}

export default ReceiptProjector;
