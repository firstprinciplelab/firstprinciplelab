// app/Services/Invoice/InvoiceEditService.js

import crypto from 'node:crypto';
import { ObjectId } from '#rawmongo';
import { Invoice } from '#models/Invoice.js';
import { Product } from '#models/Product.js';
import { User } from '#models/User.js';
import InvoiceActivityLog from '#models/InvoiceActivityLog.js';
import InvoiceService, { formatMoney } from '#app/Services/Invoice/InvoiceService.js';
import InvoicePreviewService from '#app/Services/Invoice/InvoicePreviewService.js';

const CURRENCIES = new Set([
  'RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CDF', 'ZAR', 'AED', 'CAD', 'AUD', 'JPY',
]);
const ALLOWED_STATUSES = new Set(['draft', 'issued', 'sent', 'viewed', 'overdue', 'void', 'cancelled']);
const PAYMENT_DERIVED_STATUSES = new Set(['partial', 'paid']);
const TERMINAL_STATUSES = new Set(['void', 'cancelled']);
const MAX_LINES = Math.max(1, Math.min(500, Number(process.env.INVOICE_EDIT_MAX_LINES || 100)));
const PRODUCT_LIMIT = Math.max(25, Math.min(1000, Number(process.env.INVOICE_EDIT_PRODUCT_LIMIT || 300)));
const CUSTOMER_LIMIT = Math.max(25, Math.min(1000, Number(process.env.INVOICE_EDIT_CUSTOMER_LIMIT || 250)));
const ALLOW_AFTER_ISSUE = process.env.INVOICE_ALLOW_FINANCIAL_EDITS_AFTER_ISSUE === 'true';
const ALLOW_ORDER_FINANCIAL_EDIT = process.env.INVOICE_ALLOW_ORDER_FINANCIAL_EDIT === 'true';
const REQUIRE_REVISION_REASON = process.env.INVOICE_REQUIRE_REVISION_REASON !== 'false';

function clean(value, max = 500) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

function lower(value) {
  return clean(value).toLowerCase();
}

function number(value, fallback = 0) {
  const out = Number(value);
  return Number.isFinite(out) ? out : fallback;
}

function bool(value, fallback = false) {
  if (value === true || value === false) return value;
  const text = lower(value);
  if (['1', 'true', 'yes', 'on'].includes(text)) return true;
  if (['0', 'false', 'no', 'off'].includes(text)) return false;
  return fallback;
}

function asDate(value, fallback = null) {
  if (!value) return fallback;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? fallback : value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

function idOf(input) {
  if (input == null) return '';
  if (typeof input === 'string') return input;
  try {
    if (typeof input?.toHexString === 'function') return input.toHexString();
  } catch {}
  if (typeof input?.get === 'function') return idOf(input.get('_id') ?? input.get('id'));
  return idOf(input?._id ?? input?.id ?? String(input));
}

function value(model, key, fallback = undefined) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const out = model.get(key);
    return out === undefined ? fallback : out;
  }
  return model[key] === undefined ? fallback : model[key];
}

function plain(model) {
  if (!model) return {};
  if (typeof model.toJSON === 'function') return model.toJSON();
  if (typeof model.toObject === 'function') return model.toObject();
  return { ...model };
}

