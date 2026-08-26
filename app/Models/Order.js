// app/Models/Order.js

import { Model, ObjectId } from '#rawmongo';

const OrderSchema = Object.freeze({
  order_number: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    minlength: 6,
    maxlength: 64,
  },

  source: {
    type: String,
    enum: ['pos', 'web', 'manual'],
    default: 'pos',
  },

  order_type: {
    type: String,
    enum: ['sale', 'takeaway', 'table', 'delivery'],
    default: 'sale',
  },

  status: {
    type: String,
    enum: ['completed', 'open', 'cancelled', 'voided', 'refunded'],
    default: 'completed',
  },

  employee_id: {
    type: String,
    default: '',
  },

  employee_name: {
    type: String,
    trim: true,
    default: '',
  },

  customer_name: {
    type: String,
    trim: true,
    default: '',
  },

  customer_phone: {
    type: String,
    trim: true,
    default: '',
  },

  table_number: {
    type: String,
    trim: true,
    default: '',
  },

  currency: {
    type: String,
    enum: ['RWF', 'USD', 'EUR', 'GBP'],
    default: 'RWF',
    uppercase: true,
  },

  line_items: {
    type: Array,
    of: {
      product_id: {
        type: ObjectId,
        required: true,
      },
      product_name: {
        type: String,
        required: true,
        trim: true,
      },
      sku: {
        type: String,
        trim: true,
        default: '',
      },
      quantity: {
        type: Number,
        required: true,
        min: 1,
      },
      unit_price: {
        type: Number,
        required: true,
        min: 0,
      },
      line_total: {
        type: Number,
        required: true,
        min: 0,
      },
      currency: {
        type: String,
        default: 'RWF',
        uppercase: true,
      },
      product_snapshot: {
        type: Object,
        default: () => ({}),
      },
    },
    default: () => [],
  },

  subtotal: {
    type: Number,
    required: true,
    min: 0,
    default: 0,
  },

  discount_amount: {
    type: Number,
    min: 0,
    default: 0,
  },

  tax_amount: {
    type: Number,
    min: 0,
    default: 0,
  },

  total: {
    type: Number,
    required: true,
    min: 0,
    default: 0,
  },

  payment_type: {
    type: String,
    enum: ['paid_in_full', 'partial', 'unpaid'],
    default: 'paid_in_full',
  },

  payment_status: {
    type: String,
    enum: ['paid', 'partial', 'unpaid'],
    default: 'paid',
  },

  payment_method: {
    type: String,
    enum: ['cash', 'momo', 'card', 'bank', 'other'],
    default: 'cash',
  },

  amount_paid: {
    type: Number,
    min: 0,
    default: 0,
  },

  balance_due: {
    type: Number,
    min: 0,
    default: 0,
  },

  payments: {
    type: Array,
    of: {
      method: { type: String, default: 'cash' },
      amount: { type: Number, default: 0 },
      paid_at: { type: Date, default: () => new Date() },
      reference: { type: String, default: '' },
    },
    default: () => [],
  },

  notes: {
    type: String,
    trim: true,
    default: '',
  },

  metadata: {
    type: Object,
    default: () => ({}),
  },
});

export class Order extends Model {
  static schema = OrderSchema;

  static timestamps = true;
  static strict = true;
  static serializeVirtuals = true;

  static hidden = [];
  static appends = ['displayTotal', 'isPaid'];

  static get collectionName() {
    return 'orders';
  }

  static nextNumber(prefix = 'MAV') {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mi = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const rand = Math.random().toString(36).slice(2, 8).toUpperCase();

    return `${prefix}-${yyyy}${mm}${dd}-${hh}${mi}${ss}-${rand}`;
  }

  static byNumber(orderNumber) {
    return this.query().where('order_number', String(orderNumber || '').trim().toUpperCase()).first();
  }

  static completed() {
    return this.query().where('status', 'completed');
  }

  static today() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);

    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    return this.query().where('createdAt', '>=', start).where('createdAt', '<', end);
  }

  getDisplayTotalAttribute() {
    const currency = this.get('currency') || 'RWF';
    const total = Number(this.get('total') || 0);

    try {
      return new Intl.NumberFormat('en-RW', {
        style: 'currency',
        currency,
        maximumFractionDigits: currency === 'RWF' ? 0 : 2,
      }).format(total);
    } catch {
      return `${currency} ${total.toLocaleString()}`;
    }
  }

  getIsPaidAttribute() {
    return String(this.get('payment_status') || '').toLowerCase() === 'paid';
  }

  markPaid(method = 'cash', amount = null) {
    const total = Number(this.get('total') || 0);
    const paid = amount === null ? total : Number(amount || 0);

    this
      .set('payment_type', paid >= total ? 'paid_in_full' : 'partial')
      .set('payment_status', paid >= total ? 'paid' : (paid > 0 ? 'partial' : 'unpaid'))
      .set('payment_method', method)
      .set('amount_paid', paid)
      .set('balance_due', Math.max(0, total - paid))
      .set('payments', [
        ...(this.get('payments') || []),
        {
          method,
          amount: paid,
          paid_at: new Date(),
        },
      ]);

    return this;
  }

  void(reason = '') {
    this
      .set('status', 'voided')
      .set('metadata', {
        ...(this.get('metadata') || {}),
        voidedAt: new Date(),
        voidReason: String(reason || '').trim(),
      });

    return this;
  }
}

Order.pre('validate', function () {
  if (!this.get('order_number')) this.set('order_number', Order.nextNumber());
  if (!this.get('source')) this.set('source', 'pos');
  if (!this.get('order_type')) this.set('order_type', 'sale');

  const currency = String(this.get('currency') || 'RWF').trim().toUpperCase();
  this.set('currency', currency);

  const lineItems = Array.isArray(this.get('line_items')) ? this.get('line_items') : [];
  const normalized = lineItems.map((item) => {
    const quantity = Math.max(1, Number(item.quantity || 1));
    const unitPrice = Math.max(0, Number(item.unit_price || 0));
    const lineTotal = Math.max(0, Number(item.line_total ?? quantity * unitPrice));

    return {
      ...item,
      quantity,
      unit_price: unitPrice,
      line_total: lineTotal,
      currency: String(item.currency || currency).trim().toUpperCase(),
    };
  });

  const subtotal = normalized.reduce((sum, item) => sum + Number(item.line_total || 0), 0);
  const discount = Math.min(subtotal, Math.max(0, Number(this.get('discount_amount') || 0)));
  const tax = Math.max(0, Number(this.get('tax_amount') || 0));
  const total = Math.max(0, subtotal - discount + tax);

  const paymentType = String(this.get('payment_type') || 'paid_in_full').trim().toLowerCase();
  const amountPaid = paymentType === 'paid_in_full'
    ? total
    : Math.max(0, Number(this.get('amount_paid') || 0));
  const balanceDue = Math.max(0, total - amountPaid);

  this
    .set('line_items', normalized)
    .set('subtotal', subtotal)
    .set('discount_amount', discount)
    .set('tax_amount', tax)
    .set('total', total)
    .set('amount_paid', amountPaid)
    .set('balance_due', balanceDue)
    .set('payment_status', balanceDue <= 0 ? 'paid' : (amountPaid > 0 ? 'partial' : 'unpaid'));

  if (!this.get('payments')?.length && amountPaid > 0) {
    this.set('payments', [
      {
        method: this.get('payment_method') || 'cash',
        amount: amountPaid,
        paid_at: new Date(),
      },
    ]);
  }
});

Model.register(Order);