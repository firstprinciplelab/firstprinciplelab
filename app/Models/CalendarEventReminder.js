// app/Models/CalendarEventReminder.js

import { Model } from '#rawmongo';

const CalendarEventReminderSchema = Object.freeze({
  event_id: { type: String, required: true, trim: true },
  calendar_id: { type: String, required: true, trim: true },
  user_id: { type: String, required: true, trim: true },
  channel: {
    type: String,
    enum: ['in_app', 'ws', 'email'],
    default: 'in_app',
  },
  minutes_before: { type: Number, required: true, default: 15 },
  remind_at: { type: Date, required: true },
  status: {
    type: String,
    enum: ['pending', 'processing', 'sent', 'failed', 'cancelled'],
    default: 'pending',
  },
  attempts: { type: Number, default: 0 },
  available_at: { type: Date, default: null },
  lease_until: { type: Date, default: null },
  sent_at: { type: Date, default: null },
  last_error: { type: String, default: '', maxlength: 2000 },
  metadata: { type: Object, default: () => ({}) },
  deletedAt: { type: Date, default: null },
});

export class CalendarEventReminder extends Model {
  static schema = CalendarEventReminderSchema;
  static timestamps = true;
  static softDeletes = true;
  static strict = true;

  static get collectionName() {
    return 'calendar_event_reminders';
  }

  static pending() {
    return this.query().where('status', 'pending');
  }

  static forEvent(eventOrId) {
    const id = typeof eventOrId === 'string'
      ? eventOrId
      : String(eventOrId?.get?.('_id') ?? eventOrId?._id ?? eventOrId?.id ?? '');
    return this.query().where('event_id', id);
  }
}

Model.register(CalendarEventReminder);
export default CalendarEventReminder;
