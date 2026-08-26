// app/Services/Calendar/CalendarService.js

import { randomUUID } from 'node:crypto';

import Calendar from '#models/Calendar.js';
import CalendarMember from '#models/CalendarMember.js';
import CalendarEvent from '#models/CalendarEvent.js';
import CalendarEventAttendee from '#models/CalendarEventAttendee.js';
import CalendarEventReminder from '#models/CalendarEventReminder.js';
import CalendarActivityLog from '#models/CalendarActivityLog.js';
import CalendarNotification from '#models/CalendarNotification.js';
import { User } from '#models/User.js';

import CalendarAccessService, {
  value,
  idOf,
  userId,
  userRole,
  isStaffRole,
  httpError,
} from './CalendarAccessService.js';
import CalendarRecurrenceService from './CalendarRecurrenceService.js';
import CalendarActivityService from './CalendarActivityService.js';
import CalendarRealtimeService from './CalendarRealtimeService.js';
import CalendarReminderService from './CalendarReminderService.js';

const DEFAULT_TIMEZONE = process.env.CALENDAR_TIMEZONE || 'Africa/Kigali';
const QUERY_LIMIT = Math.max(100, Math.min(10_000, Number(process.env.CALENDAR_QUERY_LIMIT || 2500) || 2500));
const CALENDAR_LIMIT = Math.max(20, Math.min(1000, Number(process.env.CALENDAR_LIST_LIMIT || 300) || 300));
const USER_LIMIT = Math.max(20, Math.min(5000, Number(process.env.CALENDAR_USER_LIMIT || 1000) || 1000));

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

function clean(value, max = 10_000) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

function plain(model) {
  if (!model) return null;
  if (typeof model.toJSON === 'function') return model.toJSON();
  if (typeof model.toObject === 'function') return model.toObject();
  return { ...model };
}

function dateOrNull(valueToParse) {
  if (!valueToParse) return null;
  const date = valueToParse instanceof Date ? valueToParse : new Date(valueToParse);
  return Number.isNaN(date.getTime()) ? null : date;
}

function bool(valueToParse, fallback = false) {
  if (valueToParse === true || valueToParse === false) return valueToParse;
  if (valueToParse === undefined || valueToParse === null || valueToParse === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'checked'].includes(String(valueToParse).toLowerCase());
}

function array(valueToParse) {
  if (Array.isArray(valueToParse)) return [...new Set(valueToParse.map((item) => clean(item, 200)).filter(Boolean))];
  if (valueToParse == null || valueToParse === '') return [];
  if (typeof valueToParse === 'string') {
    try {
      const parsed = JSON.parse(valueToParse);
      if (Array.isArray(parsed)) return array(parsed);
    } catch {}
    return array(valueToParse.split(','));
  }
  return [];
}

function numberArray(valueToParse) {
  return [...new Set((Array.isArray(valueToParse) ? valueToParse : [valueToParse])
    .map(Number)
    .filter((item) => Number.isFinite(item) && item >= 0 && item <= 43_200))]
    .sort((a, b) => a - b);
}

