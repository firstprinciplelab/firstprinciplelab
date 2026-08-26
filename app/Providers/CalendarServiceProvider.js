// app/Providers/CalendarServiceProvider.js

import CalendarService from '../Services/Calendar/CalendarService.js';
import { userId } from '../Services/Calendar/CalendarAccessService.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

function socketUser(socket) {
  return socket?.data?.user
    || socket?.request?.user
    || socket?.handshake?.user
    || socket?.auth?.user
    || null;
}

export default class CalendarServiceProvider {
  static dependencies = ['app'];
  static priority = 35;

  constructor(app) {
    this.app = app;
    this._socketBound = false;
  }

  register() {
    this.app.singleton('calendar.service', () => new CalendarService({
      access: safeResolve(this.app, 'access'),
      events: safeResolve(this.app, 'events'),
      ws: safeResolve(this.app, 'ws') || safeResolve(this.app, 'websocket'),
      cache: safeResolve(this.app, 'cache'),
      logger: safeResolve(this.app, 'logger', console),
    }));

    this.app.singleton('calendar.access', () => this.app.resolve('calendar.service').access);
    this.app.singleton('calendar.activity', () => this.app.resolve('calendar.service').activity);
    this.app.singleton('calendar.realtime', () => this.app.resolve('calendar.service').realtime);
    this.app.singleton('calendar.reminders', () => this.app.resolve('calendar.service').reminders);

    if (typeof this.app.calendar !== 'function') {
      this.app.calendar = () => this.app.resolve('calendar.service');
    }
  }

  async boot() {
    this.bindSocketNamespace();
  }

  bindSocketNamespace() {
    if (this._socketBound || process.env.CALENDAR_REALTIME === 'false') return;
    const ws = safeResolve(this.app, 'ws') || safeResolve(this.app, 'websocket');
    if (!ws?.of) return;

    const namespace = ws.of('/calendar');
    if (!namespace?.on) return;

    namespace.on('connection', (socket) => {
      const user = socketUser(socket);
      const uid = userId(user);

      if (uid) socket.join?.(`user:${uid}`);

      socket.on?.('calendar:subscribe', async (payload = {}, ack = null) => {
        try {
          if (!user || !uid) throw new Error('Unauthenticated calendar socket.');

          const service = this.app.resolve('calendar.service');
          const visible = await service.visibleCalendars(user, { includePublic: true, includePending: false });
          const allowed = new Set(visible.map((calendar) => String(calendar.get('_id'))));
          const requested = Array.isArray(payload.calendarIds) ? payload.calendarIds.map(String) : [];
          const subscribed = [];

          for (const calendarId of requested) {
            if (!allowed.has(calendarId)) continue;
            socket.join?.(`calendar:${calendarId}`);
            subscribed.push(calendarId);
          }

          if (typeof ack === 'function') ack({ ok: true, subscribed });
        } catch (error) {
          if (typeof ack === 'function') ack({ ok: false, message: error?.message || 'Calendar subscription failed.' });
        }
      });

      socket.on?.('calendar:unsubscribe', (payload = {}, ack = null) => {
        const requested = Array.isArray(payload.calendarIds) ? payload.calendarIds.map(String) : [];
        for (const calendarId of requested) socket.leave?.(`calendar:${calendarId}`);
        if (typeof ack === 'function') ack({ ok: true, unsubscribed: requested });
      });
    });

    this._socketBound = true;
  }
}

export { CalendarServiceProvider };