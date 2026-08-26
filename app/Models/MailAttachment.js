// app/Models/MailAttachment.js

import { Model, ObjectId } from '#rawmongo';

const MailAttachmentSchema = Object.freeze({
  message_id: { type: ObjectId, default: null },
  draft_token: { type: String, trim: true, default: '', maxlength: 200 },
  disk: { type: String, trim: true, default: 'private', maxlength: 64 },
  path: { type: String, required: true, trim: true, maxlength: 1000 },
  filename: { type: String, required: true, trim: true, maxlength: 255 },
  mime_type: { type: String, trim: true, default: 'application/octet-stream', maxlength: 255 },
  size: { type: Number, default: 0, min: 0 },
  sha256: { type: String, trim: true, default: '', maxlength: 128 },
  uploaded_by: { type: String, trim: true, default: '' },
  inline: { type: Boolean, default: false },
  content_id: { type: String, trim: true, default: '', maxlength: 500 },
  source: { type: String, enum: ['compose', 'inbound'], default: 'compose' },
  metadata: { type: Object, default: () => ({}) },
  deletedAt: { type: Date, default: null },
});

export class MailAttachment extends Model {
  static schema = MailAttachmentSchema;
  static timestamps = true;
  static strict = true;
  static softDeletes = true;
  static deletedAt = 'deletedAt';

  static get collectionName() { return 'mail_attachments'; }
  static forMessage(messageId) { return this.query().where('message_id', messageId); }
  static forDraft(token, userId = null) {
    const query = this.query().where('draft_token', String(token || ''));
    return userId ? query.where('uploaded_by', String(userId)) : query;
  }
}

Model.register(MailAttachment);
export default MailAttachment;
