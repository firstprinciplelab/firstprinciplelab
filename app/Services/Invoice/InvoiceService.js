// app/Services/Invoice/InvoiceService.js

import { ObjectId } from '#rawmongo';
import { Invoice } from '#models/Invoice.js';
import { Order } from '#models/Order.js';

const DEFAULT_DUE_DAYS = Math.max(0, Number(process.env.INVOICE_DEFAULT_DUE_DAYS || 7));
const AUTO_SYNC = process.env.INVOICE_AUTO_SYNC_ORDERS !== 'false';
const AUTO_SYNC_LIMIT = Math.max(1, Math.min(5000, Number(process.env.INVOICE_AUTO_SYNC_LIMIT || 500)));

function clean(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function lower(value) {
  return clean(value).toLowerCase();
}

function number(value, fallback = 0) {
  const out = Number(value);
  return Number.isFinite(out) ? out : fallback;
}

function asDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDays(value, days) {
  const date = asDate(value) || new Date();
  date.setDate(date.getDate() + Number(days || 0));
  return date;
}

function idOf(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  try {
    if (typeof value.toHexString === 'function') return value.toHexString();
  } catch {}
  if (typeof value.get === 'function') {
    const id = value.get('_id') ?? value.get('id');
    return idOf(id);
  }
  return idOf(value._id ?? value.id ?? String(value));
}

function modelValue(model, key, fallback = undefined) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const value = model.get(key);
    return value === undefined ? fallback : value;
  }
  return model[key] === undefined ? fallback : model[key];
}

function plain(model) {
  if (!model) return {};
  if (typeof model.toJSON === 'function') return model.toJSON();
  if (typeof model.toObject === 'function') return model.toObject();
  return { ...model };
}

