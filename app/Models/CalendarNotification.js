// app/Models/CalendarNotification.js

import { Model } from '#rawmongo';

const CalendarNotificationSchema = Object.freeze({
  user_id: { type: String, required: true, trim: true },
  type: {
    type: String,
    enum: ['calendar_invitation', 'event_invitation', 'event_updated', 'event_cancelled', 'event_reminder'],
    default: 'event_updated',
  },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  message: { type: String, default: '', trim: true, maxlength: 2000 },
  calendar_id: { type: String, default: '', trim: true },
  event_id: { type: String, default: '', trim: true },
  actor_id: { type: String, default: '', trim: true },
  read_at: { type: Date, default: null },
  metadata: { type: Object, default: () => ({}) },
  expires_at: { type: Date, default: null },
});

export class CalendarNotification extends Model {
  static schema = CalendarNotificationSchema;
  static timestamps = true;
  static strict = true;

  static get collectionName() {
    return 'calendar_notifications';
  }

  static unreadFor(userOrId) {
    const id = typeof userOrId === 'string'
      ? userOrId
      : String(userOrId?.get?.('_id') ?? userOrId?._id ?? userOrId?.id ?? '');
    return this.query().where('user_id', id).where('read_at', null).latest('createdAt');
  }

  markRead() {
    return this.set('read_at', this.get('read_at') || new Date());
  }
}

Model.register(CalendarNotification);
export default CalendarNotification;
