// database/indexes/calendar.js

import { CalendarEvent } from '../../app/Models/CalendarEvent.js';

export async function syncCalendarIndexes() {
  await CalendarEvent.createIndexes([
    {
      key: { start: 1, end: 1, status: 1 },
      name: 'calendar_events_range_status_idx',
    },
    {
      key: { calendar: 1, start: 1 },
      name: 'calendar_events_calendar_start_idx',
    },
    {
      key: { created_by: 1, start: -1 },
      name: 'calendar_events_created_by_start_idx',
    },
  ]);
}