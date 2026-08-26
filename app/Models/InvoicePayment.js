// app/Models/InvoicePayment.js

import { Model, ObjectId } from '#rawmongo';

const InvoicePaymentSchema = Object.freeze({
  invoice_id: { type: ObjectId, required: true },
  invoice_number: { type: String, required: true, trim: true, uppercase: true },
  order_id: { type: ObjectId, default: null },
  amount: { type: Number, required: true, min: 0.000001 },
  currency: { type: String, enum: ['RWF', 'USD', 'EUR', 'GBP'], default: 'RWF', uppercase: true },
  method: {
    type: String,
    enum: ['cash', 'mobile_money', 'card', 'bank_transfer', 'credit', 'other'],
    default: 'cash',
  },
  reference: { type: String, trim: true, default: '', maxlength: 240 },
  notes: { type: String, trim: true, default: '', maxlength: 4000 },
  paid_at: { type: Date, default: () => new Date() },
  status: {
    type: String,
    enum: ['pending', 'posted', 'failed', 'reversed'],
    default: 'pending',
  },
  idempotency_key: { type: String, trim: true, default: '', maxlength: 240 },
  recorded_by: { type: String, trim: true, default: '' },
  posted_at: { type: Date, default: null },
  failed_at: { type: Date, default: null },
  failure_reason: { type: String, trim: true, default: '', maxlength: 2000 },
  reversed_at: { type: Date, default: null },
  reversed_by: { type: String, trim: true, default: '' },
  reversal_reason: { type: String, trim: true, default: '', maxlength: 2000 },
  metadata: { type: Object, default: () => ({}) },
});

export default class InvoicePayment extends Model {
  static schema = InvoicePaymentSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() {
    return 'invoice_payments';
  }

  static forInvoice(invoiceOrId) {
    const id = invoiceOrId?.get?.('_id') || invoiceOrId?._id || invoiceOrId;
    return this.query().where('invoice_id', id).latest('paid_at');
  }
}

Model.register(InvoicePayment);
export { InvoicePayment };