function objectId(value) {
  if (!value) return null;
  if (value?._bsontype === 'ObjectId') return value;
  const id = idOf(value);
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

function formatMoney(value, currency = 'RWF') {
  const amount = number(value, 0);
  const code = clean(currency || 'RWF', 8).toUpperCase();
  try {
    return new Intl.NumberFormat('en-RW', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: code === 'RWF' ? 0 : 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toLocaleString()}`;
  }
}

function formatDate(value) {
  const date = asDate(value);
  if (!date) return { iso: '', display: '' };
  return {
    iso: date.toISOString(),
    display: date.toLocaleDateString('en-RW', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
  };
}

function invoiceStatusFromOrder(order) {
  const orderStatus = lower(modelValue(order, 'status', 'completed'));
  const paymentStatus = lower(modelValue(order, 'payment_status', 'paid'));
  const balance = number(modelValue(order, 'balance_due', 0), 0);

  if (orderStatus === 'voided') return 'void';
  if (orderStatus === 'cancelled') return 'cancelled';
  if (paymentStatus === 'paid' || balance <= 0) return 'paid';
  if (paymentStatus === 'partial') return 'partial';
  return 'issued';
}

function clientKey(order) {
  const phone = lower(modelValue(order, 'customer_phone', ''));
  const email = lower(modelValue(order, 'customer_email', ''));
  const name = lower(modelValue(order, 'customer_name', ''));
  if (phone) return `phone:${phone.replace(/\s+/g, '')}`;
  if (email) return `email:${email}`;
  if (name) return `name:${name}`;
  return 'walk-in';
}

function orderInvoiceNumber(order) {
  const numberValue = clean(modelValue(order, 'order_number', ''), 64).toUpperCase();
  return numberValue ? `INV-${numberValue}` : Invoice.nextNumber();
}

function orderLineItems(order) {
  const items = modelValue(order, 'line_items', []);
  return (Array.isArray(items) ? items : []).map((item) => ({
    product_id: objectId(item.product_id),
    product_name: clean(item.product_name || 'Item', 180),
    sku: clean(item.sku, 80),
    description: clean(item.description, 500),
    quantity: Math.max(0, number(item.quantity, 0)),
    unit_price: Math.max(0, number(item.unit_price, 0)),
    tax_amount: Math.max(0, number(item.tax_amount, 0)),
    discount_amount: Math.max(0, number(item.discount_amount, 0)),
    line_total: Math.max(0, number(item.line_total, 0)),
    currency: clean(item.currency || modelValue(order, 'currency', 'RWF'), 8).toUpperCase(),
    snapshot: item.product_snapshot || item.snapshot || {},
  }));
}

function orderToInvoicePayload(order) {
  const issue = asDate(modelValue(order, 'createdAt', null)) || new Date();
  const paymentStatus = lower(modelValue(order, 'payment_status', 'paid')) || 'paid';
  const paid = Math.max(0, number(modelValue(order, 'amount_paid', 0), 0));
  const total = Math.max(0, number(modelValue(order, 'total', 0), 0));
  const balance = Math.max(0, number(modelValue(order, 'balance_due', Math.max(0, total - paid)), 0));
  const status = invoiceStatusFromOrder(order);
  const employeeId = clean(modelValue(order, 'employee_id', ''), 64);

  return {
    invoice_number: orderInvoiceNumber(order),
    source: 'order',
    order_id: objectId(modelValue(order, '_id', modelValue(order, 'id', null))),
    order_number: clean(modelValue(order, 'order_number', ''), 64).toUpperCase(),
    client_id: '',
    client_key: clientKey(order),
    client_name: clean(modelValue(order, 'customer_name', '')) || 'Walk-in customer',
    client_email: clean(modelValue(order, 'customer_email', '')).toLowerCase(),
    client_phone: clean(modelValue(order, 'customer_phone', ''), 40),
    billing_address: modelValue(order, 'billing_address', {}) || {},
    currency: clean(modelValue(order, 'currency', 'RWF'), 8).toUpperCase(),
    line_items: orderLineItems(order),
    subtotal: Math.max(0, number(modelValue(order, 'subtotal', 0), 0)),
    discount_amount: Math.max(0, number(modelValue(order, 'discount_amount', 0), 0)),
    tax_amount: Math.max(0, number(modelValue(order, 'tax_amount', 0), 0)),
    total,
    amount_paid: paid,
    balance_due: balance,
    status,
    payment_status: ['paid', 'partial', 'unpaid', 'refunded'].includes(paymentStatus) ? paymentStatus : 'unpaid',
    delivery_status: 'not_sent',
    issue_date: issue,
    due_date: status === 'paid' ? issue : addDays(issue, DEFAULT_DUE_DAYS),
    paid_at: status === 'paid' ? issue : null,
    payments: Array.isArray(modelValue(order, 'payments', [])) ? modelValue(order, 'payments', []) : [],
    notes: clean(modelValue(order, 'notes', ''), 4000),
    created_by: employeeId,
    updated_by: employeeId,
    version: 1,
    archived_at: null,
    archived_by: '',
    metadata: {
      order_type: modelValue(order, 'order_type', 'sale'),
      order_status: modelValue(order, 'status', 'completed'),
      table_number: modelValue(order, 'table_number', ''),
      employee_name: modelValue(order, 'employee_name', ''),
      imported_from_order: true,
      last_order_sync_at: new Date(),
    },
  };
}

function effectiveStatus(invoice) {
  const status = lower(invoice.status || 'draft');
  const payment = lower(invoice.payment_status || 'unpaid');
  const balance = number(invoice.balance_due, 0);
  const due = asDate(invoice.due_date);

  if (['void', 'cancelled'].includes(status)) return status;
  if (payment === 'paid' || balance <= 0) return 'paid';
  if (payment === 'partial') return 'partial';
  if (due && due.getTime() < Date.now()) return 'overdue';
  return status;
}

function statusLabel(status) {
  const labels = {
    draft: 'Draft',
    issued: 'Issued',
    sent: 'Sent',
    viewed: 'Viewed',
    partial: 'Partial Payment',
    paid: 'Paid',
    overdue: 'Past Due',
    void: 'Void',
    cancelled: 'Cancelled',
  };
  return labels[status] || 'Issued';
}

function statusTone(status) {
  const tones = {
    draft: 'primary',
    issued: 'info',
    sent: 'success',
    viewed: 'info',
    partial: 'warning',
    paid: 'success',
    overdue: 'danger',
    void: 'secondary',
    cancelled: 'secondary',
  };
  return tones[status] || 'secondary';
}

function statusIcon(status) {
  const icons = {
    draft: 'tabler-folder',
    issued: 'tabler-file-invoice',
    sent: 'tabler-send',
    viewed: 'tabler-eye',
    partial: 'tabler-chart-pie-2',
    paid: 'tabler-check',
    overdue: 'tabler-alert-circle',
    void: 'tabler-circle-off',
    cancelled: 'tabler-ban',
  };
  return icons[status] || 'tabler-file-invoice';
}

function initials(name) {
  return clean(name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'WC';
}

function row(invoice) {
  const doc = plain(invoice);
  const status = effectiveStatus(doc);
  const issue = formatDate(doc.issue_date || doc.createdAt);
  const due = formatDate(doc.due_date);
  const currency = clean(doc.currency || 'RWF', 8).toUpperCase();
  const total = number(doc.total, 0);
  const balance = number(doc.balance_due, 0);
  const id = idOf(doc._id || doc.id);

  return {
    ...doc,
    id,
    invoice_id: doc.invoice_number || id,
    invoice_number: doc.invoice_number || id,
    order_number: doc.order_number || '',
    invoice_status: statusLabel(status),
    status,
    status_label: statusLabel(status),
    status_tone: statusTone(status),
    status_icon: statusIcon(status),
    payment_status: doc.payment_status || 'unpaid',
    client_name: doc.client_name || 'Walk-in customer',
    client_email: doc.client_email || '',
    client_phone: doc.client_phone || '',
    client_initials: initials(doc.client_name || 'Walk-in customer'),
    service: doc.order_number ? `Order ${doc.order_number}` : (doc.source === 'manual' ? 'Manual invoice' : 'Invoice'),
    total,
    total_display: formatMoney(total, currency),
    balance,
    balance_display: formatMoney(balance, currency),
    amount_paid: number(doc.amount_paid, 0),
    amount_paid_display: formatMoney(doc.amount_paid, currency),
    issued_date: issue.iso,
    issued_date_display: issue.display,
    due_date: due.iso,
    due_date_display: due.display,
    preview_url: `/app-invoice-preview?id=${encodeURIComponent(id)}`,
    edit_url: `/app-invoice-edit?id=${encodeURIComponent(id)}`,
  };
}

function sortSpec(field, direction) {
  const allowed = new Set([
    'invoice_number',
    'client_name',
    'total',
    'balance_due',
    'issue_date',
    'due_date',
    'status',
    'payment_status',
    'createdAt',
  ]);
  const key = allowed.has(field) ? field : 'issue_date';
  return { [key]: lower(direction) === 'asc' ? 1 : -1, _id: -1 };
}

function listMatch(filters = {}) {
  const match = { archived_at: null };

  if (filters.status) {
    const status = lower(filters.status);
    if (status === 'overdue') {
      match.payment_status = { $ne: 'paid' };
      match.balance_due = { $gt: 0 };
      match.due_date = { $lt: new Date() };
      match.status = { $nin: ['void', 'cancelled'] };
    } else if (status === 'partial') {
      match.payment_status = 'partial';
    } else if (status === 'paid') {
      match.payment_status = 'paid';
    } else {
      match.status = status;
    }
  }

  if (filters.payment_status) {
    match.payment_status = lower(filters.payment_status);
  }

  const from = asDate(filters.from);
  const to = asDate(filters.to);
  if (from || to) {
    match.issue_date = {};
    if (from) match.issue_date.$gte = from;
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      match.issue_date.$lte = end;
    }
  }

  if (filters.search) {
    const escaped = clean(filters.search, 120).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    match.$or = [
      { invoice_number: regex },
      { order_number: regex },
      { client_name: regex },
      { client_email: regex },
      { client_phone: regex },
    ];
  }

  return match;
}

export default class InvoiceService {
  constructor({ logger = console } = {}) {
    this.logger = logger;
  }

  async syncOrder(order, actorId = '') {
    const payload = orderToInvoicePayload(order);
    if (!payload.order_id) return { created: false, updated: false, skipped: true };

    const existing = await Invoice.findOne({
      order_id: payload.order_id,
      archived_at: null,
    });

    if (!existing) {
      const invoice = await Invoice.create(payload);
      return { created: true, updated: false, invoice };
    }

    await Invoice.updateOne(
      { _id: existing._id },
      {
        $set: {
          order_number: payload.order_number,
          client_key: payload.client_key,
          client_name: payload.client_name,
          client_email: payload.client_email,
          client_phone: payload.client_phone,
          billing_address: payload.billing_address,
          currency: payload.currency,
          line_items: payload.line_items,
          subtotal: payload.subtotal,
          discount_amount: payload.discount_amount,
          tax_amount: payload.tax_amount,
          total: payload.total,
          amount_paid: payload.amount_paid,
          balance_due: payload.balance_due,
          payment_status: payload.payment_status,
          status: payload.status,
          paid_at: payload.paid_at,
          payments: payload.payments,
          updated_by: actorId || payload.updated_by,
          updatedAt: new Date(),
          'metadata.order_status': payload.metadata.order_status,
          'metadata.last_order_sync_at': new Date(),
        },
        $inc: { version: 1 },
      },
    );

    return { created: false, updated: true, invoice_id: idOf(existing._id) };
  }

  async syncRecentOrders({ limit = AUTO_SYNC_LIMIT, actorId = '' } = {}) {
    const cursor = Order.find({
      status: { $nin: ['cancelled', 'voided'] },
    })
      .sort({ createdAt: -1 })
      .limit(Math.max(1, Math.min(5000, Number(limit || AUTO_SYNC_LIMIT))));

    const orders = await cursor.toArray();
    const stats = { scanned: orders.length, created: 0, updated: 0, skipped: 0, failed: 0, errors: [] };

    for (const order of orders) {
      try {
        const result = await this.syncOrder(order, actorId);
        if (result.created) stats.created += 1;
        else if (result.updated) stats.updated += 1;
        else stats.skipped += 1;
      } catch (error) {
        stats.failed += 1;
        if (stats.errors.length < 20) {
          stats.errors.push({ order_id: idOf(order._id), message: error?.message || String(error) });
        }
      }

      // Yield periodically during larger syncs.
      if ((stats.created + stats.updated + stats.skipped + stats.failed) % 50 === 0) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    return stats;
  }

  async maybeSyncOrders(actorId = '') {
    if (!AUTO_SYNC) return null;
    return this.syncRecentOrders({ limit: AUTO_SYNC_LIMIT, actorId });
  }

  async list(filters = {}) {
    const page = Math.max(1, Math.trunc(number(filters.page, 1)));
    const perPage = Math.max(10, Math.min(100, Math.trunc(number(filters.per_page || filters.perPage, 10))));
    const match = listMatch(filters);
    const sort = sortSpec(filters.sort, filters.direction);

    const pipeline = [
      { $match: match },
      {
        $facet: {
          rows: [
            { $sort: sort },
            { $skip: (page - 1) * perPage },
            { $limit: perPage },
          ],
          total: [{ $count: 'value' }],
        },
      },
    ];

    const [result = {}] = await Invoice.aggregate(pipeline).toArray();
    const total = number(result.total?.[0]?.value, 0);
    const data = (result.rows || []).map(row);

    return {
      data,
      meta: {
        total,
        filtered: total,
        per_page: perPage,
        current_page: page,
        last_page: total ? Math.ceil(total / perPage) : 0,
        from: total ? ((page - 1) * perPage) + 1 : 0,
        to: total ? Math.min(page * perPage, total) : 0,
      },
    };
  }

  async summary() {
    const now = new Date();
    const pipeline = [
      { $match: { archived_at: null } },
      {
        $group: {
          _id: null,
          invoices: { $sum: 1 },
          paid: { $sum: '$amount_paid' },
          unpaid: { $sum: '$balance_due' },
          clients: { $addToSet: '$client_key' },
          overdue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $gt: ['$balance_due', 0] },
                    { $lt: ['$due_date', now] },
                    { $not: [{ $in: ['$status', ['void', 'cancelled']] }] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ];

    let grouped = {};
    try {
      [grouped = {}] = await Invoice.aggregate(pipeline).toArray();
    } catch (error) {
      this.logger?.warn?.('[InvoiceService] Summary aggregation fallback:', error?.message || error);
      const invoices = await Invoice.find({ archived_at: null }).toArray();
      grouped = {
        invoices: invoices.length,
        paid: invoices.reduce((sum, invoice) => sum + number(invoice.amount_paid, 0), 0),
        unpaid: invoices.reduce((sum, invoice) => sum + number(invoice.balance_due, 0), 0),
        clients: [...new Set(invoices.map((invoice) => invoice.client_key || 'walk-in'))],
        overdue: invoices.filter((invoice) => effectiveStatus(invoice) === 'overdue').length,
      };
    }

    const currencyDoc = await Invoice.findOne({ archived_at: null }, { projection: { currency: 1 } });
    const currency = clean(currencyDoc?.currency || 'RWF', 8).toUpperCase();
    const clients = (grouped.clients || []).filter(Boolean).length;
    const paid = number(grouped.paid, 0);
    const unpaid = number(grouped.unpaid, 0);

    return {
      clients,
      invoices: number(grouped.invoices, 0),
      paid,
      unpaid,
      overdue: number(grouped.overdue, 0),
      currency,
      paid_display: formatMoney(paid, currency),
      unpaid_display: formatMoney(unpaid, currency),
    };
  }

  async find(idOrNumber) {
    const raw = clean(idOrNumber, 120);
    if (!raw) return null;
    if (ObjectId.isValid(raw)) {
      const model = await Invoice.query().find(raw);
      if (model && !model.get('archived_at')) return model;
    }
    return Invoice.byNumber(raw);
  }

  async duplicate(idOrNumber, actorId = '') {
    const invoice = await this.find(idOrNumber);
    if (!invoice) return null;
    const doc = plain(invoice);
    delete doc._id;
    delete doc.id;
    delete doc.createdAt;
    delete doc.updatedAt;
    delete doc.displayTotal;
    delete doc.displayBalance;
    delete doc.effectiveStatus;

    const duplicate = await Invoice.create({
      ...doc,
      invoice_number: Invoice.nextNumber(),
      source: 'manual',
      order_id: null,
      order_number: '',
      status: 'draft',
      payment_status: 'unpaid',
      delivery_status: 'not_sent',
      amount_paid: 0,
      balance_due: number(doc.total, 0),
      issue_date: new Date(),
      due_date: addDays(new Date(), DEFAULT_DUE_DAYS),
      sent_at: null,
      viewed_at: null,
      paid_at: null,
      voided_at: null,
      payments: [],
      created_by: actorId,
      updated_by: actorId,
      version: 1,
      archived_at: null,
      archived_by: '',
      metadata: {
        ...(doc.metadata || {}),
        duplicated_from: idOf(invoice),
        duplicated_at: new Date(),
      },
    });

    return duplicate;
  }

  async archive(idOrNumber, actorId = '') {
    const invoice = await this.find(idOrNumber);
    if (!invoice) return null;
    invoice.archive(actorId);
    await invoice.save();
    return invoice;
  }

  async setStatus(idOrNumber, status, actorId = '') {
    const allowed = new Set(['draft', 'issued', 'sent', 'viewed', 'partial', 'paid', 'overdue', 'void', 'cancelled']);
    const next = lower(status);
    if (!allowed.has(next)) {
      const error = new Error('Invalid invoice status.');
      error.statusCode = 422;
      throw error;
    }

    const invoice = await this.find(idOrNumber);
    if (!invoice) return null;

    invoice
      .set('status', next)
      .set('updated_by', actorId)
      .set('version', number(invoice.get('version'), 1) + 1);

    if (next === 'paid') {
      invoice
        .set('payment_status', 'paid')
        .set('amount_paid', number(invoice.get('total'), 0))
        .set('balance_due', 0)
        .set('paid_at', invoice.get('paid_at') || new Date());
    }

    if (next === 'void') invoice.set('voided_at', new Date());

    await invoice.save();
    return invoice;
  }

  row(invoice) {
    return row(invoice);
  }
}

export {
  formatMoney,
  effectiveStatus,
  row as invoiceRow,
};
