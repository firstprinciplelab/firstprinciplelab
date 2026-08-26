// app/Models/CalendarActivityLog.js

import { Model } from '#rawmongo';

const CalendarActivityLogSchema = Object.freeze({
  calendar_id: { type: String, required: true, trim: true },
  event_id: { type: String, default: '', trim: true },
  actor_id: { type: String, required: true, trim: true },
  action: { type: String, required: true, trim: true, maxlength: 120 },
  summary: { type: String, default: '', trim: true, maxlength: 500 },
  before: { type: Object, default: () => ({}) },
  after: { type: Object, default: () => ({}) },
  changes: { type: Object, default: () => ({}) },
  request_id: { type: String, default: '', maxlength: 160 },
  ip: { type: String, default: '', maxlength: 80 },
  user_agent: { type: String, default: '', maxlength: 500 },
  metadata: { type: Object, default: () => ({}) },
});

export class CalendarActivityLog extends Model {
  static schema = CalendarActivityLogSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() {
    return 'calendar_activity_logs';
  }

  static forEvent(eventOrId) {
    const id = typeof eventOrId === 'string'
      ? eventOrId
      : String(eventOrId?.get?.('_id') ?? eventOrId?._id ?? eventOrId?.id ?? '');
    return this.query().where('event_id', id).latest('createdAt');
  }

  static forCalendar(calendarOrId) {
    const id = typeof calendarOrId === 'string'
      ? calendarOrId
      : String(calendarOrId?.get?.('_id') ?? calendarOrId?._id ?? calendarOrId?.id ?? '');
    return this.query().where('calendar_id', id).latest('createdAt');
  }
}

Model.register(CalendarActivityLog);
export default CalendarActivityLog;