function object(valueToParse, fallback = {}) {
  if (valueToParse && typeof valueToParse === 'object' && !Array.isArray(valueToParse)) return { ...valueToParse };
  if (typeof valueToParse === 'string') {
    try {
      const parsed = JSON.parse(valueToParse);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return { ...fallback };
}

function uniqueModels(rows = []) {
  const map = new Map();
  for (const row of rows || []) {
    const id = idOf(row);
    if (id) map.set(id, row);
  }
  return [...map.values()];
}

function normalizeStatus(valueToNormalize, allowed, fallback) {
  const normalized = clean(valueToNormalize, 80).toLowerCase().replace(/[\s-]+/g, '_');
  return allowed.includes(normalized) ? normalized : fallback;
}

function userDisplay(user) {
  if (!user) return 'Unknown user';
  const fullName = clean(value(user, 'fullName', ''), 180)
    || [value(user, 'first_name', ''), value(user, 'last_name', '')].map((part) => clean(part, 80)).filter(Boolean).join(' ')
    || clean(value(user, 'name', ''), 180)
    || clean(value(user, 'email', ''), 190);
  return fullName || 'User';
}

async function findById(ModelClass, id) {
  const key = clean(id, 200);
  if (!key) return null;
  try {
    const found = await ModelClass.find(key);
    if (found) return found;
  } catch {}
  try {
    return await ModelClass.query().where('_id', key).first();
  } catch {
    return null;
  }
}

function requestUser(req) {
  return req?.user || req?.authUser || req?.auth?.user || null;
}

function requestApp(req) {
  return req?.app || req?.raw?.app || globalThis.app || null;
}

function slugBase(valueToSlug) {
  return Calendar.normalizeSlug(valueToSlug) || 'calendar';
}

function publicCalendarUrl(calendar) {
  return `/calendar/public/${encodeURIComponent(String(value(calendar, 'slug', '') || ''))}`;
}

function eventStatusVisible(status) {
  return ['draft', 'tentative', 'confirmed', 'completed'].includes(String(status || '').toLowerCase());
}

export class CalendarService {
  constructor({ access = null, events = null, ws = null, cache = null, logger = console } = {}) {
    this.logger = logger || console;
    this.cache = cache;
    this.access = new CalendarAccessService({ access, logger: this.logger });
    this.recurrence = new CalendarRecurrenceService();
    this.activity = new CalendarActivityService({ logger: this.logger });
    this.realtime = new CalendarRealtimeService({ events, ws, logger: this.logger });
    this.reminders = new CalendarReminderService({ realtime: this.realtime, events, logger: this.logger });
  }

  static fromRequest(req) {
    const app = requestApp(req);
    return new CalendarService({
      access: safeResolve(app, 'access'),
      events: safeResolve(app, 'events'),
      ws: safeResolve(app, 'ws') || safeResolve(app, 'websocket'),
      cache: safeResolve(app, 'cache'),
      logger: safeResolve(app, 'logger', console),
    });
  }

  currentUser(req) {
    const user = requestUser(req);
    if (!user) throw httpError(401, 'Unauthenticated.', 'unauthenticated');
    return user;
  }

  async ensureDefaultCalendars(user, req = null) {
    const uid = userId(user);
    if (!uid) throw httpError(401, 'Unauthenticated.', 'unauthenticated');

    const display = userDisplay(user);
    const suffix = uid.replace(/[^a-zA-Z0-9]/g, '').slice(-8) || randomUUID().slice(0, 8);
    const definitions = [
      {
        system_key: 'private',
        name: 'My Private Calendar',
        description: `Private schedule for ${display}.`,
        slug: `${slugBase(display)}-${suffix}-private`,
        kind: 'personal',
        visibility: 'private',
        color: 'danger',
        default_event_visibility: 'private',
      },
      {
        system_key: 'public',
        name: 'My Public Calendar',
        description: `Public events published by ${display}.`,
        slug: `${slugBase(display)}-${suffix}-public`,
        kind: 'public',
        visibility: 'public',
        color: 'success',
        default_event_visibility: 'public',
      },
    ];

    const calendars = [];

    for (const definition of definitions) {
      let calendar = await Calendar
        .query()
        .where('owner_id', uid)
        .where('system_key', definition.system_key)
        .first();

      if (!calendar) {
        try {
          calendar = await Calendar.create({
            ...definition,
            owner_id: uid,
            timezone: DEFAULT_TIMEZONE,
            active: true,
            created_by: uid,
            updated_by: uid,
          });

          await this.activity.log({
            calendar,
            actor: user,
            action: 'calendar.created',
            summary: `${definition.name} created automatically.`,
            after: calendar,
            req,
            metadata: { automatic: true },
          });
        } catch (error) {
          // A concurrent request may have created the same default calendar.
          calendar = await Calendar
            .query()
            .where('owner_id', uid)
            .where('system_key', definition.system_key)
            .first();
          if (!calendar) throw error;
        }
      }

      await this.ensureOwnerMembership(calendar, user);
      calendars.push(calendar);
    }

    return calendars;
  }

  async ensureOwnerMembership(calendar, user) {
    const calendarId = idOf(calendar);
    const uid = userId(user);
    let member = await CalendarMember
      .query()
      .where('calendar_id', calendarId)
      .where('user_id', uid)
      .first();

    if (!member) {
      member = await CalendarMember.create({
        calendar_id: calendarId,
        user_id: uid,
        role: 'owner',
        status: 'accepted',
        invited_by: uid,
        invited_at: new Date(),
        accepted_at: new Date(),
        responded_at: new Date(),
        active: true,
      });
    } else if (member.get('role') !== 'owner' || member.get('status') !== 'accepted' || member.get('active') === false) {
      member.set('role', 'owner').accept();
      await member.save();
    }

    return member;
  }

  async visibleCalendars(user, { includePublic = true, includePending = true } = {}) {
    const uid = userId(user);
    if (!uid) return [];

    const rows = [];
    rows.push(...await Calendar.ownedBy(uid).take(CALENDAR_LIMIT).get());

    const memberships = await CalendarMember
      .forUser(uid)
      .whereIn('status', includePending ? ['accepted', 'invited'] : ['accepted'])
      .take(CALENDAR_LIMIT)
      .get();

    for (const membership of memberships) {
      const calendar = await findById(Calendar, membership.get('calendar_id'));
      if (calendar) rows.push(calendar);
    }

    if (this.access.isStaff(user)) {
      rows.push(...await Calendar.active().where('visibility', 'team').take(CALENDAR_LIMIT).get());
    }

    if (includePublic) {
      rows.push(...await Calendar.active().where('visibility', 'public').take(CALENDAR_LIMIT).get());
    }

    const unique = uniqueModels(rows);
    const visible = [];
    for (const calendar of unique) {
      if (await this.access.canViewCalendar(user, calendar)) visible.push(calendar);
    }

    return visible.slice(0, CALENDAR_LIMIT);
  }

  async activeUsers() {
    const users = await User
      .query()
      .where('status', 'active')
      .orderBy('first_name', 'asc')
      .take(USER_LIMIT)
      .get();

    return users.map((user) => ({
      id: idOf(user),
      name: userDisplay(user),
      email: clean(value(user, 'email', ''), 190),
      role: clean(value(user, 'role', ''), 40),
      avatar: clean(value(user, 'avatar', ''), 500),
    }));
  }

  async bootstrap(req) {
    const user = this.currentUser(req);
    await this.ensureDefaultCalendars(user, req);

    const calendars = await this.visibleCalendars(user, { includePublic: true, includePending: true });
    const memberships = await CalendarMember.forUser(userId(user)).where('active', true).take(CALENDAR_LIMIT).get();
    const memberMap = new Map(memberships.map((member) => [String(member.get('calendar_id')), member]));
    const users = await this.activeUsers();
    const invitedMemberships = memberships.filter((member) => member.get('status') === 'invited');
    const pendingInvites = invitedMemberships.length;
    const pendingInvitations = [];

    for (const membership of invitedMemberships) {
      const invitedCalendar = await findById(Calendar, membership.get('calendar_id'));
      if (!invitedCalendar) continue;
      pendingInvitations.push({
        calendar_id: idOf(invitedCalendar),
        name: String(invitedCalendar.get('name') || ''),
        description: String(invitedCalendar.get('description') || ''),
        color: String(invitedCalendar.get('color') || 'primary'),
        visibility: String(invitedCalendar.get('visibility') || 'shared'),
        role: String(membership.get('role') || 'viewer'),
        invited_at: dateOrNull(membership.get('invited_at'))?.toISOString() || null,
      });
    }

    const serialized = [];
    for (const calendar of calendars) {
      const member = memberMap.get(idOf(calendar));
      serialized.push(await this.serializeCalendar(calendar, user, member));
    }

    return {
      user: {
        id: userId(user),
        name: userDisplay(user),
        role: userRole(user),
      },
      calendars: serialized,
      users,
      pendingInvitations,
      summary: {
        calendars: serialized.length,
        owned: serialized.filter((item) => item.permissions.isOwner).length,
        shared: serialized.filter((item) => !item.permissions.isOwner && item.visibility !== 'public').length,
        public: serialized.filter((item) => item.visibility === 'public').length,
        pendingInvites,
      },
      defaults: {
        timezone: DEFAULT_TIMEZONE,
        eventVisibility: 'calendar',
        reminders: [15],
      },
    };
  }

  async serializeCalendar(calendar, user, membership = null) {
    const canManage = await this.access.canManageCalendar(user, calendar);
    const canCreate = await this.access.canCreateEvent(user, calendar);
    const isOwner = String(value(calendar, 'owner_id', '')) === userId(user);

    return {
      id: idOf(calendar),
      name: clean(value(calendar, 'name', ''), 120),
      slug: clean(value(calendar, 'slug', ''), 160),
      description: clean(value(calendar, 'description', ''), 2000),
      owner_id: String(value(calendar, 'owner_id', '') || ''),
      system_key: String(value(calendar, 'system_key', '') || ''),
      kind: String(value(calendar, 'kind', 'personal') || 'personal'),
      visibility: String(value(calendar, 'visibility', 'private') || 'private'),
      color: String(value(calendar, 'color', 'primary') || 'primary'),
      timezone: String(value(calendar, 'timezone', DEFAULT_TIMEZONE) || DEFAULT_TIMEZONE),
      default_event_visibility: String(value(calendar, 'default_event_visibility', 'calendar') || 'calendar'),
      public_url: value(calendar, 'visibility') === 'public' ? publicCalendarUrl(calendar) : '',
      membership: membership ? {
        role: String(membership.get('role') || ''),
        status: String(membership.get('status') || ''),
      } : null,
      permissions: {
        canView: true,
        canCreate,
        canManage,
        canInvite: canManage,
        canArchive: canManage && !value(calendar, 'system_key', ''),
        isOwner,
      },
    };
  }

  async createCalendar(req, body = {}) {
    const user = this.currentUser(req);
    if (!isStaffRole(userRole(user))) {
      throw httpError(403, 'Only authorized staff can create calendars.', 'calendar_create_denied');
    }

    const name = clean(body.name, 120);
    if (name.length < 2) throw httpError(422, 'Calendar name is required.', 'calendar_validation_failed', { name: 'Calendar name is required.' });

    const visibility = normalizeStatus(body.visibility, ['private', 'shared', 'team', 'public'], 'private');
    const kind = normalizeStatus(body.kind, ['personal', 'public', 'team', 'resource'], visibility === 'public' ? 'public' : 'personal');
    const uid = userId(user);
    const slug = `${slugBase(body.slug || name)}-${randomUUID().slice(0, 8)}`;

    const calendar = await Calendar.create({
      name,
      slug,
      description: clean(body.description, 2000),
      owner_id: uid,
      kind,
      visibility,
      color: clean(body.color || 'primary', 32),
      timezone: clean(body.timezone || DEFAULT_TIMEZONE, 100),
      default_event_visibility: normalizeStatus(
        body.default_event_visibility,
        ['private', 'attendees', 'calendar', 'public'],
        visibility === 'public' ? 'public' : 'calendar',
      ),
      settings: object(body.settings, {}),
      active: true,
      created_by: uid,
      updated_by: uid,
    });

    await this.ensureOwnerMembership(calendar, user);

    const initialMemberRole = normalizeStatus(body.member_role, ['manager', 'editor', 'viewer'], 'viewer');
    for (const memberId of array(body.member_ids || body.members)) {
      if (memberId !== uid) await this.inviteCalendarMember(req, idOf(calendar), { user_id: memberId, role: initialMemberRole });
    }

    await this.activity.log({
      calendar,
      actor: user,
      action: 'calendar.created',
      summary: `${name} created.`,
      after: calendar,
      req,
    });

    this.realtime.publish('calendar:created', {
      calendar,
      userIds: [uid, ...array(body.member_ids || body.members)],
      payload: { name, visibility },
    });

    return this.serializeCalendar(calendar, user);
  }

  async findCalendarForUser(req, calendarId, action = 'view') {
    const user = this.currentUser(req);
    const calendar = await findById(Calendar, calendarId);
    if (!calendar) throw httpError(404, 'Calendar not found.', 'calendar_not_found');

    if (action === 'manage') await this.access.assertManageCalendar(user, calendar);
    else if (action === 'create') await this.access.assertCreateEvent(user, calendar);
    else await this.access.assertViewCalendar(user, calendar);

    return { user, calendar };
  }

  async updateCalendar(req, calendarId, body = {}) {
    const { user, calendar } = await this.findCalendarForUser(req, calendarId, 'manage');
    const before = plain(calendar);

    const fields = {
      name: body.name === undefined ? undefined : clean(body.name, 120),
      description: body.description === undefined ? undefined : clean(body.description, 2000),
      visibility: body.visibility === undefined ? undefined : normalizeStatus(body.visibility, ['private', 'shared', 'team', 'public'], value(calendar, 'visibility')),
      color: body.color === undefined ? undefined : clean(body.color, 32),
      timezone: body.timezone === undefined ? undefined : clean(body.timezone, 100),
      default_event_visibility: body.default_event_visibility === undefined
        ? undefined
        : normalizeStatus(body.default_event_visibility, ['private', 'attendees', 'calendar', 'public'], value(calendar, 'default_event_visibility')),
      settings: body.settings === undefined ? undefined : object(body.settings, value(calendar, 'settings', {})),
      updated_by: userId(user),
    };

    for (const [key, fieldValue] of Object.entries(fields)) {
      if (fieldValue !== undefined) calendar.set(key, fieldValue);
    }
    await calendar.save();

    await this.activity.log({ calendar, actor: user, action: 'calendar.updated', summary: `${calendar.get('name')} updated.`, before, after: calendar, req });
    this.realtime.publish('calendar:updated', { calendar, userIds: [String(calendar.get('owner_id'))], payload: { name: calendar.get('name') } });

    return this.serializeCalendar(calendar, user, await this.access.member(calendar, user));
  }

  async archiveCalendar(req, calendarId) {
    const { user, calendar } = await this.findCalendarForUser(req, calendarId, 'manage');
    if (calendar.get('system_key')) throw httpError(422, 'Default private/public calendars cannot be archived.', 'calendar_default_archive_denied');

    const before = plain(calendar);
    calendar.archive(userId(user));
    await calendar.save();

    await this.activity.log({ calendar, actor: user, action: 'calendar.archived', summary: `${calendar.get('name')} archived.`, before, after: calendar, req });
    this.realtime.publish('calendar:archived', { calendar, payload: { name: calendar.get('name') } });

    return { archived: true, calendar: await this.serializeCalendar(calendar, user) };
  }

  async inviteCalendarMember(req, calendarId, body = {}) {
    const { user, calendar } = await this.findCalendarForUser(req, calendarId, 'manage');
    const targetId = clean(body.user_id || body.userId, 200);
    if (!targetId) throw httpError(422, 'User is required.', 'calendar_member_validation_failed');
    if (targetId === String(calendar.get('owner_id'))) throw httpError(422, 'The calendar owner is already a member.', 'calendar_owner_already_member');

    const target = await findById(User, targetId);
    if (!target || target.get('status') !== 'active') throw httpError(422, 'Selected user is not active.', 'calendar_member_invalid_user');

    const role = normalizeStatus(body.role, ['manager', 'editor', 'viewer'], 'viewer');
    let member = await CalendarMember.query().where('calendar_id', idOf(calendar)).where('user_id', targetId).first();
    const isNew = !member || member.get('status') === 'revoked';

    if (!member) {
      member = new CalendarMember({ calendar_id: idOf(calendar), user_id: targetId });
    }

    member
      .set('role', role)
      .set('status', 'invited')
      .set('active', true)
      .set('invited_by', userId(user))
      .set('invited_at', new Date())
      .set('responded_at', null);
    await member.save();
    this.access.invalidateCalendarMember(idOf(calendar), targetId);

    await CalendarNotification.create({
      user_id: targetId,
      type: 'calendar_invitation',
      title: 'Calendar invitation',
      message: `${userDisplay(user)} invited you to ${calendar.get('name')}.`,
      calendar_id: idOf(calendar),
      actor_id: userId(user),
      metadata: { role },
    });

    await this.activity.log({
      calendar,
      actor: user,
      action: isNew ? 'calendar.member.invited' : 'calendar.member.reinvited',
      summary: `${userDisplay(target)} invited as ${role}.`,
      req,
      metadata: { user_id: targetId, role },
    });

    this.realtime.publish('calendar:member:invited', {
      calendar,
      userIds: [targetId, String(calendar.get('owner_id'))],
      payload: { userId: targetId, role },
    });

    return {
      id: idOf(member),
      calendar_id: idOf(calendar),
      user_id: targetId,
      user: { id: targetId, name: userDisplay(target), email: target.get('email'), role: target.get('role') },
      role,
      status: 'invited',
    };
  }

  async respondCalendarInvitation(req, calendarId, body = {}) {
    const user = this.currentUser(req);
    const calendar = await findById(Calendar, calendarId);
    if (!calendar) throw httpError(404, 'Calendar not found.', 'calendar_not_found');

    const member = await CalendarMember.query()
      .where('calendar_id', idOf(calendar))
      .where('user_id', userId(user))
      .where('active', true)
      .first();
    if (!member) throw httpError(404, 'Calendar invitation not found.', 'calendar_invitation_not_found');

    const response = normalizeStatus(body.response || body.status, ['accepted', 'declined'], 'accepted');
    if (response === 'accepted') member.accept();
    else member.decline();
    await member.save();
    this.access.invalidateCalendarMember(idOf(calendar), userId(user));

    await this.activity.log({
      calendar,
      actor: user,
      action: `calendar.member.${response}`,
      summary: `${userDisplay(user)} ${response} the calendar invitation.`,
      req,
    });

    this.realtime.publish(`calendar:member:${response}`, {
      calendar,
      userIds: [String(calendar.get('owner_id')), userId(user)],
      payload: { userId: userId(user), response },
    });

    return { response, calendar: await this.serializeCalendar(calendar, user, member) };
  }

  async membersForCalendar(req, calendarId) {
    const { calendar } = await this.findCalendarForUser(req, calendarId, 'manage');
    const members = await CalendarMember
      .query()
      .where('calendar_id', idOf(calendar))
      .where('active', true)
      .orderBy('createdAt', 'asc')
      .take(USER_LIMIT)
      .get();

    const output = [];
    for (const member of members) {
      const memberUser = await findById(User, member.get('user_id'));
      output.push({
        id: idOf(member),
        user_id: String(member.get('user_id') || ''),
        name: userDisplay(memberUser),
        email: memberUser?.get?.('email') || '',
        user_role: memberUser?.get?.('role') || '',
        role: String(member.get('role') || 'viewer'),
        status: String(member.get('status') || 'invited'),
        active: member.get('active') !== false,
        invited_at: dateOrNull(member.get('invited_at'))?.toISOString() || null,
        accepted_at: dateOrNull(member.get('accepted_at'))?.toISOString() || null,
        is_owner: String(member.get('user_id')) === String(calendar.get('owner_id')),
      });
    }

    return output;
  }

  async updateCalendarMember(req, calendarId, memberUserId, body = {}) {
    const { user, calendar } = await this.findCalendarForUser(req, calendarId, 'manage');
    const targetId = clean(memberUserId, 200);
    if (targetId === String(calendar.get('owner_id'))) throw httpError(422, 'The owner role cannot be changed.', 'calendar_owner_role_immutable');

    const member = await CalendarMember.query().where('calendar_id', idOf(calendar)).where('user_id', targetId).where('active', true).first();
    if (!member) throw httpError(404, 'Calendar member not found.', 'calendar_member_not_found');

    const role = normalizeStatus(body.role, ['manager', 'editor', 'viewer'], member.get('role') || 'viewer');
    member.set('role', role);
    await member.save();
    this.access.invalidateCalendarMember(idOf(calendar), targetId);

    await this.activity.log({ calendar, actor: user, action: 'calendar.member.updated', summary: `Member role changed to ${role}.`, req, metadata: { user_id: targetId, role } });
    this.realtime.publish('calendar:member:updated', { calendar, userIds: [targetId], payload: { userId: targetId, role } });

    return { user_id: targetId, role, status: member.get('status') };
  }

  async removeCalendarMember(req, calendarId, memberUserId) {
    const { user, calendar } = await this.findCalendarForUser(req, calendarId, 'manage');
    const targetId = clean(memberUserId, 200);
    if (targetId === String(calendar.get('owner_id'))) throw httpError(422, 'The calendar owner cannot be removed.', 'calendar_owner_remove_denied');

    const member = await CalendarMember.query().where('calendar_id', idOf(calendar)).where('user_id', targetId).where('active', true).first();
    if (!member) throw httpError(404, 'Calendar member not found.', 'calendar_member_not_found');

    member.revoke();
    await member.save();
    this.access.invalidateCalendarMember(idOf(calendar), targetId);

    await this.activity.log({ calendar, actor: user, action: 'calendar.member.removed', summary: 'Calendar member removed.', req, metadata: { user_id: targetId } });
    this.realtime.publish('calendar:member:removed', { calendar, userIds: [targetId], payload: { userId: targetId } });

    return { removed: true, user_id: targetId };
  }

  async listEvents(req, query = {}) {
    const user = this.currentUser(req);
    await this.ensureDefaultCalendars(user, req);

    const rangeStart = dateOrNull(query.start) || new Date(Date.now() - 31 * 86_400_000);
    const rangeEnd = dateOrNull(query.end) || new Date(Date.now() + 366 * 86_400_000);
    const requestedCalendarIds = array(query.calendar_ids || query.calendarIds || query.calendars);
    const scopes = new Set(array(query.scope || 'mine,shared,invited,public'));
    const statuses = array(query.status || query.statuses);
    const types = array(query.type || query.types);

    let visible = await this.visibleCalendars(user, { includePublic: scopes.has('public'), includePending: true });
    visible = visible.filter((calendar) => {
      const owner = String(calendar.get('owner_id') || '') === userId(user);
      const visibility = String(calendar.get('visibility') || 'private');
      if (owner) return scopes.has('mine');
      if (visibility === 'public') return scopes.has('public');
      return scopes.has('shared');
    });
    let calendars = visible;
    if (requestedCalendarIds.length) {
      const allowed = new Set(visible.map(idOf));
      calendars = visible.filter((calendar) => requestedCalendarIds.includes(idOf(calendar)) && allowed.has(idOf(calendar)));
    }

    const calendarMap = new Map(calendars.map((calendar) => [idOf(calendar), calendar]));
    const calendarIds = [...calendarMap.keys()];
    let rows = [];

    if (calendarIds.length) {
      let builder = CalendarEvent
        .query()
        .whereIn('calendar_id', calendarIds)
        .where('start', '<=', rangeEnd)
        .whereIn('status', statuses.length ? statuses : ['draft', 'tentative', 'confirmed', 'completed'])
        .orderBy('start', 'asc')
        .take(QUERY_LIMIT);
      rows.push(...await builder.get());
    }

    // Invitations can make an event visible even when its calendar itself is private.
    const attendeeRows = scopes.has('invited')
      ? await CalendarEventAttendee
        .forUser(userId(user))
        .whereIn('status', ['pending', 'accepted', 'tentative'])
        .take(QUERY_LIMIT)
        .get()
      : [];
    const currentAttendeeByEvent = new Map(attendeeRows.map((row) => [String(row.get('event_id')), row]));

    for (const attendee of attendeeRows) {
      const event = await findById(CalendarEvent, attendee.get('event_id'));
      if (event) rows.push(event);
      if (event && !calendarMap.has(String(event.get('calendar_id')))) {
        const calendar = await findById(Calendar, event.get('calendar_id'));
        if (calendar) calendarMap.set(idOf(calendar), calendar);
      }
    }

    rows = uniqueModels(rows);
    if (types.length) rows = rows.filter((event) => types.includes(String(event.get('type') || '')));

    const events = [];
    for (const event of rows) {
      if (!eventStatusVisible(event.get('status'))) continue;
      const calendar = calendarMap.get(String(event.get('calendar_id'))) || await findById(Calendar, event.get('calendar_id'));
      if (!calendar || !(await this.access.canViewEvent(user, event, calendar))) continue;

      const occurrences = this.recurrence.expand(event, rangeStart, rangeEnd);
      for (const occurrence of occurrences) {
        const currentAttendee = currentAttendeeByEvent.get(idOf(event));
        events.push(await this.serializeEvent(event, calendar, user, occurrence, currentAttendee ? [currentAttendee] : []));
      }
    }

    return {
      events,
      meta: {
        count: events.length,
        calendars: calendars.length,
        range: { start: rangeStart.toISOString(), end: rangeEnd.toISOString() },
        truncated: events.length >= QUERY_LIMIT,
      },
    };
  }

  async serializeEvent(event, calendar, user, occurrence = null, attendeeRows = null) {
    const eventId = idOf(event);
    const attendees = attendeeRows || await CalendarEventAttendee.forEvent(eventId).get();
    const currentAttendee = attendees.find((row) => String(row.get('user_id')) === userId(user));
    const canEdit = await this.access.canEditEvent(user, event, calendar);
    const canDelete = await this.access.canDeleteEvent(user, event, calendar);
    const canRespond = !!currentAttendee && currentAttendee.get('role') !== 'organizer' && currentAttendee.get('status') !== 'revoked';
    const start = occurrence?.start || dateOrNull(event.get('start'));
    const end = occurrence?.end || dateOrNull(event.get('end'), start);
    const color = String(event.get('color') || calendar.get('color') || 'primary');
    const seriesId = eventId;

    return {
      id: occurrence?.occurrenceId || eventId,
      series_id: seriesId,
      title: String(event.get('title') || ''),
      start: start?.toISOString?.() || null,
      end: end?.toISOString?.() || null,
      allDay: !!event.get('allDay'),
      url: String(event.get('url') || ''),
      display: 'block',
      className: `bg-label-${color}`,
      editable: canEdit,
      startEditable: canEdit,
      durationEditable: canEdit,
      extendedProps: {
        calendar_id: idOf(calendar),
        calendar_name: String(calendar.get('name') || ''),
        calendar_visibility: String(calendar.get('visibility') || ''),
        calendar: String(event.get('calendar') || calendar.get('name') || 'Business'),
        color,
        type: String(event.get('type') || 'meeting'),
        visibility: String(event.get('visibility') || 'calendar'),
        status: String(event.get('status') || 'confirmed'),
        timezone: String(event.get('timezone') || calendar.get('timezone') || DEFAULT_TIMEZONE),
        location: String(event.get('location') || ''),
        description: String(event.get('description') || ''),
        organizer_id: String(event.get('organizer_id') || ''),
        attendee_ids: Array.isArray(event.get('attendee_ids')) ? event.get('attendee_ids') : [],
        attendee_count: Number(event.get('attendee_count') || 0),
        attendee_status: currentAttendee ? String(currentAttendee.get('status') || '') : '',
        recurrence: event.get('recurrence') || { frequency: 'none' },
        reminders: event.get('reminders') || [],
        version: Number(event.get('version') || 1),
        recurring: !!occurrence?.recurring,
        permissions: { canView: true, canEdit, canDelete, canRespond },
      },
    };
  }

  eventPayload(body, { calendar, user, existing = null } = {}) {
    const start = body.start === undefined ? dateOrNull(value(existing, 'start')) : dateOrNull(body.start);
    const end = body.end === undefined ? dateOrNull(value(existing, 'end')) : dateOrNull(body.end);
    const calendarVisibility = String(calendar.get('visibility') || 'private');

    const recurrenceRaw = body.recurrence === undefined
      ? value(existing, 'recurrence', { frequency: 'none' })
      : object(body.recurrence, {});

    return {
      calendar_id: idOf(calendar),
      organizer_id: String(value(existing, 'organizer_id', userId(user)) || userId(user)),
      owner_id: String(value(existing, 'owner_id', userId(user)) || userId(user)),
      title: body.title === undefined ? value(existing, 'title') : clean(body.title, 180),
      type: body.type === undefined
        ? value(existing, 'type', 'meeting')
        : normalizeStatus(body.type, CalendarEvent.eventTypes, 'meeting'),
      calendar: body.calendar === undefined
        ? String(value(existing, 'calendar', calendar.get('name') || 'Business'))
        : clean(body.calendar, 120),
      visibility: body.visibility === undefined
        ? String(value(existing, 'visibility', calendar.get('default_event_visibility') || (calendarVisibility === 'public' ? 'public' : 'calendar')))
        : normalizeStatus(body.visibility, CalendarEvent.visibilities, 'calendar'),
      status: body.status === undefined
        ? String(value(existing, 'status', 'confirmed'))
        : normalizeStatus(body.status, CalendarEvent.statuses, 'confirmed'),
      start,
      end,
      allDay: body.allDay === undefined ? !!value(existing, 'allDay', false) : bool(body.allDay, false),
      timezone: body.timezone === undefined
        ? String(value(existing, 'timezone', calendar.get('timezone') || DEFAULT_TIMEZONE))
        : clean(body.timezone || DEFAULT_TIMEZONE, 100),
      url: body.url === undefined ? String(value(existing, 'url', '') || '') : clean(body.url, 500),
      location: body.location === undefined ? String(value(existing, 'location', '') || '') : clean(body.location, 220),
      description: body.description === undefined ? String(value(existing, 'description', '') || '') : clean(body.description, 8000),
      color: body.color === undefined ? String(value(existing, 'color', '') || '') : clean(body.color, 32),
      recurrence: CalendarEvent.normalizeRecurrence(recurrenceRaw),
      recurrence_exceptions: body.recurrence_exceptions === undefined
        ? array(value(existing, 'recurrence_exceptions', []))
        : array(body.recurrence_exceptions),
      reminders: body.reminders === undefined
        ? numberArray(value(existing, 'reminders', [15]))
        : numberArray(body.reminders),
      updated_by: userId(user),
    };
  }

  validateEventPayload(payload, body = {}) {
    const errors = {};
    if (!clean(payload.title, 180)) errors.title = 'Event title is required.';
    if (!payload.start) errors.start = 'Valid start date is required.';
    if (payload.end && payload.start && payload.end.getTime() < payload.start.getTime()) errors.end = 'End date must be after the start date.';
    if (payload.visibility === 'public' && payload.status === 'draft') errors.status = 'A draft event cannot be public.';
    if (array(body.attendee_ids || body.attendees).length > 500) errors.attendees = 'An event cannot have more than 500 attendees.';

    if (Object.keys(errors).length) {
      throw httpError(422, 'Please fix the highlighted fields.', 'calendar_event_validation_failed', errors);
    }
  }

  async validateAttendees(ids) {
    const uniqueIds = array(ids).slice(0, 500);
    const users = [];
    const invalid = [];

    for (const uid of uniqueIds) {
      const user = await findById(User, uid);
      if (!user || user.get('status') !== 'active') invalid.push(uid);
      else users.push(user);
    }

    if (invalid.length) {
      throw httpError(422, 'One or more invited users are not active.', 'calendar_event_invalid_attendees', { invalid });
    }
    return users;
  }

  async syncEventAttendees({ event, calendar, organizer, attendeeIds = [], actor, req, notify = true }) {
    const eventId = idOf(event);
    const calendarId = idOf(calendar);
    const organizerId = userId(organizer);
    const selected = new Set(array(attendeeIds).filter((uid) => uid !== organizerId));
    const validUsers = await this.validateAttendees([...selected]);
    const validIds = new Set(validUsers.map(idOf));
    const existing = await CalendarEventAttendee.query().where('event_id', eventId).get();
    const byUser = new Map(existing.map((row) => [String(row.get('user_id')), row]));
    const newlyInvited = [];

    let organizerRow = byUser.get(organizerId);
    if (!organizerRow) organizerRow = new CalendarEventAttendee({ event_id: eventId, calendar_id: calendarId, user_id: organizerId });
    organizerRow
      .set('role', 'organizer')
      .set('status', 'accepted')
      .set('active', true)
      .set('invited_by', userId(actor))
      .set('invited_at', organizerRow.get('invited_at') || new Date())
      .set('accepted_at', organizerRow.get('accepted_at') || new Date())
      .set('responded_at', organizerRow.get('responded_at') || new Date());
    await organizerRow.save();

    for (const user of validUsers) {
      const uid = idOf(user);
      let row = byUser.get(uid);
      const wasActive = row && row.get('active') !== false && row.get('status') !== 'revoked';
      if (!row) row = new CalendarEventAttendee({ event_id: eventId, calendar_id: calendarId, user_id: uid });
      row
        .set('role', 'required')
        .set('active', true)
        .set('status', wasActive ? row.get('status') : 'pending')
        .set('invited_by', userId(actor))
        .set('invited_at', wasActive ? row.get('invited_at') : new Date());
      await row.save();
      if (!wasActive) newlyInvited.push(user);
    }

    for (const [uid, row] of byUser) {
      if (uid === organizerId) continue;
      if (!validIds.has(uid) && row.get('active') !== false) {
        row.revoke();
        await row.save();
      }
    }

    const allIds = [organizerId, ...validUsers.map(idOf)];
    event.set('attendee_ids', allIds).set('attendee_count', allIds.length);
    await event.save();

    if (notify) {
      for (const invitedUser of newlyInvited) {
        await CalendarNotification.create({
          user_id: idOf(invitedUser),
          type: 'event_invitation',
          title: 'Event invitation',
          message: `${userDisplay(actor)} invited you to ${event.get('title')}.`,
          calendar_id: calendarId,
          event_id: eventId,
          actor_id: userId(actor),
          metadata: { start: event.get('start'), calendar_name: calendar.get('name') },
        });
      }
    }

    this.access.invalidateEventAttendee(eventId);
    await this.reminders.syncForEvent(event, allIds);
    return { attendeeIds: allIds, newlyInvited };
  }

  async createEvent(req, body = {}) {
    const user = this.currentUser(req);
    const calendarId = clean(body.calendar_id || body.calendarId, 200);
    const calendar = await findById(Calendar, calendarId);
    if (!calendar) throw httpError(404, 'Calendar not found.', 'calendar_not_found');
    await this.access.assertCreateEvent(user, calendar);

    const payload = this.eventPayload(body, { calendar, user });
    this.validateEventPayload(payload, body);
    payload.created_by = userId(user);
    payload.version = 1;
    payload.sequence = 0;

    const event = await CalendarEvent.create(payload);
    const sync = await this.syncEventAttendees({
      event,
      calendar,
      organizer: user,
      attendeeIds: body.attendee_ids || body.attendees || [],
      actor: user,
      req,
    });

    await this.activity.log({
      calendar,
      event,
      actor: user,
      action: 'calendar.event.created',
      summary: `${event.get('title')} created.`,
      after: event,
      req,
      metadata: { attendee_ids: sync.attendeeIds },
    });

    this.realtime.publish('calendar:event:created', {
      calendar,
      event,
      userIds: sync.attendeeIds,
      payload: { title: event.get('title'), start: event.get('start'), version: event.get('version') },
    });

    return this.serializeEvent(event, calendar, user);
  }

  async findEventForUser(req, eventId, action = 'view') {
    const user = this.currentUser(req);
    const seriesId = clean(eventId, 300).split('::')[0];
    const event = await findById(CalendarEvent, seriesId);
    if (!event) throw httpError(404, 'Event not found.', 'calendar_event_not_found');
    const calendar = await findById(Calendar, event.get('calendar_id'));
    if (!calendar) throw httpError(404, 'Event not found.', 'calendar_event_not_found');

    if (action === 'edit') await this.access.assertEditEvent(user, event, calendar);
    else if (action === 'delete') await this.access.assertDeleteEvent(user, event, calendar);
    else await this.access.assertViewEvent(user, event, calendar);

    return { user, calendar, event };
  }

  async showEvent(req, eventId) {
    const { user, calendar, event } = await this.findEventForUser(req, eventId, 'view');
    const attendees = await CalendarEventAttendee.forEvent(idOf(event)).get();
    const userMap = new Map();
    for (const attendee of attendees) {
      const attendeeUser = await findById(User, attendee.get('user_id'));
      if (attendeeUser) userMap.set(idOf(attendeeUser), attendeeUser);
    }

    const serialized = await this.serializeEvent(event, calendar, user, null, attendees);
    serialized.attendees = attendees.map((attendee) => {
      const attendeeUser = userMap.get(String(attendee.get('user_id')));
      return {
        id: idOf(attendee),
        user_id: String(attendee.get('user_id')),
        name: userDisplay(attendeeUser),
        email: attendeeUser?.get?.('email') || '',
        role: String(attendee.get('role') || 'required'),
        status: String(attendee.get('status') || 'pending'),
        comment: String(attendee.get('comment') || ''),
      };
    });
    serialized.calendar = await this.serializeCalendar(calendar, user, await this.access.member(calendar, user));
    return serialized;
  }

  async atomicUpdateEvent(event, payload, expectedVersion) {
    const currentVersion = Number(event.get('version') || 1);
    if (expectedVersion != null && Number(expectedVersion) !== currentVersion) {
      throw httpError(409, 'This event was updated by another user. Reload and try again.', 'calendar_event_version_conflict', { currentVersion });
    }

    const setPayload = { ...payload, updatedAt: new Date() };
    delete setPayload.attendee_ids;
    delete setPayload.attendee_count;

    if (typeof CalendarEvent.updateOne === 'function') {
      const result = await CalendarEvent.updateOne(
        { _id: event.get('_id'), version: currentVersion },
        { $set: setPayload, $inc: { version: 1, sequence: 1 } },
      );
      const matched = Number(result?.matchedCount ?? result?.raw?.matchedCount ?? result?.n ?? 0);
      if (matched === 0) {
        throw httpError(409, 'This event was updated by another user. Reload and try again.', 'calendar_event_version_conflict', { currentVersion });
      }
      return findById(CalendarEvent, idOf(event));
    }

    for (const [key, fieldValue] of Object.entries(setPayload)) event.set(key, fieldValue);
    event.set('version', currentVersion + 1).set('sequence', Number(event.get('sequence') || 0) + 1);
    await event.save();
    return event;
  }

  async updateEvent(req, eventId, body = {}) {
    const found = await this.findEventForUser(req, eventId, 'edit');
    let { user, calendar, event } = found;
    const before = plain(event);
    const originalCalendarId = idOf(calendar);

    if (body.calendar_id && String(body.calendar_id) !== idOf(calendar)) {
      const target = await findById(Calendar, body.calendar_id);
      if (!target) throw httpError(404, 'Target calendar not found.', 'calendar_not_found');
      await this.access.assertCreateEvent(user, target);
      calendar = target;
    }

    const payload = this.eventPayload(body, { calendar, user, existing: event });
    this.validateEventPayload(payload, body);
    event = await this.atomicUpdateEvent(event, payload, body.version);
    const calendarChanged = originalCalendarId !== idOf(calendar);

    let attendeeIds = Array.isArray(event.get('attendee_ids')) ? event.get('attendee_ids') : [userId(user)];

    if (calendarChanged) {
      const attendeeRows = await CalendarEventAttendee.query().where('event_id', idOf(event)).get();
      for (const attendeeRow of attendeeRows) {
        attendeeRow.set('calendar_id', idOf(calendar));
        await attendeeRow.save();
      }
      const reminderRows = await CalendarEventReminder.forEvent(idOf(event)).get();
      for (const reminderRow of reminderRows) {
        reminderRow.set('calendar_id', idOf(calendar));
        await reminderRow.save();
      }
      this.access.invalidateEventAttendee(idOf(event));
    }
    if (body.attendee_ids !== undefined || body.attendees !== undefined) {
      const organizer = await findById(User, event.get('organizer_id')) || user;
      const sync = await this.syncEventAttendees({
        event,
        calendar,
        organizer,
        attendeeIds: body.attendee_ids || body.attendees || [],
        actor: user,
        req,
      });
      attendeeIds = sync.attendeeIds;
      event = await findById(CalendarEvent, idOf(event));
    } else if (calendarChanged || body.reminders !== undefined || body.start !== undefined) {
      await this.reminders.syncForEvent(event, attendeeIds);
    }

    for (const uid of attendeeIds.filter((uid) => uid !== userId(user))) {
      await CalendarNotification.create({
        user_id: uid,
        type: event.get('status') === 'cancelled' ? 'event_cancelled' : 'event_updated',
        title: event.get('status') === 'cancelled' ? 'Event cancelled' : 'Event updated',
        message: `${event.get('title')} was updated by ${userDisplay(user)}.`,
        calendar_id: idOf(calendar),
        event_id: idOf(event),
        actor_id: userId(user),
      });
    }

    await this.activity.log({ calendar, event, actor: user, action: 'calendar.event.updated', summary: `${event.get('title')} updated.`, before, after: event, req });
    this.realtime.publish('calendar:event:updated', {
      calendar,
      event,
      userIds: attendeeIds,
      payload: { title: event.get('title'), start: event.get('start'), version: event.get('version') },
    });

    return this.serializeEvent(event, calendar, user);
  }

  async deleteEvent(req, eventId) {
    const { user, calendar, event } = await this.findEventForUser(req, eventId, 'delete');
    const before = plain(event);
    event.cancel(userId(user));
    event.set('version', Number(event.get('version') || 1) + 1).set('sequence', Number(event.get('sequence') || 0) + 1);
    await event.save();

    const reminders = await CalendarEventReminder.forEvent(idOf(event)).get();
    for (const reminder of reminders) {
      if (['pending', 'processing', 'failed'].includes(String(reminder.get('status') || ''))) {
        reminder.set('status', 'cancelled');
        await reminder.save();
      }
    }

    const userIds = Array.isArray(event.get('attendee_ids')) ? event.get('attendee_ids') : [];
    for (const uid of userIds.filter((uid) => uid !== userId(user))) {
      await CalendarNotification.create({
        user_id: uid,
        type: 'event_cancelled',
        title: 'Event cancelled',
        message: `${event.get('title')} was cancelled by ${userDisplay(user)}.`,
        calendar_id: idOf(calendar),
        event_id: idOf(event),
        actor_id: userId(user),
      });
    }

    await this.activity.log({ calendar, event, actor: user, action: 'calendar.event.cancelled', summary: `${event.get('title')} cancelled.`, before, after: event, req });
    this.realtime.publish('calendar:event:deleted', { calendar, event, userIds, payload: { title: event.get('title'), deleted: true } });

    return { deleted: true, event_id: idOf(event) };
  }

  async respondEventInvitation(req, eventId, body = {}) {
    const { user, calendar, event } = await this.findEventForUser(req, eventId, 'view');
    const attendee = await CalendarEventAttendee.query()
      .where('event_id', idOf(event))
      .where('user_id', userId(user))
      .where('active', true)
      .first();
    if (!attendee || attendee.get('role') === 'organizer') {
      throw httpError(422, 'You do not have an invitation to respond to.', 'calendar_event_response_denied');
    }

    const response = normalizeStatus(body.response || body.status, ['accepted', 'declined', 'tentative'], 'accepted');
    attendee.respond(response, body.comment || '');
    await attendee.save();
    this.access.invalidateEventAttendee(idOf(event), userId(user));

    const organizerId = String(event.get('organizer_id') || '');
    await CalendarNotification.create({
      user_id: organizerId,
      type: 'event_updated',
      title: 'Invitation response',
      message: `${userDisplay(user)} ${response} ${event.get('title')}.`,
      calendar_id: idOf(calendar),
      event_id: idOf(event),
      actor_id: userId(user),
      metadata: { response },
    });

    await this.activity.log({ calendar, event, actor: user, action: `calendar.event.invitation.${response}`, summary: `${userDisplay(user)} ${response} the invitation.`, req });
    this.realtime.publish('calendar:event:attendee:updated', { calendar, event, userIds: [organizerId, userId(user)], payload: { userId: userId(user), response } });

    return { response, event: await this.serializeEvent(event, calendar, user) };
  }

  async activityForEvent(req, eventId, { limit = 100 } = {}) {
    const { event } = await this.findEventForUser(req, eventId, 'view');
    const rows = await CalendarActivityLog.forEvent(idOf(event)).take(Math.max(1, Math.min(500, Number(limit) || 100))).get();
    const actors = new Map();

    for (const row of rows) {
      const actorId = String(row.get('actor_id') || '');
      if (actorId && !actors.has(actorId)) actors.set(actorId, await findById(User, actorId));
    }

    return rows.map((row) => ({
      id: idOf(row),
      action: row.get('action'),
      summary: row.get('summary'),
      actor_id: row.get('actor_id'),
      actor_name: userDisplay(actors.get(String(row.get('actor_id') || ''))),
      changes: row.get('changes') || {},
      metadata: row.get('metadata') || {},
      created_at: dateOrNull(row.get('createdAt'))?.toISOString() || null,
    }));
  }

  async notificationsForUser(req, { unreadOnly = false, limit = 100 } = {}) {
    const user = this.currentUser(req);
    let query = CalendarNotification.query().where('user_id', userId(user));
    if (unreadOnly) query = query.where('read_at', null);
    const rows = await query.latest('createdAt').take(Math.max(1, Math.min(500, Number(limit) || 100))).get();
    return rows.map((row) => ({
      id: idOf(row),
      type: row.get('type'),
      title: row.get('title'),
      message: row.get('message'),
      calendar_id: row.get('calendar_id'),
      event_id: row.get('event_id'),
      read_at: dateOrNull(row.get('read_at'))?.toISOString() || null,
      created_at: dateOrNull(row.get('createdAt'))?.toISOString() || null,
      metadata: row.get('metadata') || {},
    }));
  }

  async markNotificationRead(req, notificationId) {
    const user = this.currentUser(req);
    const notification = await findById(CalendarNotification, notificationId);
    if (!notification || String(notification.get('user_id')) !== userId(user)) {
      throw httpError(404, 'Notification not found.', 'calendar_notification_not_found');
    }
    notification.markRead();
    await notification.save();
    return { read: true, id: idOf(notification), read_at: notification.get('read_at') };
  }

  async publicEvents(slug, query = {}) {
    const calendar = await Calendar.bySlug(slug);
    if (!calendar || calendar.get('visibility') !== 'public') throw httpError(404, 'Public calendar not found.', 'calendar_public_not_found');

    const rangeStart = dateOrNull(query.start) || new Date(Date.now() - 31 * 86_400_000);
    const rangeEnd = dateOrNull(query.end) || new Date(Date.now() + 366 * 86_400_000);
    const rows = await CalendarEvent
      .query()
      .where('calendar_id', idOf(calendar))
      .where('visibility', 'public')
      .whereIn('status', ['tentative', 'confirmed', 'completed'])
      .where('start', '<=', rangeEnd)
      .orderBy('start', 'asc')
      .take(QUERY_LIMIT)
      .get();

    const events = [];
    for (const event of rows) {
      for (const occurrence of this.recurrence.expand(event, rangeStart, rangeEnd)) {
        const serialized = await this.serializeEvent(event, calendar, null, occurrence, []);
        // Never expose private attendee/organizer details on the public endpoint.
        serialized.extendedProps.attendee_ids = [];
        serialized.extendedProps.organizer_id = '';
        serialized.extendedProps.permissions = { canView: true, canEdit: false, canDelete: false, canRespond: false };
        events.push(serialized);
      }
    }

    return {
      calendar: {
        name: calendar.get('name'),
        slug: calendar.get('slug'),
        description: calendar.get('description'),
        color: calendar.get('color'),
        timezone: calendar.get('timezone'),
      },
      events,
      meta: { count: events.length, range: { start: rangeStart.toISOString(), end: rangeEnd.toISOString() } },
    };
  }
}

export {
  clean,
  plain,
  dateOrNull,
  array,
  numberArray,
  findById,
  userDisplay,
};
export default CalendarService;
