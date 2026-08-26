// app/Models/Invoice.js

import { Model, ObjectId } from '#rawmongo';

const InvoiceSchema = Object.freeze({
  invoice_number: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    minlength: 6,
    maxlength: 96,
  },

  source: {
    type: String,
    enum: ['order', 'manual', 'import'],
    default: 'manual',
  },


  client_request_id: {
    type: String,
    trim: true,
    default: null,
    maxlength: 240,
  },

  creation_action: {
    type: String,
    enum: ['draft', 'issue', 'send', 'import', 'order_sync'],
    default: 'draft',
  },

  sequence_key: {
    type: String,
    trim: true,
    lowercase: true,
    default: null,
    maxlength: 160,
  },

  order_id: {
    type: ObjectId,
    default: null,
  },

  order_number: {
    type: String,
    trim: true,
    uppercase: true,
    default: '',
  },

  client_id: {
    type: String,
    trim: true,
    default: '',
  },

  client_key: {
    type: String,
    trim: true,
    lowercase: true,
    default: '',
  },

  client_name: {
    type: String,
    trim: true,
    default: 'Walk-in customer',
    maxlength: 180,
  },

  client_company: {
    type: String,
    trim: true,
    default: '',
    maxlength: 180,
  },

  client_tax_id: {
    type: String,
    trim: true,
    uppercase: true,
    default: '',
    maxlength: 80,
  },

  client_email: {
    type: String,
    trim: true,
    lowercase: true,
    default: '',
    maxlength: 190,
  },

  client_phone: {
    type: String,
    trim: true,
    default: '',
    maxlength: 40,
  },

  billing_address: {
    type: Object,
    default: () => ({}),
  },

  currency: {
    type: String,
    enum: ['RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CDF', 'ZAR', 'AED', 'CAD', 'AUD', 'JPY'],
    default: 'RWF',
    uppercase: true,
  },

  line_items: {
    type: Array,
    of: {
      line_id: { type: String, trim: true, default: '' },
      product_id: { type: ObjectId, default: null },
      product_name: { type: String, required: true, trim: true },
      sku: { type: String, trim: true, default: '' },
      description: { type: String, trim: true, default: '' },
      unit: { type: String, trim: true, lowercase: true, default: 'each' },
      quantity: { type: Number, required: true, min: 0 },
      unit_price: { type: Number, required: true, min: 0 },
      discount_rate: { type: Number, min: 0, max: 100, default: 0 },
      tax_rate: { type: Number, min: 0, max: 100, default: 0 },
      tax_amount: { type: Number, min: 0, default: 0 },
      discount_amount: { type: Number, min: 0, default: 0 },
      line_total: { type: Number, required: true, min: 0 },
      currency: { type: String, uppercase: true, default: 'RWF' },
      snapshot: { type: Object, default: () => ({}) },
    },
    default: () => [],
  },

  subtotal: { type: Number, required: true, min: 0, default: 0 },
  discount_amount: { type: Number, min: 0, default: 0 },
  tax_amount: { type: Number, min: 0, default: 0 },
  additional_discount_amount: { type: Number, min: 0, default: 0 },
  additional_tax_amount: { type: Number, min: 0, default: 0 },
  total: { type: Number, required: true, min: 0, default: 0 },
  amount_paid: { type: Number, min: 0, default: 0 },
  balance_due: { type: Number, min: 0, default: 0 },

  status: {
    type: String,
    enum: ['draft', 'issued', 'sent', 'viewed', 'partial', 'paid', 'overdue', 'void', 'cancelled'],
    default: 'draft',
  },

  payment_status: {
    type: String,
    enum: ['unpaid', 'partial', 'paid', 'refunded'],
    default: 'unpaid',
  },

  delivery_status: {
    type: String,
    enum: ['not_sent', 'queued', 'sent', 'delivered', 'failed', 'bounced'],
    default: 'not_sent',
  },

  sent_count: { type: Number, min: 0, default: 0 },
  delivery_count: { type: Number, min: 0, default: 0 },
  payment_count: { type: Number, min: 0, default: 0 },
  last_sent_at: { type: Date, default: null },
  last_payment_at: { type: Date, default: null },
  last_delivery_error: { type: String, trim: true, default: '', maxlength: 2000 },

  issue_date: {
    type: Date,
    default: () => new Date(),
  },

  due_date: {
    type: Date,
    default: null,
  },

  sent_at: { type: Date, default: null },
  viewed_at: { type: Date, default: null },
  paid_at: { type: Date, default: null },
  voided_at: { type: Date, default: null },

  payments: {
    type: Array,
    of: {
      method: { type: String, default: 'cash' },
      amount: { type: Number, min: 0, default: 0 },
      reference: { type: String, trim: true, default: '' },
      paid_at: { type: Date, default: () => new Date() },
      recorded_by: { type: String, trim: true, default: '' },
    },
    default: () => [],
  },

  terms: { type: String, trim: true, default: '' },
  notes: { type: String, trim: true, default: '' },

  purchase_order_number: {
    type: String,
    trim: true,
    uppercase: true,
    default: '',
    maxlength: 120,
  },

  payment_terms_days: { type: Number, min: 0, max: 3650, default: 0 },
  salesperson: { type: String, trim: true, default: '', maxlength: 180 },
  payment_method: { type: String, trim: true, lowercase: true, default: '', maxlength: 40 },

  accepted_payment_methods: {
    type: Array,
    of: String,
    default: () => [],
  },

  show_payment_terms: { type: Boolean, default: true },
  show_client_notes: { type: Boolean, default: true },
  show_payment_stub: { type: Boolean, default: true },

  company_snapshot: {
    type: Object,
    default: () => ({}),
  },

  created_by: { type: String, trim: true, default: '' },
  updated_by: { type: String, trim: true, default: '' },

  version: { type: Number, min: 1, default: 1 },
  edit_count: { type: Number, min: 0, default: 0 },
  last_edited_at: { type: Date, default: null },
  last_edited_by: { type: String, trim: true, default: '' },
  revision_reason: { type: String, trim: true, default: '', maxlength: 1000 },

  archived_at: { type: Date, default: null },
  archived_by: { type: String, trim: true, default: '' },

  metadata: {
    type: Object,
    default: () => ({}),
  },
});

