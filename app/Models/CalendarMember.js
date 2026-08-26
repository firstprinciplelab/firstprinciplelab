// app/Models/CalendarMember.js

import { Model } from '#rawmongo';

const CalendarMemberSchema = Object.freeze({
  calendar_id: { type: String, required: true, trim: true },
  user_id: { type: String, required: true, trim: true },
  role: {
    type: String,
    enum: ['owner', 'manager', 'editor', 'viewer'],
    default: 'viewer',
  },
  status: {
    type: String,
    enum: ['invited', 'accepted', 'declined', 'revoked'],
    default: 'invited',
  },
  invited_by: { type: String, default: '' },
  invited_at: { type: Date, default: null },
  accepted_at: { type: Date, default: null },
  responded_at: { type: Date, default: null },
  active: { type: Boolean, default: true },
  metadata: { type: Object, default: () => ({}) },
  deletedAt: { type: Date, default: null },
});

export class CalendarMember extends Model {
  static schema = CalendarMemberSchema;
  static timestamps = true;
  static softDeletes = true;
  static strict = true;

  static get collectionName() {
    return 'calendar_members';
  }

  static active() {
    return this.query().where('active', true).where('status', 'accepted');
  }

  static forCalendar(calendarOrId) {
    const id = typeof calendarOrId === 'string'
      ? calendarOrId
      : String(calendarOrId?.get?.('_id') ?? calendarOrId?._id ?? calendarOrId?.id ?? '');
    return this.query().where('calendar_id', id).where('active', true);
  }

  static forUser(userOrId) {
    const id = typeof userOrId === 'string'
      ? userOrId
      : String(userOrId?.get?.('_id') ?? userOrId?._id ?? userOrId?.id ?? '');
    return this.query().where('user_id', id).where('active', true);
  }

  accept() {
    const now = new Date();
    return this
      .set('status', 'accepted')
      .set('active', true)
      .set('accepted_at', this.get('accepted_at') || now)
      .set('responded_at', now);
  }

  decline() {
    return this.set('status', 'declined').set('responded_at', new Date());
  }

  revoke() {
    return this.set('status', 'revoked').set('active', false).set('responded_at', new Date());
  }
}

Model.register(CalendarMember);
export default CalendarMember;
