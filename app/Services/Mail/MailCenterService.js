// app/Services/Mail/MailCenterService.js

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();


import MailRealtimeService from './MailRealtimeService.js';
import MailRealtimeTicketService from './MailRealtimeTicketService.js';
import MailUploadService from './MailUploadService.js';
import MailActivityService from './MailActivityService.js';
import MailboxService from './MailboxService.js';
import MailDispatchService from './MailDispatchService.js';
import MailInboundService from './MailInboundService.js';

export default class MailCenterService {
  constructor({ mail = null, storage = null, events = null, ws = null, cache = null, logger = console } = {}) {
    this.mail = mail;
    this.storage = storage;
    this.events = events;
    this.ws = ws;
    this.cache = cache;
    this.logger = logger || console;

    this.realtime = new MailRealtimeService({ events, ws, logger: this.logger });
    this.tickets = new MailRealtimeTicketService();
    this.uploads = new MailUploadService({ storage, logger: this.logger });
    this.activity = new MailActivityService({ events, logger: this.logger });
    this.mailbox = new MailboxService({
      mail,
      storage,
      events,
      ws,
      cache,
      logger: this.logger,
      realtime: this.realtime,
      activity: this.activity,
      uploads: this.uploads,
    });
    this.dispatch = new MailDispatchService({
      mail,
      storage,
      mailbox: this.mailbox,
      uploads: this.uploads,
      realtime: this.realtime,
      activity: this.activity,
      logger: this.logger,
    });
    this.inbound = new MailInboundService({
      uploads: this.uploads,
      realtime: this.realtime,
      activity: this.activity,
      logger: this.logger,
    });
  }

  health() {
    let mailHealth = null;
    try { mailHealth = this.mail?.health?.() || null; } catch {}
    return {
      service: 'mail-center',
      status: 'ok',
      mail: mailHealth,
      realtime: process.env.MAIL_REALTIME !== 'false',
      attachment_disk: this.uploads.diskName,
      checked_at: new Date().toISOString(),
    };
  }
}
