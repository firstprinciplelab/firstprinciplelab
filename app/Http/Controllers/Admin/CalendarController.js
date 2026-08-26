// app/Http/Controllers/Admin/CalendarController.js

import CalendarService, { clean } from '#services/CalendarService.js';

function param(req, key, fallback = undefined) {
  return req?.params?.[key] ?? req?.param?.(key) ?? fallback;
}

function query(req, key, fallback = undefined) {
  if (req?.query && req.query[key] !== undefined) return req.query[key];
  if (typeof req?.input === 'function') {
    const current = req.input(key, undefined);
    if (current !== undefined) return current;
  }

  try {
    const rawUrl = req?.url || req?.originalUrl || '';
    const parsed = new URL(rawUrl, 'http://rawnode.local');
    return parsed.searchParams.has(key) ? parsed.searchParams.get(key) : fallback;
  } catch {
    return fallback;
  }
}

function body(req) {
  return req?.body && typeof req.body === 'object' ? req.body : Object.create(null);
}

function statusOf(error, fallback = 500) {
  const status = Number(error?.statusCode ?? error?.status ?? error?.code);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

function errorPayload(error, fallbackMessage) {
  const status = statusOf(error);
  const expose = process.env.APP_ENV !== 'production' || status < 500;
  return {
    ok: false,
    error: {
      code: typeof error?.code === 'string' ? error.code : 'calendar_error',
      message: expose ? (error?.message || fallbackMessage) : fallbackMessage,
      details: expose ? (error?.details || null) : null,
      status,
    },
    message: expose ? (error?.message || fallbackMessage) : fallbackMessage,
  };
}

function respondError(res, error, fallbackMessage) {
  return res.status(statusOf(error)).json(errorPayload(error, fallbackMessage));
}

export default class CalendarController {
  service(req) {
    return CalendarService.fromRequest(req);
  }

  async index(req, res) {
    try {
      const bootstrap = await this.service(req).bootstrap(req);
      return res.render('app-calendar', {
        calendarBootstrap: bootstrap,
        calendarUrls: {
          bootstrap: '/admin/calendar/bootstrap',
          events: '/admin/calendar/events',
          calendars: '/admin/calendar/calendars',
          users: '/admin/calendar/users',
          show: '/admin/calendar/events/:id',
          update: '/admin/calendar/events/:id',
          destroy: '/admin/calendar/events/:id',
          respond: '/admin/calendar/events/:id/respond',
          activity: '/admin/calendar/events/:id/activity',
          notifications: '/admin/calendar/notifications',
        },
      });
    } catch (error) {
      return respondError(res, error, 'Could not load calendar.');
    }
  }

  async bootstrap(req, res) {
    try {
      return res.json({ ok: true, ...(await this.service(req).bootstrap(req)) });
    } catch (error) {
      return respondError(res, error, 'Could not load calendar configuration.');
    }
  }

  async users(req, res) {
    try {
      this.service(req).currentUser(req);
      const users = await this.service(req).activeUsers();
      return res.json({ ok: true, data: users, users, meta: { count: users.length } });
    } catch (error) {
      return respondError(res, error, 'Could not load calendar users.');
    }
  }

  async events(req, res) {
    try {
      const result = await this.service(req).listEvents(req, {
        start: query(req, 'start'),
        end: query(req, 'end'),
        calendar_ids: query(req, 'calendar_ids', query(req, 'calendarIds', query(req, 'calendars', ''))),
        scope: query(req, 'scope', 'mine,shared,invited,public'),
        status: query(req, 'status', ''),
        type: query(req, 'type', ''),
      });
      return res.json({ ok: true, data: result.events, ...result });
    } catch (error) {
      return respondError(res, error, 'Could not load calendar events.');
    }
  }

  async store(req, res) {
    try {
      const event = await this.service(req).createEvent(req, body(req));
      return res.status(201).json({ ok: true, message: 'Event created successfully.', event });
    } catch (error) {
      return respondError(res, error, 'Could not create event.');
    }
  }

  async show(req, res) {
    try {
      const event = await this.service(req).showEvent(req, param(req, 'id'));
      return res.json({ ok: true, event });
    } catch (error) {
      return respondError(res, error, 'Could not load event.');
    }
  }

  async update(req, res) {
    try {
      const event = await this.service(req).updateEvent(req, param(req, 'id'), body(req));
      return res.json({ ok: true, message: 'Event updated successfully.', event });
    } catch (error) {
      return respondError(res, error, 'Could not update event.');
    }
  }

  async destroy(req, res) {
    try {
      const result = await this.service(req).deleteEvent(req, param(req, 'id'));
      return res.json({ ok: true, message: 'Event cancelled successfully.', ...result });
    } catch (error) {
      return respondError(res, error, 'Could not cancel event.');
    }
  }

  async respond(req, res) {
    try {
      const result = await this.service(req).respondEventInvitation(req, param(req, 'id'), body(req));
      return res.json({ ok: true, message: `Invitation ${result.response}.`, ...result });
    } catch (error) {
      return respondError(res, error, 'Could not respond to invitation.');
    }
  }

  async activity(req, res) {
    try {
      const data = await this.service(req).activityForEvent(req, param(req, 'id'), {
        limit: query(req, 'limit', 100),
      });
      return res.json({ ok: true, data, activity: data, meta: { count: data.length } });
    } catch (error) {
      return respondError(res, error, 'Could not load event activity.');
    }
  }

  async storeCalendar(req, res) {
    try {
      const calendar = await this.service(req).createCalendar(req, body(req));
      return res.status(201).json({ ok: true, message: 'Calendar created successfully.', calendar });
    } catch (error) {
      return respondError(res, error, 'Could not create calendar.');
    }
  }

  async showCalendar(req, res) {
    try {
      const { user, calendar } = await this.service(req).findCalendarForUser(req, param(req, 'id'), 'view');
      return res.json({
        ok: true,
        calendar: await this.service(req).serializeCalendar(calendar, user, await this.service(req).access.member(calendar, user)),
      });
    } catch (error) {
      return respondError(res, error, 'Could not load calendar.');
    }
  }

  async updateCalendar(req, res) {
    try {
      const calendar = await this.service(req).updateCalendar(req, param(req, 'id'), body(req));
      return res.json({ ok: true, message: 'Calendar updated successfully.', calendar });
    } catch (error) {
      return respondError(res, error, 'Could not update calendar.');
    }
  }

  async destroyCalendar(req, res) {
    try {
      const result = await this.service(req).archiveCalendar(req, param(req, 'id'));
      return res.json({ ok: true, message: 'Calendar archived successfully.', ...result });
    } catch (error) {
      return respondError(res, error, 'Could not archive calendar.');
    }
  }

  async members(req, res) {
    try {
      const data = await this.service(req).membersForCalendar(req, param(req, 'id'));
      return res.json({ ok: true, data, members: data, meta: { count: data.length } });
    } catch (error) {
      return respondError(res, error, 'Could not load calendar members.');
    }
  }

  async inviteMember(req, res) {
    try {
      const member = await this.service(req).inviteCalendarMember(req, param(req, 'id'), body(req));
      return res.status(201).json({ ok: true, message: 'Calendar invitation sent.', member });
    } catch (error) {
      return respondError(res, error, 'Could not invite calendar member.');
    }
  }

  async respondCalendarInvite(req, res) {
    try {
      const result = await this.service(req).respondCalendarInvitation(req, param(req, 'id'), body(req));
      return res.json({ ok: true, message: `Calendar invitation ${result.response}.`, ...result });
    } catch (error) {
      return respondError(res, error, 'Could not respond to calendar invitation.');
    }
  }

  async updateMember(req, res) {
    try {
      const member = await this.service(req).updateCalendarMember(req, param(req, 'id'), param(req, 'userId'), body(req));
      return res.json({ ok: true, message: 'Calendar member updated.', member });
    } catch (error) {
      return respondError(res, error, 'Could not update calendar member.');
    }
  }

  async removeMember(req, res) {
    try {
      const result = await this.service(req).removeCalendarMember(req, param(req, 'id'), param(req, 'userId'));
      return res.json({ ok: true, message: 'Calendar member removed.', ...result });
    } catch (error) {
      return respondError(res, error, 'Could not remove calendar member.');
    }
  }

  async notifications(req, res) {
    try {
      const data = await this.service(req).notificationsForUser(req, {
        unreadOnly: ['1', 'true', 'yes'].includes(String(query(req, 'unread', '')).toLowerCase()),
        limit: query(req, 'limit', 100),
      });
      return res.json({ ok: true, data, notifications: data, meta: { count: data.length } });
    } catch (error) {
      return respondError(res, error, 'Could not load calendar notifications.');
    }
  }

  async markNotificationRead(req, res) {
    try {
      const result = await this.service(req).markNotificationRead(req, param(req, 'id'));
      return res.json({ ok: true, ...result });
    } catch (error) {
      return respondError(res, error, 'Could not update notification.');
    }
  }

  async publicPage(req, res) {
    try {
      const slug = clean(param(req, 'slug'), 160);
      const result = await this.service(req).publicEvents(slug, {
        start: query(req, 'start'),
        end: query(req, 'end'),
      });
      return res.render('public-calendar', {
        publicCalendar: result.calendar,
        publicCalendarEvents: result.events,
        publicCalendarSlug: slug,
      });
    } catch (error) {
      const status = statusOf(error, 404);
      if (typeof res.status === 'function' && typeof res.send === 'function') {
        return res.status(status).send(status === 404
          ? 'This public calendar is unavailable.'
          : 'Could not load public calendar.');
      }
      return respondError(res, error, 'Could not load public calendar.');
    }
  }

  async publicEvents(req, res) {
    try {
      const result = await this.service(req).publicEvents(param(req, 'slug'), {
        start: query(req, 'start'),
        end: query(req, 'end'),
      });
      return res.json({ ok: true, ...result, data: result.events });
    } catch (error) {
      return respondError(res, error, 'Could not load public calendar events.');
    }
  }

  async dispatchReminders(req, res) {
    try {
      this.service(req).currentUser(req);
      const result = await this.service(req).reminders.dispatchDue({
        limit: Number(body(req).limit || query(req, 'limit', 100)) || 100,
      });
      return res.json({ ok: true, result });
    } catch (error) {
      return respondError(res, error, 'Could not dispatch calendar reminders.');
    }
  }
}

export { CalendarController };