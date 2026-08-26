// app/Services/Calendar/CalendarAccessService.js

import CalendarMember from '#models/CalendarMember.js';
import CalendarEventAttendee from '#models/CalendarEventAttendee.js';

function value(model, key, fallback = undefined) {
  if (!model) return fallback;
  if (typeof model.get === 'function') {
    const current = model.get(key);
    return current === undefined ? fallback : current;
  }
  return model[key] === undefined ? fallback : model[key];
}

function idOf(model) {
  return String(value(model, '_id', value(model, 'id', '')) || '');
}

function userId(user) {
  return String(value(user, '_id', value(user, 'id', value(user, 'sub', ''))) || '');
}

function userRole(user) {
  return String(value(user, 'role', '') || '').trim().toLowerCase();
}

function isStaffRole(role) {
  return ['staff', 'manager', 'admin', 'super-admin'].includes(String(role || '').toLowerCase());
}

function isAdminRole(role) {
  return ['admin', 'super-admin'].includes(String(role || '').toLowerCase());
}

function httpError(statusCode, message, code = 'calendar_forbidden', details = null) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.status = statusCode;
  error.code = code;
  if (details) error.details = details;
  return error;
}

export class CalendarAccessService {
  constructor({ access = null, logger = console } = {}) {
    this.access = access;
    this.logger = logger || console;
    this._memberCache = new Map();
    this._attendeeCache = new Map();
  }

  static value = value;
  static idOf = idOf;
  static userId = userId;
  static userRole = userRole;

  isAdmin(user) {
    return isAdminRole(userRole(user));
  }

  isStaff(user) {
    return isStaffRole(userRole(user));
  }

  async member(calendar, user) {
    const calendarId = idOf(calendar);
    const uid = userId(user);
    if (!calendarId || !uid) return null;

    const cacheKey = `${calendarId}:${uid}`;
    if (this._memberCache.has(cacheKey)) return this._memberCache.get(cacheKey);

    const member = await CalendarMember
      .query()
      .where('calendar_id', calendarId)
      .where('user_id', uid)
      .where('active', true)
      .first();
    this._memberCache.set(cacheKey, member || null);
    return member || null;
  }

  async attendee(event, user) {
    const eventId = idOf(event);
    const uid = userId(user);
    if (!eventId || !uid) return null;

    const cacheKey = `${eventId}:${uid}`;
    if (this._attendeeCache.has(cacheKey)) return this._attendeeCache.get(cacheKey);

    const attendee = await CalendarEventAttendee
      .query()
      .where('event_id', eventId)
      .where('user_id', uid)
      .where('active', true)
      .first();
    this._attendeeCache.set(cacheKey, attendee || null);
    return attendee || null;
  }

  invalidateCalendarMember(calendarId, uid = null) {
    const prefix = `${String(calendarId || '')}:`;
    for (const key of this._memberCache.keys()) {
      if (key.startsWith(prefix) && (!uid || key === `${calendarId}:${uid}`)) this._memberCache.delete(key);
    }
  }

  invalidateEventAttendee(eventId, uid = null) {
    const prefix = `${String(eventId || '')}:`;
    for (const key of this._attendeeCache.keys()) {
      if (key.startsWith(prefix) && (!uid || key === `${eventId}:${uid}`)) this._attendeeCache.delete(key);
    }
  }

  async canAbility(user, ability, context = {}) {
    if (!user || !ability || !this.access?.can) return false;
    try {
      return !!(await this.access.can(user, ability, context.subject || null, context));
    } catch {
      return false;
    }
  }

  async canViewCalendar(user, calendar) {
    if (!calendar || value(calendar, 'active', true) === false || value(calendar, 'archived_at', null)) return false;

    const visibility = String(value(calendar, 'visibility', 'private') || 'private').toLowerCase();
    if (visibility === 'public') return true;
    if (!user) return false;
    if (this.isAdmin(user)) return true;

    const uid = userId(user);
    if (!uid) return false;
    if (String(value(calendar, 'owner_id', '')) === uid) return true;

    if (visibility === 'team' && this.isStaff(user)) return true;

    const membership = await this.member(calendar, user);
    return !!membership && value(membership, 'status', '') === 'accepted';
  }

  async canManageCalendar(user, calendar) {
    if (!user || !calendar) return false;
    if (this.isAdmin(user)) return true;

    const uid = userId(user);
    if (String(value(calendar, 'owner_id', '')) === uid) return true;

    const membership = await this.member(calendar, user);
    if (!membership || value(membership, 'status', '') !== 'accepted') return false;
    return ['owner', 'manager'].includes(String(value(membership, 'role', '')).toLowerCase());
  }

