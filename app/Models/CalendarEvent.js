// app/Models/CalendarEvent.js

import { Model } from '#rawmongo';

const EVENT_TYPES = Object.freeze([
  'meeting',
  'shift',
  'reservation',
  'maintenance',
  'inventory',
  'holiday',
  'personal',
  'promotion',
  'other',
]);

const EVENT_STATUSES = Object.freeze(['draft', 'tentative', 'confirmed', 'cancelled', 'completed']);
const EVENT_VISIBILITIES = Object.freeze(['private', 'attendees', 'calendar', 'public']);
const RECURRENCE_FREQUENCIES = Object.freeze(['none', 'daily', 'weekly', 'monthly', 'yearly']);

const CalendarEventSchema = Object.freeze({
  calendar_id: { type: String, required: true, trim: true },
  organizer_id: { type: String, required: true, trim: true },
  owner_id: { type: String, default: '', trim: true },

  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 180,
  },

  type: {
    type: String,
    enum: EVENT_TYPES,
    default: 'meeting',
  },

  // Backward-compatible label consumed by the original FullCalendar UI.
  calendar: {
    type: String,
    default: 'Business',
    trim: true,
    maxlength: 120,
  },

  visibility: {
    type: String,
    enum: EVENT_VISIBILITIES,
    default: 'calendar',
  },

  status: {
    type: String,
    enum: EVENT_STATUSES,
    default: 'confirmed',
  },

  start: { type: Date, required: true },
  end: { type: Date, default: null },
  allDay: { type: Boolean, default: false },

  timezone: {
    type: String,
    default: 'Africa/Kigali',
    trim: true,
    maxlength: 100,
  },

  url: {
    type: String,
    trim: true,
    default: '',
    maxlength: 500,
  },

  location: {
    type: String,
    trim: true,
    default: '',
    maxlength: 220,
  },

  description: {
    type: String,
    trim: true,
    default: '',
    maxlength: 8000,
  },

  color: {
    type: String,
    default: '',
    trim: true,
    maxlength: 32,
  },

  attendee_ids: {
    type: Array,
    of: String,
    default: () => [],
  },

  attendee_count: { type: Number, default: 0 },

  recurrence: {
    type: Object,
    default: () => ({
      frequency: 'none',
      interval: 1,
      by_weekday: [],
      until: null,
      count: null,
    }),
  },

  recurrence_exceptions: {
    type: Array,
    of: String,
    default: () => [],
  },

  reminders: {
    type: Array,
    of: Number,
    default: () => [15],
  },

  version: { type: Number, default: 1 },
  sequence: { type: Number, default: 0 },

  created_by: { type: String, default: '' },
  updated_by: { type: String, default: '' },
  cancelled_by: { type: String, default: '' },
  cancelled_at: { type: Date, default: null },
  completed_by: { type: String, default: '' },
  completed_at: { type: Date, default: null },

  metadata: { type: Object, default: () => ({}) },
  deletedAt: { type: Date, default: null },
});

function normalizeStringArray(value) {
  const input = Array.isArray(value)
    ? value
    : String(value || '').split(',');

  return [...new Set(input.map((entry) => String(entry || '').trim()).filter(Boolean))];
}

function normalizeRecurrence(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const frequency = RECURRENCE_FREQUENCIES.includes(String(raw.frequency || '').toLowerCase())
    ? String(raw.frequency).toLowerCase()
    : 'none';

  const interval = Math.max(1, Math.min(365, Number(raw.interval || 1) || 1));
  const byWeekday = normalizeStringArray(raw.by_weekday || raw.byWeekday)
    .map((item) => item.slice(0, 2).toUpperCase())
    .filter((item) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].includes(item));

  const until = raw.until ? new Date(raw.until) : null;
  const validUntil = until && !Number.isNaN(until.getTime()) ? until : null;
  const count = raw.count == null || raw.count === ''
    ? null
    : Math.max(1, Math.min(10_000, Number(raw.count) || 1));

  return {
    frequency,
    interval,
    by_weekday: byWeekday,
    until: validUntil,
    count,
  };
}

export class CalendarEvent extends Model {
  static schema = CalendarEventSchema;
  static timestamps = true;
  static softDeletes = true;
  static strict = true;
  static serializeVirtuals = true;

  static eventTypes = EVENT_TYPES;
  static statuses = EVENT_STATUSES;
  static visibilities = EVENT_VISIBILITIES;
  static recurrenceFrequencies = RECURRENCE_FREQUENCIES;

  static get collectionName() {
    return 'calendar_events';
  }

  static active() {
    return this.query().whereIn('status', ['draft', 'tentative', 'confirmed', 'completed']);
  }

  static forCalendar(calendarOrId) {
    const id = typeof calendarOrId === 'string'
      ? calendarOrId
      : String(calendarOrId?.get?.('_id') ?? calendarOrId?._id ?? calendarOrId?.id ?? '');
    return this.query().where('calendar_id', id);
  }

  static forOrganizer(userOrId) {
    const id = typeof userOrId === 'string'
      ? userOrId
      : String(userOrId?.get?.('_id') ?? userOrId?._id ?? userOrId?.id ?? '');
    return this.query().where('organizer_id', id);
  }

  static normalizeAttendeeIds(value) {
    return normalizeStringArray(value);
  }

  static normalizeRecurrence(value) {
    return normalizeRecurrence(value);
  }

  cancel(actorId = '') {
    const now = new Date();
    return this
      .set('status', 'cancelled')
      .set('cancelled_at', now)
      .set('cancelled_by', String(actorId || ''));
  }

  complete(actorId = '') {
    const now = new Date();
    return this
      .set('status', 'completed')
      .set('completed_at', now)
      .set('completed_by', String(actorId || ''));
  }
}

CalendarEvent.pre('validate', function () {
  const title = String(this.get('title') || '').trim();
  if (title) this.set('title', title);

  const start = this.get('start') ? new Date(this.get('start')) : null;
  const end = this.get('end') ? new Date(this.get('end')) : null;

  if (start && !Number.isNaN(start.getTime())) this.set('start', start);
  if (end && !Number.isNaN(end.getTime())) this.set('end', end);
  if (start && end && end.getTime() < start.getTime()) this.set('end', start);

  const attendeeIds = CalendarEvent.normalizeAttendeeIds(this.get('attendee_ids'));
  this.set('attendee_ids', attendeeIds);
  this.set('attendee_count', attendeeIds.length);
  this.set('recurrence', CalendarEvent.normalizeRecurrence(this.get('recurrence')));

  const reminders = [...new Set((Array.isArray(this.get('reminders')) ? this.get('reminders') : [this.get('reminders')])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value >= 0 && value <= 60 * 24 * 30))]
    .sort((a, b) => a - b);
  this.set('reminders', reminders);
});

Model.register(CalendarEvent);

export {
  EVENT_TYPES,
  EVENT_STATUSES,
  EVENT_VISIBILITIES,
  RECURRENCE_FREQUENCIES,
};
export default CalendarEvent;
