// app/Services/Mail/MailRealtimeService.js


import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import { safePayload } from './MailSupport.js';

export function mailUserRoom(userId) { return `mail.user.${String(userId || '').trim()}`; }

export default class MailRealtimeService {
  constructor({ events = null, ws = null, logger = console } = {}) {
    this.events = events;
    this.ws = ws;
    this.logger = logger || console;
  }

  async emit(name, payload = {}, userIds = []) {
    const event = String(name || '').trim();
    if (!event) return;
    const body = safePayload(payload);

    try {
      await Promise.resolve(this.events?.dispatch?.(event, body));
    } catch (error) {
      this.logger?.debug?.('[MailRealtimeService] event dispatch failed', error?.message || error);
    }

    const namespace = this.ws?.of?.('/mail') || this.ws;
    if (!namespace?.to) return;

    for (const userId of [...new Set((userIds || []).map(String).filter(Boolean))]) {
      try { namespace.to(mailUserRoom(userId)).emit(event, body); }
      catch (error) { this.logger?.debug?.('[MailRealtimeService] websocket emit failed', error?.message || error); }
    }
  }
}
