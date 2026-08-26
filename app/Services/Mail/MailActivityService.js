// app/Services/Mail/MailActivityService.js

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import MailActivityLog from '#models/MailActivityLog.js';
import { currentUserId, idOf, requestMeta, safePayload } from './MailSupport.js';

export default class MailActivityService {
  constructor({ events = null, logger = console } = {}) {
    this.events = events;
    this.logger = logger || console;
  }

  async log({ req = null, actorId = '', action, message = null, thread = null, mailboxItem = null, before = null, after = null, details = {} }) {
    if (!action) return null;
    const meta = requestMeta(req);
    try {
      const row = await MailActivityLog.create({
        actor_id: actorId || currentUserId(req),
        action,
        message_id: message?.get?.('_id') || message?._id || null,
        thread_id: thread?.get?.('_id') || thread?._id || message?.get?.('thread_id') || message?.thread_id || null,
        mailbox_item_id: mailboxItem?.get?.('_id') || mailboxItem?._id || null,
        before: before ? safePayload(before) : null,
        after: after ? safePayload(after) : null,
        details: safePayload(details),
        ...meta,
      });
      try {
        await Promise.resolve(this.events?.dispatch?.(`mail:${action}`, {
          activity_id: idOf(row),
          actor_id: actorId || currentUserId(req),
          message_id: message ? idOf(message) : '',
          thread_id: thread ? idOf(thread) : '',
          details: safePayload(details),
        }));
      } catch {}
      return row;
    } catch (error) {
      this.logger?.warn?.('[MailActivityService] Could not write activity log:', error?.message || error);
      return null;
    }
  }
}
