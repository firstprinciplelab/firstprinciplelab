// app/Services/Calendar/CalendarReminderService.js

import CalendarEventReminder from '#models/CalendarEventReminder.js';
import CalendarNotification from '#models/CalendarNotification.js';
import CalendarEvent from '#models/CalendarEvent.js';
import Calendar from '#models/Calendar.js';
import { idOf, value } from './CalendarAccessService.js';

function addMinutes(date, minutes) {
  return new Date(new Date(date).getTime() + Number(minutes || 0) * 60_000);
}

export class CalendarReminderService {
  constructor({ realtime = null, events = null, logger = console } = {}) {
    this.realtime = realtime;
    this.events = events;
    this.logger = logger || console;
  }

  async syncForEvent(event, userIds = []) {
    const eventId = idOf(event);
    const calendarId = String(value(event, 'calendar_id', '') || '');
    if (!eventId || !calendarId) return [];

    const eventStart = new Date(value(event, 'start'));
    const existing = await CalendarEventReminder.forEvent(eventId).get();
    const existingByKey = new Map(existing.map((row) => [
      `${row.get('user_id')}:${Number(row.get('minutes_before') || 0)}:${row.get('channel') || 'in_app'}`,
      row,
    ]));

    if (Number.isNaN(eventStart.getTime()) || String(value(event, 'status', '')) === 'cancelled') {
      for (const reminder of existing) {
        if (['pending', 'processing', 'failed'].includes(String(reminder.get('status') || ''))) {
          reminder.set('status', 'cancelled').set('lease_until', null);
          await reminder.save();
        }
      }
      return [];
    }

    const minutes = Array.isArray(value(event, 'reminders', [])) ? value(event, 'reminders', []) : [];
    const recipients = [...new Set((userIds || []).map(String).filter(Boolean))];
    const desiredKeys = new Set();
    const synced = [];

    for (const uid of recipients) {
      for (const amount of minutes) {
        const normalizedAmount = Number(amount || 0);
        const key = `${uid}:${normalizedAmount}:in_app`;
        desiredKeys.add(key);
        const remindAt = addMinutes(eventStart, -normalizedAmount);
        let reminder = existingByKey.get(key);

        if (!reminder) {
          reminder = new CalendarEventReminder({
            event_id: eventId,
            calendar_id: calendarId,
            user_id: uid,
            channel: 'in_app',
            minutes_before: normalizedAmount,
          });
        }

        reminder
          .set('calendar_id', calendarId)
          .set('remind_at', remindAt)
          .set('available_at', remindAt)
          .set('status', 'pending')
          .set('lease_until', null)
          .set('sent_at', null)
          .set('last_error', '');
        await reminder.save();
        synced.push(reminder);
      }
    }

    for (const [key, reminder] of existingByKey) {
      if (desiredKeys.has(key)) continue;
      if (['pending', 'processing', 'failed'].includes(String(reminder.get('status') || ''))) {
        reminder.set('status', 'cancelled').set('lease_until', null);
        await reminder.save();
      }
    }

    return synced;
  }

  async dispatchDue({ now = new Date(), limit = Number(process.env.CALENDAR_REMINDER_BATCH || 100) || 100 } = {}) {
    const maxAttempts = Math.max(1, Number(process.env.CALENDAR_REMINDER_MAX_ATTEMPTS || 5) || 5);
    const leaseMs = Math.max(5_000, Number(process.env.CALENDAR_REMINDER_LEASE_MS || 60_000) || 60_000);
    const rows = await CalendarEventReminder
      .query()
      .whereIn('status', ['pending', 'failed'])
      .where('available_at', '<=', now)
      .where('remind_at', '<=', now)
      .oldest('remind_at')
      .take(Math.max(1, Math.min(1000, limit)))
      .get();

    const result = { candidates: rows.length, claimed: 0, sent: 0, failed: 0, skipped: 0 };

    for (const candidate of rows) {
      let row = candidate;
      try {
        const attempts = Number(candidate.get('attempts') || 0);
        const leaseUntil = new Date(Date.now() + leaseMs);

        if (typeof CalendarEventReminder.updateOne === 'function') {
          const claim = await CalendarEventReminder.updateOne(
            {
              _id: candidate.get('_id'),
              status: { $in: ['pending', 'failed'] },
              $or: [{ lease_until: null }, { lease_until: { $lte: now } }],
            },
            {
              $set: { status: 'processing', lease_until: leaseUntil, updatedAt: new Date() },
              $inc: { attempts: 1 },
            },
          );
          const matched = Number(claim?.matchedCount ?? claim?.raw?.matchedCount ?? claim?.n ?? 0);
          if (!matched) {
            result.skipped++;
            continue;
          }
          row = await CalendarEventReminder.find(String(candidate.get('_id'))) || candidate;
        } else {
          if (candidate.get('lease_until') && new Date(candidate.get('lease_until')) > now) {
            result.skipped++;
            continue;
          }
          row
            .set('status', 'processing')
            .set('lease_until', leaseUntil)
            .set('attempts', attempts + 1);
          await row.save();
        }

        result.claimed++;
        const event = await CalendarEvent.find(String(row.get('event_id')));
        if (!event || String(event.get('status')) === 'cancelled') {
          row.set('status', 'cancelled').set('lease_until', null);
          await row.save();
          continue;
        }

        const calendar = await Calendar.find(String(row.get('calendar_id')));
        const title = String(event.get('title') || 'Calendar event');
        const start = new Date(event.get('start'));
        const message = `${title} starts ${start.toLocaleString('en-RW', { timeZone: event.get('timezone') || 'Africa/Kigali' })}.`;

        await CalendarNotification.create({
          user_id: String(row.get('user_id')),
          type: 'event_reminder',
          title: 'Event reminder',
          message,
          calendar_id: String(row.get('calendar_id')),
          event_id: String(row.get('event_id')),
          metadata: { minutes_before: Number(row.get('minutes_before') || 0) },
        });

        this.realtime?.publish?.('calendar:event:reminder', {
          calendar,
          event,
          userIds: [String(row.get('user_id'))],
          payload: { title, message },
        });

        try {
          if (typeof this.events?.dispatch === 'function') {
            this.events.dispatch('calendar:reminder:due', {
              reminder: row.toJSON?.() || row,
              event: event.toJSON?.() || event,
              calendar: calendar?.toJSON?.() || calendar,
            });
          }
        } catch {}

        row
          .set('status', 'sent')
          .set('sent_at', new Date())
          .set('lease_until', null)
          .set('last_error', '');
        await row.save();
        result.sent++;
      } catch (error) {
        const attempts = Number(row.get('attempts') || 1);
        const terminal = attempts >= maxAttempts;
        const retryDelay = Math.min(60 * 60_000, 30_000 * (2 ** Math.max(0, attempts - 1)));
        row
          .set('status', terminal ? 'failed' : 'pending')
          .set('available_at', terminal ? row.get('available_at') : new Date(Date.now() + retryDelay))
          .set('lease_until', null)
          .set('last_error', String(error?.message || error).slice(0, 2000));
        await row.save().catch(() => {});
        result.failed++;
        this.logger?.warn?.('[CalendarReminderService] reminder failed', {
          reminderId: idOf(row),
          attempts,
          terminal,
          error: error?.message || String(error),
        });
      }
    }

    return result;
  }

}

export default CalendarReminderService;
