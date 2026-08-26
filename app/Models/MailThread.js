// app/Models/MailThread.js

import { Model, ObjectId } from '#rawmongo';

const MailThreadSchema = Object.freeze({
  subject: { type: String, trim: true, default: '', maxlength: 500 },
  normalized_subject: { type: String, trim: true, lowercase: true, default: '', maxlength: 500 },
  participant_addresses: { type: Array, of: String, default: () => [] },
  participant_user_ids: { type: Array, of: String, default: () => [] },
  last_message_id: { type: ObjectId, default: null },
  last_message_at: { type: Date, default: null },
  message_count: { type: Number, default: 0, min: 0 },
  snippet: { type: String, trim: true, default: '', maxlength: 500 },
  created_by: { type: String, trim: true, default: '' },
  active: { type: Boolean, default: true },
  metadata: { type: Object, default: () => ({}) },
});

export class MailThread extends Model {
  static schema = MailThreadSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() { return 'mail_threads'; }

  static active() { return this.query().where('active', true); }

  static normalizeSubject(value) {
    return String(value || '')
      .replace(/^\s*((re|fw|fwd)\s*:\s*)+/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
      .slice(0, 500);
  }

  messages() {
    const Message = Model.resolve('MailMessage');
    if (!Message) throw new Error('MailMessage model is not registered.');
    return this.hasMany(Message, 'thread_id');
  }
}

MailThread.pre('validate', function () {
  this.set('normalized_subject', MailThread.normalizeSubject(this.get('subject')));
  const addresses = Array.isArray(this.get('participant_addresses')) ? this.get('participant_addresses') : [];
  this.set('participant_addresses', [...new Set(addresses.map((value) => String(value || '').trim().toLowerCase()).filter(Boolean))]);
  const users = Array.isArray(this.get('participant_user_ids')) ? this.get('participant_user_ids') : [];
  this.set('participant_user_ids', [...new Set(users.map((value) => String(value || '').trim()).filter(Boolean))]);
});

Model.register(MailThread);
export default MailThread;