function objectId(input) {
  if (!input) return null;
  if (input?._bsontype === 'ObjectId') return input;
  const id = idOf(input);
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

function safeEmail(value) {
  const email = clean(value, 190).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

function safePhone(value) {
  return clean(value, 40).replace(/[^+0-9().\-\s]/g, '').replace(/\s+/g, ' ');
}

function httpError(statusCode, message, code = 'INVOICE_EDIT_FAILED', details = null) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  error.details = details;
  return error;
}

function requestMeta(req) {
  const header = (name) => req?.header?.(name) || req?.headers?.[String(name).toLowerCase()] || '';
  return {
    request_id: clean(req?.requestId || req?.id || header('x-request-id'), 160),
    ip: clean(header('x-forwarded-for').split(',')[0] || req?.ip || req?.socket?.remoteAddress, 128),
    user_agent: clean(header('user-agent'), 500),
  };
}

function statusLabel(value) {
  return clean(value).replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function clientKey({ email, phone, name }) {
  if (email) return `email:${email}`;
  if (phone) return `phone:${phone.replace(/\s+/g, '')}`;
  if (name) return `name:${lower(name)}`;
  return 'walk-in';
}

function normalizeAddress(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  return {
    line1: clean(source.line1 || source.address || source.street, 240),
    line2: clean(source.line2, 240),
    city: clean(source.city, 120),
    state: clean(source.state || source.province, 120),
    postal_code: clean(source.postal_code || source.postcode || source.zip, 40),
    country: clean(source.country || 'Rwanda', 120),
  };
}

function changedFields(before = {}, after = {}) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  const changed = [];
  for (const key of keys) {
    if (['updatedAt', 'version', 'displayTotal', 'displayBalance', 'effectiveStatus'].includes(key)) continue;
    let left = '';
    let right = '';
    try { left = JSON.stringify(before?.[key]); } catch { left = String(before?.[key]); }
    try { right = JSON.stringify(after?.[key]); } catch { right = String(after?.[key]); }
    if (left !== right) changed.push(key);
  }
  return changed;
}

function requestedStatus(payload, current) {
  const next = lower(payload.status || payload.save_mode);
  if (next === 'save_draft') return 'draft';
  if (next === 'save_issue' || next === 'issue') return 'issued';
  return ALLOWED_STATUSES.has(next) ? next : current;
}


function allowedTransitions(current, { orderLinked = false, terminal = false } = {}) {
  if (terminal || orderLinked) return [current];
  const map = {
    draft: ['draft', 'issued', 'cancelled'],
    issued: ['draft', 'issued', 'sent', 'cancelled', 'void'],
    sent: ['sent', 'viewed', 'overdue', 'cancelled', 'void'],
    viewed: ['viewed', 'overdue', 'cancelled', 'void'],
    overdue: ['overdue', 'sent', 'viewed', 'cancelled', 'void'],
    partial: ['partial', 'void'],
    paid: ['paid', 'void'],
    void: ['void'],
    cancelled: ['cancelled'],
  };
  return map[current] || [current];
}

function policyFor(invoice) {
  const doc = plain(invoice);
  const status = lower(doc.status || 'draft');
  const source = lower(doc.source || 'manual');
  const orderLinked = source === 'order' || Boolean(doc.order_id);
  const terminal = TERMINAL_STATUSES.has(status);
  const hasPayments = number(doc.amount_paid, 0) > 0 || number(doc.payment_count, 0) > 0;
  const delivered = number(doc.sent_count, 0) > 0 || ['sent', 'delivered'].includes(lower(doc.delivery_status));
  const afterIssue = !['draft', 'issued'].includes(status) || delivered;

  let lockReason = '';
  if (terminal) lockReason = `This invoice is ${status} and is read-only.`;
  else if (orderLinked && !ALLOW_ORDER_FINANCIAL_EDIT) lockReason = 'Financial fields are locked because this invoice is synchronized from a POS order.';
  else if (hasPayments) lockReason = 'Financial fields are locked because payments have already been recorded.';
  else if (afterIssue && !ALLOW_AFTER_ISSUE) lockReason = 'Financial fields are locked after the invoice has been sent, viewed, or finalized.';

  const canEditBase = !terminal && !doc.archived_at;
  const canEditFinancials = canEditBase && !lockReason;
  const canEditCustomer = canEditBase && !orderLinked;
  const canEditIssueDate = canEditBase && !orderLinked && !delivered;
  const canEditDueDate = canEditBase;
  const canEditStatus = canEditBase && !orderLinked && !PAYMENT_DERIVED_STATUSES.has(status);
  const requiresRevisionReason = REQUIRE_REVISION_REASON && (
    delivered || status !== 'draft' || orderLinked || hasPayments
  );

  return {
    can_edit: canEditBase,
    can_edit_customer: canEditCustomer,
    can_edit_financials: canEditFinancials,
    can_edit_issue_date: canEditIssueDate,
    can_edit_due_date: canEditDueDate,
    can_edit_status: canEditStatus,
    can_edit_notes: canEditBase,
    can_edit_terms: canEditBase,
    order_linked: orderLinked,
    has_payments: hasPayments,
    delivered,
    terminal,
    lock_reason: lockReason,
    requires_revision_reason: requiresRevisionReason,
    financial_override_available: (!orderLinked || ALLOW_ORDER_FINANCIAL_EDIT) && ALLOW_AFTER_ISSUE,
    allowed_statuses: allowedTransitions(status, { orderLinked, terminal }),
  };
}

async function hydrateLines(rawLines, currency) {
  const input = Array.isArray(rawLines) ? rawLines.slice(0, MAX_LINES) : [];
  if (!input.length) throw httpError(422, 'Add at least one invoice item.', 'INVOICE_LINES_REQUIRED');

  const productIds = [...new Set(input.map((line) => idOf(line?.product_id)).filter((id) => ObjectId.isValid(id)))];
  const products = productIds.length
    ? await Product.query().whereIn('_id', productIds).get().catch(() => [])
    : [];
  const productMap = new Map(products.map((product) => [idOf(product), product]));

  const lines = [];
  for (let index = 0; index < input.length; index += 1) {
    const raw = input[index] || {};
    const productId = idOf(raw.product_id);
    const product = productId ? productMap.get(productId) : null;
    if (productId && !product) {
      throw httpError(422, `Invoice item ${index + 1} references a product that no longer exists.`, 'INVOICE_PRODUCT_NOT_FOUND', { index, product_id: productId });
    }

    const productName = clean(raw.product_name || value(product, 'name', ''), 180);
    if (!productName) throw httpError(422, `Invoice item ${index + 1} needs a name.`, 'INVOICE_LINE_NAME_REQUIRED', { index });

    const quantity = number(raw.quantity, 0);
    const defaultPrice = number(value(product, 'price', 0), 0);
    const unitPrice = number(raw.unit_price, raw.unit_price === '' || raw.unit_price == null ? defaultPrice : 0);
    if (!(quantity > 0)) throw httpError(422, `Invoice item ${index + 1} quantity must be greater than zero.`, 'INVOICE_LINE_QUANTITY_INVALID', { index });
    if (unitPrice < 0) throw httpError(422, `Invoice item ${index + 1} unit price cannot be negative.`, 'INVOICE_LINE_PRICE_INVALID', { index });

    const base = quantity * unitPrice;
    const discountRate = Math.max(0, Math.min(100, number(raw.discount_rate, 0)));
    const taxRate = Math.max(0, Math.min(100, number(raw.tax_rate, 0)));
    const discountAmount = raw.discount_amount !== undefined && raw.discount_amount !== ''
      ? Math.max(0, number(raw.discount_amount, 0))
      : base * (discountRate / 100);

    if (discountAmount > base) {
      throw httpError(422, `Invoice item ${index + 1} discount cannot exceed the line subtotal.`, 'INVOICE_LINE_DISCOUNT_INVALID', { index });
    }

    const taxable = Math.max(0, base - discountAmount);
    const taxAmount = raw.tax_amount !== undefined && raw.tax_amount !== ''
      ? Math.max(0, number(raw.tax_amount, 0))
      : taxable * (taxRate / 100);
    const lineTotal = Math.max(0, taxable + taxAmount);

    lines.push({
      line_id: clean(raw.line_id, 80) || crypto.randomUUID(),
      product_id: product ? objectId(value(product, '_id', null)) : null,
      product_name: productName,
      sku: clean(raw.sku || value(product, 'sku', ''), 80).toUpperCase(),
      description: clean(raw.description || value(product, 'description', ''), 1000),
      unit: clean(raw.unit || 'each', 40).toLowerCase(),
      quantity,
      unit_price: unitPrice,
      discount_rate: discountRate,
      tax_rate: taxRate,
      discount_amount: discountAmount,
      tax_amount: taxAmount,
      line_total: lineTotal,
      currency,
      snapshot: product ? {
        name: value(product, 'name', ''),
        sku: value(product, 'sku', ''),
        price: number(value(product, 'price', 0), 0),
        currency: value(product, 'currency', currency),
        stock: number(value(product, 'stock', 0), 0),
        captured_at: new Date(),
      } : (raw.snapshot || {}),
    });
  }

  return lines;
}

function totalsFor(lines) {
  return lines.reduce((totals, line) => {
    totals.subtotal += number(line.quantity, 0) * number(line.unit_price, 0);
    totals.discount_amount += number(line.discount_amount, 0);
    totals.tax_amount += number(line.tax_amount, 0);
    totals.total += number(line.line_total, 0);
    return totals;
  }, { subtotal: 0, discount_amount: 0, tax_amount: 0, total: 0 });
}

export default class InvoiceEditService {
  constructor({ invoices = null, preview = null, logger = console } = {}) {
    this.invoices = invoices || new InvoiceService({ logger });
    this.preview = preview || new InvoicePreviewService({ invoices: this.invoices, logger });
    this.logger = logger || console;
  }

  async latest() {
    return Invoice.active().latest('issue_date').first();
  }

  async find(idOrNumber) {
    return this.invoices.find(idOrNumber);
  }

  async productCatalog({ q = '', limit = PRODUCT_LIMIT } = {}) {
    const bounded = Math.max(10, Math.min(PRODUCT_LIMIT, Number(limit || PRODUCT_LIMIT)));
    const products = await Product.search(clean(q, 120)).latest('updatedAt').take(bounded).get().catch(() => []);
    return products.map((product) => ({
      id: idOf(product),
      name: clean(value(product, 'name', ''), 180),
      sku: clean(value(product, 'sku', ''), 80),
      description: clean(value(product, 'description', ''), 1000),
      price: number(value(product, 'price', 0), 0),
      currency: clean(value(product, 'currency', 'RWF'), 8).toUpperCase(),
      stock: number(value(product, 'stock', 0), 0),
      status: clean(value(product, 'status', 'draft'), 40),
    }));
  }

  async customerCatalog({ q = '', limit = CUSTOMER_LIMIT } = {}) {
    const query = lower(q);
    const bounded = Math.max(10, Math.min(CUSTOMER_LIMIT, Number(limit || CUSTOMER_LIMIT)));
    const [users, recentInvoices] = await Promise.all([
      User.query().where('status', 'active').latest('updatedAt').take(bounded).get().catch(() => []),
      Invoice.active().latest('updatedAt').take(bounded * 2).get().catch(() => []),
    ]);

    const map = new Map();
    const add = (row) => {
      const name = clean(row.name || row.client_name || 'Walk-in customer', 180);
      const email = safeEmail(row.email || row.client_email);
      const phone = safePhone(row.phone || row.client_phone);
      const key = email || phone.replace(/\s+/g, '') || lower(name);
      if (!key || map.has(key)) return;
      const haystack = `${name} ${email} ${phone} ${row.company || row.client_company || ''}`.toLowerCase();
      if (query && !haystack.includes(query)) return;
      map.set(key, {
        id: clean(row.id || row.client_id, 120),
        name,
        company: clean(row.company || row.client_company, 180),
        email,
        phone,
        tax_id: clean(row.tax_id || row.client_tax_id, 80),
        billing_address: row.billing_address || {
          country: clean(row.country || 'Rwanda', 120),
        },
      });
    };

    for (const user of users) {
      add({
        id: idOf(user),
        name: value(user, 'name', value(user, 'fullName', value(user, 'email', ''))),
        company: value(user, 'company', ''),
        email: value(user, 'email', ''),
        phone: value(user, 'phone', ''),
        country: value(user, 'country', ''),
      });
    }
    for (const invoice of recentInvoices) add(plain(invoice));

    return [...map.values()].slice(0, bounded);
  }

  async details(idOrInvoice) {
    const invoice = typeof idOrInvoice === 'string' ? await this.find(idOrInvoice) : idOrInvoice;
    if (!invoice) return null;

    const [preview, products, customers] = await Promise.all([
      this.preview.details(invoice),
      this.productCatalog(),
      this.customerCatalog(),
    ]);
    const policy = policyFor(invoice);
    const invoiceId = idOf(invoice);
    const doc = plain(invoice);

    const urls = {
      ...(preview?.urls || {}),
      update: `/admin/invoices/${encodeURIComponent(invoiceId)}`,
      preview: `/app-invoice-preview?id=${encodeURIComponent(invoiceId)}`,
      duplicate: `/admin/invoices/${encodeURIComponent(invoiceId)}/duplicate`,
      send: `/admin/invoices/${encodeURIComponent(invoiceId)}/send`,
      payment: `/admin/invoices/${encodeURIComponent(invoiceId)}/payments`,
      download: `/admin/invoices/${encodeURIComponent(invoiceId)}/download`,
      products: '/admin/invoices/catalog/products',
      customers: '/admin/invoices/catalog/customers',
      list: '/app-invoice-list',
    };
    const config = {
      max_lines: MAX_LINES,
      require_revision_reason: REQUIRE_REVISION_REASON,
      allow_after_issue: ALLOW_AFTER_ISSUE,
      allow_order_financial_edit: ALLOW_ORDER_FINANCIAL_EDIT,
    };
    const invoiceDto = {
      ...(preview?.invoice || {}),
      client_company: clean(doc.client_company, 180),
      client_tax_id: clean(doc.client_tax_id, 80),
      purchase_order_number: clean(doc.purchase_order_number, 120),
      payment_terms_days: number(doc.payment_terms_days, 0),
      accepted_payment_methods: Array.isArray(doc.accepted_payment_methods) ? doc.accepted_payment_methods : [],
      show_payment_terms: doc.show_payment_terms !== false,
      show_client_notes: doc.show_client_notes !== false,
      show_payment_stub: doc.show_payment_stub !== false,
      revision_reason: clean(doc.revision_reason, 1000),
      edit_count: number(doc.edit_count, 0),
      last_edited_at: asDate(doc.last_edited_at)?.toISOString() || '',
      last_edited_by: clean(doc.last_edited_by, 120),
      manually_overridden: clean(doc.metadata?.order_sync_mode, 40) === 'payments_only',
      readonly: !policy.can_edit,
      financial_locked: !policy.can_edit_financials,
    };

    return {
      ...preview,
      invoice: invoiceDto,
      capabilities: policy,
      products,
      product_catalog: products,
      customers,
      customer_catalog: customers,
      currencies: [...CURRENCIES],
      units: ['each', 'bottle', 'glass', 'plate', 'pack', 'box', 'kg', 'g', 'l', 'ml', 'hour', 'service'],
      config,
      urls,
      edit: {
        policy,
        version: number(doc.version, 1),
        product_catalog: products,
        customer_catalog: customers,
        currencies: [...CURRENCIES],
        units: ['each', 'bottle', 'glass', 'plate', 'pack', 'box', 'kg', 'g', 'l', 'ml', 'hour', 'service'],
        config,
        urls,
      },
    };
  }

  async update(idOrNumber, payload = {}, { actor = null, req = null } = {}) {
    const invoice = await this.find(idOrNumber);
    if (!invoice) return null;

    const before = plain(invoice);
    const policy = policyFor(invoice);
    if (!policy.can_edit) throw httpError(409, policy.lock_reason || 'This invoice is read-only.', 'INVOICE_READ_ONLY');

    const expectedVersion = number(payload.version, 0);
    const currentVersion = number(before.version, 1);
    if (!expectedVersion) throw httpError(422, 'Invoice version is required.', 'INVOICE_VERSION_REQUIRED');
    if (expectedVersion !== currentVersion) {
      throw httpError(409, 'The invoice changed in another session. Reload and try again.', 'INVOICE_VERSION_CONFLICT', { expected: expectedVersion, current: currentVersion });
    }

    const actorId = idOf(actor);
    const financialsTouched = bool(payload.financials_touched, Array.isArray(payload.line_items));
    if (financialsTouched && !policy.can_edit_financials) {
      throw httpError(409, policy.lock_reason || 'Invoice financial fields are locked.', 'INVOICE_FINANCIALS_LOCKED', { policy });
    }

    const revisionReason = clean(payload.revision_reason, 1000);
    if (policy.requires_revision_reason && !revisionReason) {
      throw httpError(422, 'A revision reason is required for this invoice.', 'INVOICE_REVISION_REASON_REQUIRED');
    }

    const set = {
      notes: policy.can_edit_notes ? clean(payload.notes, 4000) : before.notes,
      terms: policy.can_edit_terms ? clean(payload.terms, 4000) : before.terms,
      purchase_order_number: clean(payload.purchase_order_number, 120).toUpperCase(),
      payment_terms_days: Math.max(0, Math.min(3650, Math.trunc(number(payload.payment_terms_days, before.payment_terms_days || 0)))),
      accepted_payment_methods: Array.isArray(payload.accepted_payment_methods)
        ? [...new Set(payload.accepted_payment_methods.map((item) => clean(item, 40).toLowerCase()).filter(Boolean))].slice(0, 20)
        : (before.accepted_payment_methods || []),
      show_payment_terms: bool(payload.show_payment_terms, before.show_payment_terms !== false),
      show_client_notes: bool(payload.show_client_notes, before.show_client_notes !== false),
      show_payment_stub: bool(payload.show_payment_stub, before.show_payment_stub !== false),
      revision_reason: revisionReason,
      last_edited_at: new Date(),
      last_edited_by: actorId,
      updated_by: actorId,
      updatedAt: new Date(),
    };

    if (policy.can_edit_customer) {
      const name = clean(payload.client_name, 180) || 'Walk-in customer';
      const emailRaw = clean(payload.client_email, 190);
      const email = emailRaw ? safeEmail(emailRaw) : '';
      if (emailRaw && !email) throw httpError(422, 'Enter a valid client email address.', 'INVOICE_CLIENT_EMAIL_INVALID');
      const phone = safePhone(payload.client_phone);
      set.client_id = clean(payload.client_id, 120);
      set.client_name = name;
      set.client_company = clean(payload.client_company, 180);
      set.client_email = email;
      set.client_phone = phone;
      set.client_tax_id = clean(payload.client_tax_id, 80).toUpperCase();
      set.client_key = clientKey({ email, phone, name });
      set.billing_address = normalizeAddress(payload.billing_address);
    }

    const issueDate = policy.can_edit_issue_date
      ? asDate(payload.issue_date, asDate(before.issue_date, new Date()))
      : asDate(before.issue_date, new Date());
    const dueDate = policy.can_edit_due_date
      ? asDate(payload.due_date, asDate(before.due_date, null))
      : asDate(before.due_date, null);
    if (!issueDate) throw httpError(422, 'Issue date is invalid.', 'INVOICE_ISSUE_DATE_INVALID');
    if (dueDate && dueDate.getTime() < issueDate.getTime()) {
      throw httpError(422, 'Due date cannot be before the issue date.', 'INVOICE_DUE_DATE_INVALID');
    }
    if (policy.can_edit_issue_date) set.issue_date = issueDate;
    if (policy.can_edit_due_date) set.due_date = dueDate;

    let total = number(before.total, 0);
    if (financialsTouched) {
      const currency = clean(payload.currency || before.currency || 'RWF', 8).toUpperCase();
      if (!CURRENCIES.has(currency)) throw httpError(422, 'Unsupported invoice currency.', 'INVOICE_CURRENCY_INVALID');
      const lines = await hydrateLines(payload.line_items, currency);
      const totals = totalsFor(lines);
      const amountPaid = number(before.amount_paid, 0);
      if (amountPaid > totals.total) {
        throw httpError(422, `The revised total cannot be lower than the recorded payments (${formatMoney(amountPaid, currency)}).`, 'INVOICE_TOTAL_BELOW_PAYMENTS');
      }
      total = totals.total;
      set.currency = currency;
      set.line_items = lines;
      set.subtotal = totals.subtotal;
      set.discount_amount = totals.discount_amount;
      set.tax_amount = totals.tax_amount;
      set.total = totals.total;
      set.balance_due = Math.max(0, totals.total - amountPaid);
      set.payment_status = set.balance_due <= 0 ? 'paid' : (amountPaid > 0 ? 'partial' : 'unpaid');
    }

    if (policy.can_edit_status) {
      const currentStatus = lower(before.status || 'draft');
      const next = requestedStatus(payload, currentStatus);
      if (!ALLOWED_STATUSES.has(next)) throw httpError(422, 'Invalid invoice status.', 'INVOICE_STATUS_INVALID');
      if (!policy.allowed_statuses.includes(next)) {
        throw httpError(409, `Invoice status cannot move from ${statusLabel(currentStatus)} to ${statusLabel(next)}.`, 'INVOICE_STATUS_TRANSITION_INVALID', { current: currentStatus, requested: next });
      }
      set.status = next;
      if (next === 'void') set.voided_at = new Date();
    }

    const amountPaid = number(before.amount_paid, 0);
    const balanceDue = set.balance_due !== undefined ? number(set.balance_due, 0) : number(before.balance_due, Math.max(0, total - amountPaid));
    if (balanceDue <= 0 && total > 0) {
      set.payment_status = 'paid';
      set.status = 'paid';
      set.paid_at = before.paid_at || new Date();
    } else if (amountPaid > 0) {
      set.payment_status = 'partial';
      set.status = 'partial';
    }

    set.metadata = {
      ...(before.metadata || {}),
      edit_source: clean(payload.edit_source || 'invoice_edit_page', 80),
      last_revision_reason: revisionReason,
      last_edited_at: new Date(),
      ...(policy.order_linked && financialsTouched ? {
        order_sync_mode: 'payments_only',
        manually_overridden_at: new Date(),
        manually_overridden_by: actorId,
      } : {}),
    };

    const result = await Invoice.updateOne(
      { _id: value(invoice, '_id', null), version: expectedVersion, archived_at: null },
      { $set: set, $inc: { version: 1, edit_count: 1 } },
    );

    if (Number(result?.matchedCount || 0) === 0) {
      throw httpError(409, 'The invoice changed in another session. Reload and try again.', 'INVOICE_VERSION_CONFLICT');
    }

    const updated = await this.find(idOrNumber);
    const after = plain(updated);
    const changes = changedFields(before, after);
    const meta = requestMeta(req);

    await InvoiceActivityLog.create({
      invoice_id: value(updated, '_id', null),
      invoice_number: value(updated, 'invoice_number', ''),
      actor_id: actorId,
      action: 'invoice.updated',
      before,
      after,
      details: {
        changed_fields: changes,
        revision_reason: revisionReason,
        financials_changed: financialsTouched,
      },
      ...meta,
    }).catch((error) => {
      this.logger?.warn?.('[InvoiceEditService] Could not write activity log:', error?.message || error);
    });

    try {
      const app = req?.app || req?.raw?.app || null;
      const events = app?.resolve?.('events') || app?.container?.resolve?.('events');
      await Promise.resolve(events?.dispatch?.('invoice:updated', {
        invoice_id: idOf(updated),
        invoice_number: value(updated, 'invoice_number', ''),
        actor_id: actorId,
        changed_fields: changes,
      }));
    } catch {}

    return this.details(updated);
  }
}

export {
  policyFor as invoiceEditPolicy,
  totalsFor as calculateInvoiceTotals,
};
