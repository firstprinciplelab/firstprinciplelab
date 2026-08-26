// scripts/dispatch-calendar-reminders.js
// Run every minute through the RawNode scheduler/cron process.

import { Application } from '../src/foundation/Application.js';
import CalendarService from '../app/Services/Calendar/CalendarService.js';

const app = new Application(process.cwd());
await app.boot();
await app.mongo?.().ready?.();

try {
  let service;
  try { service = app.resolve('calendar.service'); }
  catch {
    service = new CalendarService({
      access: app.resolve?.('access'),
      events: app.resolve?.('events'),
      ws: app.resolve?.('ws'),
      cache: app.resolve?.('cache'),
      logger: app.resolve?.('logger') || console,
    });
  }

  const result = await service.reminders.dispatchDue({
    limit: Number(process.env.CALENDAR_REMINDER_BATCH || 100) || 100,
  });
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
} finally {
  await app.shutdown?.();
}
