"use strict";

import { Router } from "#Router";

// enterprise calendar routes
import CalendarController from '#controllers/Admin/CalendarController.js';


// Access middleware aliases are installed by src/foundation/providers/AccessServiceProvider.js.
// `staff` is the employee/cashier/server role in the current User model.
const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';



// Public calendar endpoints must appear before the generic :slug page route.
Router.get('/calendar/public/:slug/events', [CalendarController, 'publicEvents'])
  .name('calendar.public.events');

Router.get('/calendar/public/:slug', [CalendarController, 'publicPage'])
  .name('calendar.public.show');

Router.get('/app-calendar', [CalendarController, 'index'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('app.calendar');

Router.get('/admin/calendar/bootstrap', [CalendarController, 'bootstrap'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.bootstrap');

Router.get('/admin/calendar/users', [CalendarController, 'users'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.users');

Router.get('/admin/calendar/events', [CalendarController, 'events'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.events');

Router.post('/admin/calendar/events', [CalendarController, 'store'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.events.store');

// Keep static event suffixes before /admin/calendar/events/:id.
Router.get('/admin/calendar/events/:id/activity', [CalendarController, 'activity'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.events.activity');

Router.post('/admin/calendar/events/:id/respond', [CalendarController, 'respond'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.events.respond');

Router.get('/admin/calendar/events/:id', [CalendarController, 'show'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.events.show');

Router.patch('/admin/calendar/events/:id', [CalendarController, 'update'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.events.update');

Router.delete('/admin/calendar/events/:id', [CalendarController, 'destroy'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.events.destroy');

Router.post('/admin/calendar/calendars', [CalendarController, 'storeCalendar'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.calendars.store');

// Keep member/respond suffixes before /admin/calendar/calendars/:id.
Router.post('/admin/calendar/calendars/:id/respond', [CalendarController, 'respondCalendarInvite'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.calendars.respond');

Router.get('/admin/calendar/calendars/:id/members', [CalendarController, 'members'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.calendars.members.index');

Router.post('/admin/calendar/calendars/:id/members', [CalendarController, 'inviteMember'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.calendars.members.store');

Router.patch('/admin/calendar/calendars/:id/members/:userId', [CalendarController, 'updateMember'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.calendars.members.update');

Router.delete('/admin/calendar/calendars/:id/members/:userId', [CalendarController, 'removeMember'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.calendars.members.destroy');

Router.get('/admin/calendar/calendars/:id', [CalendarController, 'showCalendar'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.calendars.show');

Router.patch('/admin/calendar/calendars/:id', [CalendarController, 'updateCalendar'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.calendars.update');

Router.delete('/admin/calendar/calendars/:id', [CalendarController, 'destroyCalendar'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.calendars.destroy');

Router.get('/admin/calendar/notifications', [CalendarController, 'notifications'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.notifications');

Router.patch('/admin/calendar/notifications/:id/read', [CalendarController, 'markNotificationRead'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.calendar.notifications.read');

Router.post('/admin/calendar/reminders/dispatch', [CalendarController, 'dispatchReminders'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.calendar.reminders.dispatch');

  export default Router;
