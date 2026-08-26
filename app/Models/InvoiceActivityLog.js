// app/Models/InvoiceActivityLog.js

import { Model, ObjectId } from '#rawmongo';

const InvoiceActivityLogSchema = Object.freeze({
  invoice_id: { type: ObjectId, required: true },
  invoice_number: { type: String, trim: true, uppercase: true, default: '' },
  actor_id: { type: String, trim: true, default: '' },
  action: { type: String, required: true, trim: true, maxlength: 120 },
  before: { type: Object, default: null },
  after: { type: Object, default: null },
  details: { type: Object, default: () => ({}) },
  request_id: { type: String, trim: true, default: '' },
  ip: { type: String, trim: true, default: '', maxlength: 128 },
  user_agent: { type: String, trim: true, default: '', maxlength: 500 },
});

export default class InvoiceActivityLog extends Model {
  static schema = InvoiceActivityLogSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() {
    return 'invoice_activity_logs';
  }

  static forInvoice(invoiceOrId) {
    const id = invoiceOrId?.get?.('_id') || invoiceOrId?._id || invoiceOrId;
    return this.query().where('invoice_id', id).latest('createdAt');
  }
}

Model.register(InvoiceActivityLog);
export { InvoiceActivityLog };
