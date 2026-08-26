// app/Models/CalendarEventAttendee.js

import { Model } from '#rawmongo';

const CalendarEventAttendeeSchema = Object.freeze({
  event_id: { type: String, required: true, trim: true },
  calendar_id: { type: String, required: true, trim: true },
  user_id: { type: String, required: true, trim: true },
  role: {
    type: String,
    enum: ['organizer', 'required', 'optional'],
    default: 'required',
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'declined', 'tentative', 'revoked'],
    default: 'pending',
  },
  invited_by: { type: String, default: '' },
  invited_at: { type: Date, default: null },
  responded_at: { type: Date, default: null },
  comment: { type: String, default: '', trim: true, maxlength: 1000 },
  active: { type: Boolean, default: true },
  metadata: { type: Object, default: () => ({}) },
  deletedAt: { type: Date, default: null },
});

export class CalendarEventAttendee extends Model {
  static schema = CalendarEventAttendeeSchema;
  static timestamps = true;
  static softDeletes = true;
  static strict = true;

  static get collectionName() {
    return 'calendar_event_attendees';
  }

  static forEvent(eventOrId) {
    const id = typeof eventOrId === 'string'
      ? eventOrId
      : String(eventOrId?.get?.('_id') ?? eventOrId?._id ?? eventOrId?.id ?? '');
    return this.query().where('event_id', id).where('active', true);
  }

  static forUser(userOrId) {
    const id = typeof userOrId === 'string'
      ? userOrId
      : String(userOrId?.get?.('_id') ?? userOrId?._id ?? userOrId?.id ?? '');
    return this.query().where('user_id', id).where('active', true);
  }

  respond(status, comment = '') {
    const allowed = new Set(['accepted', 'declined', 'tentative']);
    if (!allowed.has(status)) throw new Error('Invalid calendar invitation response.');
    return this
      .set('status', status)
      .set('comment', String(comment || '').trim().slice(0, 1000))
      .set('responded_at', new Date());
  }

  revoke() {
    return this.set('active', false).set('status', 'revoked').set('responded_at', new Date());
  }
}

Model.register(CalendarEventAttendee);
export default CalendarEventAttendee;
