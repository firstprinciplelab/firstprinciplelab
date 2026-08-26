// scripts/migrate-calendar-v2.js
// Backfills legacy calendar_events into each creator's private calendar.

import { Application } from '../src/foundation/Application.js';
import CalendarService from '../app/Services/Calendar/CalendarService.js';
import Calendar from '../app/Models/Calendar.js';
import CalendarEvent from '../app/Models/CalendarEvent.js';
import CalendarEventAttendee from '../app/Models/CalendarEventAttendee.js';
import { User } from '../app/Models/User.js';

function idOf(model) {
  return String(model?.get?.('_id') ?? model?._id ?? model?.id ?? '');
}

const app = new Application(process.cwd());
await app.boot();
await app.mongo?.().ready?.();

const service = (() => {
  try { return app.resolve('calendar.service'); }
  catch {
    return new CalendarService({
      access: app.resolve?.('access'),
      events: app.resolve?.('events'),
      ws: app.resolve?.('ws'),
      cache: app.resolve?.('cache'),
      logger: app.resolve?.('logger') || console,
    });
  }
})();

const result = { users: 0, defaultsCreated: 0, eventsScanned: 0, eventsBackfilled: 0, skipped: 0 };

try {
  const users = await User.query().get();
  const userMap = new Map(users.map((user) => [idOf(user), user]));

  for (const user of users) {
    const before = await Calendar.query().where('owner_id', idOf(user)).whereIn('system_key', ['private', 'public']).get();
    await service.ensureDefaultCalendars(user);
    const after = await Calendar.query().where('owner_id', idOf(user)).whereIn('system_key', ['private', 'public']).get();
    result.users++;
    result.defaultsCreated += Math.max(0, after.length - before.length);
  }

  const events = await CalendarEvent.query().get();
  result.eventsScanned = events.length;

  for (const event of events) {
    if (String(event.get('calendar_id') || '')) continue;

    const creatorId = String(event.get('created_by') || event.get('organizer_id') || '');
    const creator = userMap.get(creatorId);
    if (!creator) {
      result.skipped++;
      continue;
    }

    const privateCalendar = await Calendar
      .query()
      .where('owner_id', creatorId)
      .where('system_key', 'private')
      .first();

    if (!privateCalendar) {
      result.skipped++;
      continue;
    }

    const oldStatus = String(event.get('status') || 'active');
    event
      .set('calendar_id', idOf(privateCalendar))
      .set('organizer_id', creatorId)
      .set('owner_id', creatorId)
      .set('type', event.get('type') || 'other')
      .set('visibility', event.get('visibility') || 'private')
      .set('status', oldStatus === 'active' ? 'confirmed' : oldStatus)
      .set('timezone', event.get('timezone') || 'Africa/Kigali')
      .set('version', Number(event.get('version') || 1))
      .set('sequence', Number(event.get('sequence') || 0))
      .set('recurrence', event.get('recurrence') || { frequency: 'none', interval: 1, by_weekday: [], until: null, count: null })
      .set('reminders', event.get('reminders') || [15])
      .set('attendee_ids', [creatorId])
      .set('attendee_count', 1);
    await event.save();

    let attendee = await CalendarEventAttendee.query().where('event_id', idOf(event)).where('user_id', creatorId).first();
    if (!attendee) attendee = new CalendarEventAttendee({ event_id: idOf(event), calendar_id: idOf(privateCalendar), user_id: creatorId });
    attendee
      .set('role', 'organizer')
      .set('status', 'accepted')
      .set('active', true)
      .set('invited_by', creatorId)
      .set('invited_at', new Date())
      .set('accepted_at', new Date())
      .set('responded_at', new Date());
    await attendee.save();
    result.eventsBackfilled++;
  }

  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} finally {
  await app.shutdown?.();
}