export class Invoice extends Model {
  static schema = InvoiceSchema;
  static timestamps = true;
  static strict = true;
  static serializeVirtuals = true;
  static appends = ['displayTotal', 'displayBalance', 'effectiveStatus'];

  static get collectionName() {
    return 'invoices';
  }

  static active() {
    return this.query().where('archived_at', null);
  }

  static byNumber(number) {
    return this.active()
      .where('invoice_number', String(number || '').trim().toUpperCase())
      .first();
  }

  static forOrder(orderOrId) {
    const id = orderOrId?.get?.('_id') || orderOrId?._id || orderOrId;
    return this.active().where('order_id', id);
  }

  static nextNumber(prefix = 'MAV-INV') {
    const now = new Date();
    const stamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('');
    const time = [
      String(now.getHours()).padStart(2, '0'),
      String(now.getMinutes()).padStart(2, '0'),
      String(now.getSeconds()).padStart(2, '0'),
    ].join('');
    const random = Math.random().toString(36).slice(2, 8).toUpperCase();
    return `${prefix}-${stamp}-${time}-${random}`;
  }

  getDisplayTotalAttribute() {
    return formatMoney(this.get('total'), this.get('currency'));
  }

  getDisplayBalanceAttribute() {
    return formatMoney(this.get('balance_due'), this.get('currency'));
  }

  getEffectiveStatusAttribute() {
    const status = String(this.get('status') || 'draft').toLowerCase();
    const payment = String(this.get('payment_status') || 'unpaid').toLowerCase();
    const balance = Number(this.get('balance_due') || 0);
    const due = asDate(this.get('due_date'));

    if (['void', 'cancelled'].includes(status)) return status;
    if (payment === 'paid' || balance <= 0) return 'paid';
    if (payment === 'partial') return 'partial';
    if (due && due.getTime() < Date.now()) return 'overdue';
    return status;
  }

  markPaid(method = 'cash', amount = null, reference = '', actorId = '') {
    const total = Number(this.get('total') || 0);
    const currentPaid = Number(this.get('amount_paid') || 0);
    const payment = amount == null ? Math.max(0, total - currentPaid) : Math.max(0, Number(amount || 0));
    const nextPaid = Math.min(total, currentPaid + payment);
    const balance = Math.max(0, total - nextPaid);
    const paid = balance <= 0;

    this
      .set('amount_paid', nextPaid)
      .set('balance_due', balance)
      .set('payment_status', paid ? 'paid' : (nextPaid > 0 ? 'partial' : 'unpaid'))
      .set('status', paid ? 'paid' : (nextPaid > 0 ? 'partial' : this.get('status')))
      .set('paid_at', paid ? new Date() : null)
      .set('last_payment_at', new Date())
      .set('payment_count', Number(this.get('payment_count') || 0) + 1)
      .set('payments', [
        ...(this.get('payments') || []),
        {
          method,
          amount: payment,
          reference,
          paid_at: new Date(),
          recorded_by: actorId,
        },
      ])
      .set('version', Number(this.get('version') || 1) + 1);

    return this;
  }

  archive(actorId = '') {
    this
      .set('archived_at', new Date())
      .set('archived_by', actorId)
      .set('version', Number(this.get('version') || 1) + 1);
    return this;
  }
}

function asDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatMoney(value, currency = 'RWF') {
  const amount = Number(value || 0);
  const code = String(currency || 'RWF').toUpperCase();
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

Model.register(Invoice);

export default Invoice;
