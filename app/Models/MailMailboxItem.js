// app/Models/MailMailboxItem.js

import { Model, ObjectId } from '#rawmongo';

const MailMailboxItemSchema = Object.freeze({
  user_id: { type: String, required: true, trim: true },
  message_id: { type: ObjectId, required: true },
  thread_id: { type: ObjectId, default: null },
  folder: {
    type: String,
    enum: ['inbox', 'sent', 'drafts', 'archive', 'spam', 'trash'],
    default: 'inbox',
  },
  previous_folder: { type: String, trim: true, default: '' },
  unread: { type: Boolean, default: true },
  starred: { type: Boolean, default: false },
  important: { type: Boolean, default: false },
  muted: { type: Boolean, default: false },
  labels: { type: Array, of: String, default: () => [] },
  snoozed_until: { type: Date, default: null },
  opened_at: { type: Date, default: null },
  trashed_at: { type: Date, default: null },
  deletedAt: { type: Date, default: null },
});

export class MailMailboxItem extends Model {
  static schema = MailMailboxItemSchema;
  static timestamps = true;
  static strict = true;
  static softDeletes = true;
  static deletedAt = 'deletedAt';

  static get collectionName() { return 'mail_mailbox_items'; }

  static forUser(userId) { return this.query().where('user_id', String(userId || '')); }
  static inFolder(userId, folder) { return this.forUser(userId).where('folder', String(folder || 'inbox')); }
  static unreadFor(userId) { return this.forUser(userId).where('unread', true).where('folder', '!=', 'trash'); }

  markRead() { this.set('unread', false).set('opened_at', this.get('opened_at') || new Date()); return this; }
  markUnread() { this.set('unread', true); return this; }
  star() { this.set('starred', true); return this; }
  unstar() { this.set('starred', false); return this; }
  moveTo(folder) {
    const current = String(this.get('folder') || 'inbox');
    if (folder === 'trash' && current !== 'trash') this.set('previous_folder', current).set('trashed_at', new Date());
    this.set('folder', folder);
    return this;
  }
  restore() {
    const previous = String(this.get('previous_folder') || 'inbox');
    this.set('folder', previous === 'trash' ? 'inbox' : previous).set('previous_folder', '').set('trashed_at', null);
    return this;
  }
}

MailMailboxItem.pre('validate', function () {
  const labels = Array.isArray(this.get('labels')) ? this.get('labels') : [];
  this.set('labels', [...new Set(labels.map((value) => String(value || '').trim().toLowerCase()).filter(Boolean))]);
});

Model.register(MailMailboxItem);
export default MailMailboxItem;
