"use strict";

import { Router } from "#Router";


  //  Mail Center routes

import MailboxController from '#controllers/Admin/MailboxController.js';
import MailgunWebhookController from '#controllers/Webhooks/MailgunWebhookController.js';
  // routes/web.js additions



// Access middleware aliases are installed by src/foundation/providers/AccessServiceProvider.js.
// `staff` is the employee/cashier/server role in the current User model.
const CUSTOMER_AREA = 'role:customer|admin|super-admin';
const EMPLOYEE_AREA = 'role:staff|admin|super-admin';
const ADMIN_AREA = 'role:admin|super-admin';
const SUPER_ADMIN_AREA = 'role:super-admin';




Router.get('/app-email', [MailboxController, 'index'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('app.email');

Router.get('/admin/mail/bootstrap', [MailboxController, 'bootstrap'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.bootstrap');

Router.get('/admin/mail/messages', [MailboxController, 'messages'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.messages');

Router.post('/admin/mail/messages/send', [MailboxController, 'send'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.send');

Router.post('/admin/mail/drafts', [MailboxController, 'saveDraft'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.drafts.store');

Router.patch('/admin/mail/drafts/:id', [MailboxController, 'updateDraft'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.drafts.update');

Router.post('/admin/mail/messages/bulk', [MailboxController, 'bulk'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.messages.bulk');

Router.get('/admin/mail/contacts', [MailboxController, 'contacts'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.contacts');

Router.post('/admin/mail/labels', [MailboxController, 'createLabel'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.labels.store');

Router.delete('/admin/mail/labels/:id', [MailboxController, 'deleteLabel'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.labels.destroy');

Router.post('/admin/mail/attachments', [MailboxController, 'upload'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.attachments.store');

Router.get('/admin/mail/attachments/:id/download', [MailboxController, 'downloadAttachment'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.attachments.download');

Router.delete('/admin/mail/attachments/:id', [MailboxController, 'deleteAttachment'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.attachments.destroy');

Router.get('/admin/mail/realtime-ticket', [MailboxController, 'realtimeTicket'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.realtime.ticket');

Router.get('/admin/mail/health', [MailboxController, 'health'])
  .middleware('auth', ADMIN_AREA)
  .name('admin.mail.health');

Router.post('/admin/mail/messages/:id/reply', [MailboxController, 'reply'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.messages.reply');

Router.patch('/admin/mail/messages/:id/state', [MailboxController, 'state'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.messages.state');

Router.get('/admin/mail/messages/:id/activity', [MailboxController, 'activity'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.messages.activity');

Router.post('/admin/mail/messages/:id/cancel-schedule', [MailboxController, 'cancelScheduled'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.messages.cancelSchedule');

// Keep the generic message route after every more-specific /messages/:id/* route.
Router.get('/admin/mail/messages/:id', [MailboxController, 'show'])
  .middleware('auth', EMPLOYEE_AREA)
  .name('admin.mail.messages.show');

// Mailgun calls these routes without a browser session. Authenticity is enforced
// by Mailgun HMAC signatures in MailInboundService.
Router.post('/webhooks/mailgun/inbound', [MailgunWebhookController, 'inbound'])
  .name('webhooks.mailgun.inbound');

Router.post('/webhooks/mailgun/events', [MailgunWebhookController, 'events'])
  .name('webhooks.mailgun.events');




// Router.get('/app-email', (req, res) => {
//     return res.render('app-email');
// }).middleware('auth', EMPLOYEE_AREA)
//   .name('app.email');

export default Router;
