// app/Models/MailAlias.js

import { Model } from '#rawmongo';

const MailAliasSchema = Object.freeze({
  user_id: { type: String, required: true, trim: true },
  address: { type: String, required: true, trim: true, lowercase: true, maxlength: 320 },
  display_name: { type: String, trim: true, default: '', maxlength: 180 },
  primary: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
  verified_at: { type: Date, default: null },
  metadata: { type: Object, default: () => ({}) },
});

export class MailAlias extends Model {
  static schema = MailAliasSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() { return 'mail_aliases'; }
  static byAddress(address) { return this.query().where('address', String(address || '').trim().toLowerCase()).where('active', true).first(); }
  static forUser(userId) { return this.query().where('user_id', String(userId || '')).where('active', true); }
}

MailAlias.pre('validate', function () {
  this.set('address', String(this.get('address') || '').trim().toLowerCase());
});

Model.register(MailAlias);
export default MailAlias;
