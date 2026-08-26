// app/Models/InvoiceDelivery.js

import { Model, ObjectId } from '#rawmongo';

const InvoiceDeliverySchema = Object.freeze({
  invoice_id: { type: ObjectId, required: true },
  invoice_number: { type: String, required: true, trim: true, uppercase: true },
  channel: { type: String, enum: ['email', 'download', 'print'], default: 'email' },
  recipient: { type: String, trim: true, lowercase: true, default: '', maxlength: 320 },
  recipient_name: { type: String, trim: true, default: '', maxlength: 180 },
  subject: { type: String, trim: true, default: '', maxlength: 500 },
  provider: { type: String, trim: true, default: '', maxlength: 80 },
  provider_message_id: { type: String, trim: true, default: '', maxlength: 500 },
  status: {
    type: String,
    enum: ['queued', 'sent', 'delivered', 'failed', 'bounced', 'downloaded', 'printed'],
    default: 'queued',
  },
  idempotency_key: { type: String, trim: true, default: '', maxlength: 240 },
  sent_at: { type: Date, default: null },
  delivered_at: { type: Date, default: null },
  failed_at: { type: Date, default: null },
  failure_reason: { type: String, trim: true, default: '', maxlength: 2000 },
  recorded_by: { type: String, trim: true, default: '' },
  metadata: { type: Object, default: () => ({}) },
});

export default class InvoiceDelivery extends Model {
  static schema = InvoiceDeliverySchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() {
    return 'invoice_deliveries';
  }

  static forInvoice(invoiceOrId) {
    const id = invoiceOrId?.get?.('_id') || invoiceOrId?._id || invoiceOrId;
    return this.query().where('invoice_id', id).latest('createdAt');
  }
}

Model.register(InvoiceDelivery);
export { InvoiceDelivery };
