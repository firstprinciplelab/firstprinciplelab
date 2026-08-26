// app/Models/MailDeliveryEvent.js

import { Model, ObjectId } from '#rawmongo';

const MailDeliveryEventSchema = Object.freeze({
  event_key: { type: String, trim: true, default: '', maxlength: 200 },
  message_id: { type: ObjectId, default: null },
  provider: { type: String, trim: true, default: '' },
  provider_message_id: { type: String, trim: true, default: '', maxlength: 500 },
  event_type: { type: String, trim: true, required: true, maxlength: 80 },
  recipient: { type: String, trim: true, lowercase: true, default: '', maxlength: 320 },
  severity: { type: String, enum: ['info', 'warning', 'error'], default: 'info' },
  occurred_at: { type: Date, default: () => new Date() },
  payload: { type: Object, default: () => ({}) },
});

export class MailDeliveryEvent extends Model {
  static schema = MailDeliveryEventSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() { return 'mail_delivery_events'; }
  static forMessage(messageId) { return this.query().where('message_id', messageId).latest('occurred_at'); }
}

Model.register(MailDeliveryEvent);
export default MailDeliveryEvent;
