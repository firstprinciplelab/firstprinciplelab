// app/Models/MailActivityLog.js

import { Model, ObjectId } from '#rawmongo';

const MailActivityLogSchema = Object.freeze({
  actor_id: { type: String, trim: true, default: '' },
  action: { type: String, required: true, trim: true, maxlength: 120 },
  message_id: { type: ObjectId, default: null },
  thread_id: { type: ObjectId, default: null },
  mailbox_item_id: { type: ObjectId, default: null },
  before: { type: Object, default: null },
  after: { type: Object, default: null },
  details: { type: Object, default: () => ({}) },
  request_id: { type: String, trim: true, default: '', maxlength: 200 },
  ip: { type: String, trim: true, default: '', maxlength: 100 },
  user_agent: { type: String, trim: true, default: '', maxlength: 500 },
});

export class MailActivityLog extends Model {
  static schema = MailActivityLogSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() { return 'mail_activity_logs'; }
  static forMessage(messageId) { return this.query().where('message_id', messageId).latest('createdAt'); }
}

Model.register(MailActivityLog);
export default MailActivityLog;
