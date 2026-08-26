// app/Services/Calendar/CalendarRealtimeService.js

import { idOf } from './CalendarAccessService.js';

function safeDispatch(events, name, payload) {
  try {
    if (typeof events?.dispatch === 'function') return events.dispatch(name, payload);
    if (typeof events?.emit === 'function') return events.emit(name, payload);
  } catch {}
  return false;
}

function safeRoom(ws, room, event, payload) {
  try {
    if (!ws || !room) return false;
    if (typeof ws.to === 'function') return ws.to(room).emit(event, payload);
    if (typeof ws.in === 'function') return ws.in(room).emit(event, payload);
  } catch {}
  return false;
}

export class CalendarRealtimeService {
  constructor({ events = null, ws = null, logger = console } = {}) {
    this.events = events;
    this.ws = ws;
    this.logger = logger || console;
  }

  publish(name, { calendar = null, event = null, userIds = [], payload = {} } = {}) {
    const calendarId = idOf(calendar) || String(payload.calendar_id || payload.calendarId || '');
    const eventId = idOf(event) || String(payload.event_id || payload.eventId || '');
    const message = {
      type: name,
      calendarId,
      eventId,
      at: new Date().toISOString(),
      ...payload,
    };

    safeDispatch(this.events, name, message);
    safeDispatch(this.events, 'calendar:changed', message);

    if (calendarId) {
      safeRoom(this.ws, `calendar:${calendarId}`, 'calendar:changed', message);
      safeRoom(this.ws, `calendar:${calendarId}`, name, message);
    }

    for (const uid of new Set((userIds || []).map(String).filter(Boolean))) {
      safeRoom(this.ws, `user:${uid}`, 'calendar:changed', message);
      safeRoom(this.ws, `user:${uid}`, name, message);
    }

    return message;
  }
}

export default CalendarRealtimeService;
