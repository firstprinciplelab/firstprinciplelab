// app/Models/Calendar.js

import { Model } from '#rawmongo';

const CALENDAR_KINDS = Object.freeze(['personal', 'public', 'team', 'resource']);
const CALENDAR_VISIBILITIES = Object.freeze(['private', 'shared', 'team', 'public']);
const MEMBER_ROLES = Object.freeze(['owner', 'manager', 'editor', 'viewer']);

const CalendarSchema = Object.freeze({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 120,
  },

  slug: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    minlength: 3,
    maxlength: 160,
    match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  },

  description: {
    type: String,
    trim: true,
    default: '',
    maxlength: 2000,
  },

  owner_id: {
    type: String,
    required: true,
    trim: true,
  },

  system_key: {
    type: String,
    enum: ['', 'private', 'public'],
    default: '',
  },

  kind: {
    type: String,
    enum: CALENDAR_KINDS,
    default: 'personal',
  },

  visibility: {
    type: String,
    enum: CALENDAR_VISIBILITIES,
    default: 'private',
  },

  color: {
    type: String,
    default: 'primary',
    trim: true,
    maxlength: 32,
  },

  timezone: {
    type: String,
    default: 'Africa/Kigali',
    trim: true,
    maxlength: 100,
  },

  default_event_visibility: {
    type: String,
    enum: ['private', 'attendees', 'calendar', 'public'],
    default: 'calendar',
  },

  default_member_role: {
    type: String,
    enum: MEMBER_ROLES,
    default: 'viewer',
  },

  active: {
    type: Boolean,
    default: true,
  },

  settings: {
    type: Object,
    default: () => ({
      allow_member_invites: false,
      allow_member_event_creation: true,
      show_declined_events: false,
      week_start: 1,
    }),
  },

  created_by: {
    type: String,
    default: '',
  },

  updated_by: {
    type: String,
    default: '',
  },

  archived_by: {
    type: String,
    default: '',
  },

  archived_at: {
    type: Date,
    default: null,
  },

  deletedAt: {
    type: Date,
    default: null,
  },
});

function normalizeSlug(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160);
}

export class Calendar extends Model {
  static schema = CalendarSchema;
  static timestamps = true;
  static softDeletes = true;
  static strict = true;
  static serializeVirtuals = true;

  static get collectionName() {
    return 'calendars';
  }

  static active() {
    return this.query().where('active', true).where('archived_at', null);
  }

  static ownedBy(userOrId) {
    const id = typeof userOrId === 'string'
      ? userOrId
      : String(userOrId?.get?.('_id') ?? userOrId?._id ?? userOrId?.id ?? '');
    return this.active().where('owner_id', id);
  }

  static bySlug(slug) {
    return this.active().where('slug', normalizeSlug(slug)).first();
  }

  static normalizeSlug(value) {
    return normalizeSlug(value);
  }

  isOwner(userOrId) {
    const id = typeof userOrId === 'string'
      ? userOrId
      : String(userOrId?.get?.('_id') ?? userOrId?._id ?? userOrId?.id ?? '');
    return !!id && String(this.get('owner_id') || '') === id;
  }

  archive(actorId = '') {
    return this
      .set('active', false)
      .set('archived_at', new Date())
      .set('archived_by', String(actorId || ''));
  }
}

Calendar.pre('validate', function () {
  const name = String(this.get('name') || '').trim();
  if (name) this.set('name', name);

  const slug = normalizeSlug(this.get('slug') || name);
  if (slug) this.set('slug', slug);

  const timezone = String(this.get('timezone') || 'Africa/Kigali').trim();
  this.set('timezone', timezone || 'Africa/Kigali');
});

Model.register(Calendar);

export { CALENDAR_KINDS, CALENDAR_VISIBILITIES, MEMBER_ROLES };
export default Calendar;
