// app/Models/MailMessage.js

import { Model, ObjectId } from '#rawmongo';

const addressObject = {
  address: { type: String, required: true, trim: true, lowercase: true, maxlength: 320 },
  name: { type: String, trim: true, default: '', maxlength: 180 },
  user_id: { type: String, trim: true, default: '' },
};

const MailMessageSchema = Object.freeze({
  thread_id: { type: ObjectId, default: null },
  direction: { type: String, enum: ['inbound', 'outbound', 'internal'], default: 'outbound' },
  status: {
    type: String,
    enum: ['draft', 'queued', 'scheduled', 'sending', 'sent', 'delivered', 'received', 'failed', 'bounced', 'cancelled'],
    default: 'draft',
  },
  provider: { type: String, trim: true, default: '' },
  provider_message_id: { type: String, trim: true, default: '', maxlength: 500 },
  idempotency_key: { type: String, trim: true, default: '', maxlength: 200 },
  message_id_header: { type: String, trim: true, default: '', maxlength: 1000 },
  in_reply_to: { type: String, trim: true, default: '', maxlength: 1000 },
  references: { type: Array, of: String, default: () => [] },

  from: { type: Object, of: addressObject, required: true },
  to: { type: Array, of: addressObject, default: () => [] },
  cc: { type: Array, of: addressObject, default: () => [] },
  bcc: { type: Array, of: addressObject, default: () => [] },
  reply_to: { type: Object, default: null },

  subject: { type: String, trim: true, default: '', maxlength: 500 },
  text: { type: String, default: '', maxlength: 2_000_000 },
  html: { type: String, default: '', maxlength: 4_000_000 },
  snippet: { type: String, trim: true, default: '', maxlength: 500 },
  headers: { type: Object, default: () => ({}) },
  metadata: { type: Object, default: () => ({}) },

  attachment_count: { type: Number, default: 0, min: 0 },
  has_attachments: { type: Boolean, default: false },
  size_bytes: { type: Number, default: 0, min: 0 },

  scheduled_at: { type: Date, default: null },
  sent_at: { type: Date, default: null },
  received_at: { type: Date, default: null },
  delivered_at: { type: Date, default: null },
  failed_at: { type: Date, default: null },
  failure_reason: { type: String, trim: true, default: '', maxlength: 2000 },

  created_by: { type: String, trim: true, default: '' },
  updated_by: { type: String, trim: true, default: '' },
  deletedAt: { type: Date, default: null },
});

export class MailMessage extends Model {
  static schema = MailMessageSchema;
  static timestamps = true;
  static strict = true;
  static softDeletes = true;
  static deletedAt = 'deletedAt';

  static get collectionName() { return 'mail_messages'; }

  static drafts() { return this.query().where('status', 'draft'); }
  static scheduled() { return this.query().where('status', 'scheduled'); }
  static byProviderId(id) { return this.query().where('provider_message_id', String(id || '')).first(); }
  static byMessageIdHeader(id) { return this.query().where('message_id_header', String(id || '')).first(); }

  thread() {
    const Thread = Model.resolve('MailThread');
    if (!Thread) throw new Error('MailThread model is not registered.');
    return this.belongsTo(Thread, 'thread_id');
  }

  attachments() {
    const Attachment = Model.resolve('MailAttachment');
    if (!Attachment) throw new Error('MailAttachment model is not registered.');
    return this.hasMany(Attachment, 'message_id');
  }
}

MailMessage.pre('validate', function () {
  const normalizeAddress = (entry) => ({
    address: String(entry?.address || entry?.email || '').trim().toLowerCase(),
    name: String(entry?.name || '').trim(),
    user_id: String(entry?.user_id || entry?.userId || '').trim(),
  });

  const from = normalizeAddress(this.get('from') || {});
  this.set('from', from);

  for (const field of ['to', 'cc', 'bcc']) {
    const list = Array.isArray(this.get(field)) ? this.get(field) : [];
    const seen = new Set();
    const normalized = [];
    for (const raw of list) {
      const item = normalizeAddress(raw);
      if (!item.address || seen.has(item.address)) continue;
      seen.add(item.address);
      normalized.push(item);
    }
    this.set(field, normalized);
  }

  const references = Array.isArray(this.get('references')) ? this.get('references') : [];
  this.set('references', [...new Set(references.map((value) => String(value || '').trim()).filter(Boolean))]);
  this.set('has_attachments', Number(this.get('attachment_count') || 0) > 0);
});

Model.register(MailMessage);
export default MailMessage;
