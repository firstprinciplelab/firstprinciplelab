// app/Models/MailLabel.js

import { Model } from '#rawmongo';

const MailLabelSchema = Object.freeze({
  user_id: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 80 },
  color: { type: String, trim: true, default: 'primary', maxlength: 40 },
  order: { type: Number, default: 0 },
  system: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
});

export class MailLabel extends Model {
  static schema = MailLabelSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() { return 'mail_labels'; }
  static forUser(userId) { return this.query().where('user_id', String(userId || '')).where('active', true); }
  static slugify(value) {
    return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  }
}

MailLabel.pre('validate', function () {
  this.set('slug', MailLabel.slugify(this.get('slug') || this.get('name')));
});

Model.register(MailLabel);
export default MailLabel;