  async canCreateEvent(user, calendar) {
    if (!user || !calendar || !(await this.canViewCalendar(user, calendar))) return false;
    if (this.isAdmin(user)) return true;

    const uid = userId(user);
    if (String(value(calendar, 'owner_id', '')) === uid) return true;

    const membership = await this.member(calendar, user);
    if (!membership || value(membership, 'status', '') !== 'accepted') {
      return String(value(calendar, 'visibility', '')).toLowerCase() === 'team' && this.isStaff(user);
    }

    return ['owner', 'manager', 'editor'].includes(String(value(membership, 'role', '')).toLowerCase());
  }

  async canViewEvent(user, event, calendar = null) {
    if (!event || String(value(event, 'status', '')).toLowerCase() === 'cancelled') return false;

    const visibility = String(value(event, 'visibility', 'calendar') || 'calendar').toLowerCase();
    if (visibility === 'public' && calendar && String(value(calendar, 'visibility', '')).toLowerCase() === 'public') {
      return true;
    }

    if (!user) return false;
    if (this.isAdmin(user)) return true;

    const uid = userId(user);
    if (!uid) return false;

    if (String(value(event, 'organizer_id', value(event, 'created_by', ''))) === uid) return true;
    if (String(value(event, 'owner_id', '')) === uid) return true;

    const attendeeIds = Array.isArray(value(event, 'attendee_ids', [])) ? value(event, 'attendee_ids', []) : [];
    if (attendeeIds.map(String).includes(uid)) return true;

    if (visibility === 'private') return false;
    if (visibility === 'attendees') return false;

    return calendar ? this.canViewCalendar(user, calendar) : false;
  }

  async canEditEvent(user, event, calendar) {
    if (!user || !event || !calendar) return false;
    if (this.isAdmin(user)) return true;

    const uid = userId(user);
    if (String(value(event, 'organizer_id', value(event, 'created_by', ''))) === uid) return true;
    if (String(value(calendar, 'owner_id', '')) === uid) return true;

    const membership = await this.member(calendar, user);
    if (!membership || value(membership, 'status', '') !== 'accepted') return false;
    return ['owner', 'manager', 'editor'].includes(String(value(membership, 'role', '')).toLowerCase());
  }

  async canDeleteEvent(user, event, calendar) {
    if (!user || !event || !calendar) return false;
    if (this.isAdmin(user)) return true;

    const uid = userId(user);
    if (String(value(event, 'organizer_id', value(event, 'created_by', ''))) === uid) return true;
    if (String(value(calendar, 'owner_id', '')) === uid) return true;

    const membership = await this.member(calendar, user);
    if (!membership || value(membership, 'status', '') !== 'accepted') return false;
    return ['owner', 'manager'].includes(String(value(membership, 'role', '')).toLowerCase());
  }

  async assertViewCalendar(user, calendar) {
    if (!(await this.canViewCalendar(user, calendar))) {
      throw httpError(403, 'You do not have access to this calendar.', 'calendar_access_denied');
    }
    return calendar;
  }

  async assertManageCalendar(user, calendar) {
    if (!(await this.canManageCalendar(user, calendar))) {
      throw httpError(403, 'You do not have permission to manage this calendar.', 'calendar_manage_denied');
    }
    return calendar;
  }

  async assertCreateEvent(user, calendar) {
    if (!(await this.canCreateEvent(user, calendar))) {
      throw httpError(403, 'You do not have permission to create events on this calendar.', 'calendar_event_create_denied');
    }
    return calendar;
  }

  async assertViewEvent(user, event, calendar) {
    if (!(await this.canViewEvent(user, event, calendar))) {
      // Deliberately use 404 to avoid leaking event existence by URL.
      throw httpError(404, 'Event not found.', 'calendar_event_not_found');
    }
    return event;
  }

  async assertEditEvent(user, event, calendar) {
    if (!(await this.canEditEvent(user, event, calendar))) {
      throw httpError(403, 'You do not have permission to edit this event.', 'calendar_event_update_denied');
    }
    return event;
  }

  async assertDeleteEvent(user, event, calendar) {
    if (!(await this.canDeleteEvent(user, event, calendar))) {
      throw httpError(403, 'You do not have permission to delete this event.', 'calendar_event_delete_denied');
    }
    return event;
  }
}

export { value, idOf, userId, userRole, isStaffRole, isAdminRole, httpError };
export default CalendarAccessService;
