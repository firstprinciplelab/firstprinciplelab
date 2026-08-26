// app/Services/Kanban/KanbanRealtimeTicketService.js
'use strict';

import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { userId, userRole, httpError } from './KanbanSupport.js';

function b64urlEncode(value) {
  return Buffer.from(value).toString('base64url');
}

function b64urlDecode(value) {
  return Buffer.from(String(value || ''), 'base64url').toString('utf8');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

export class KanbanRealtimeTicketService {
  constructor({ secret = null, ttlSeconds = null, issuer = 'mama-africa-kanban' } = {}) {
    this.secret = String(
      secret
      || process.env.KANBAN_REALTIME_SECRET
      || process.env.RAWNODE_APP_KEY
      || process.env.APP_KEY
      || '',
    );
    this.ttlSeconds = Math.max(30, Math.min(3600, Number(ttlSeconds || process.env.KANBAN_REALTIME_TICKET_TTL || 180)));
    this.issuer = issuer;
  }

  assertConfigured() {
    if (this.secret.length < 24) {
      throw httpError(503, 'Kanban realtime signing is not configured.', 'KANBAN_REALTIME_NOT_CONFIGURED');
    }
  }

  signature(encodedPayload) {
    return createHmac('sha256', this.secret).update(encodedPayload).digest('base64url');
  }

  sign(user, extra = {}) {
    this.assertConfigured();
    const now = Math.floor(Date.now() / 1000);
    const payload = {
      iss: this.issuer,
      sub: userId(user),
      role: userRole(user),
      iat: now,
      exp: now + this.ttlSeconds,
      nonce: randomUUID(),
      ...extra,
    };
    if (!payload.sub) throw httpError(401, 'Unauthenticated.', 'UNAUTHENTICATED');
    const encoded = b64urlEncode(JSON.stringify(payload));
    return `${encoded}.${this.signature(encoded)}`;
  }

  verify(ticket) {
    this.assertConfigured();
    const [encoded, signature] = String(ticket || '').split('.');
    if (!encoded || !signature || !safeEqual(signature, this.signature(encoded))) {
      throw httpError(401, 'Invalid Kanban realtime ticket.', 'KANBAN_REALTIME_TICKET_INVALID');
    }

    let payload;
    try { payload = JSON.parse(b64urlDecode(encoded)); }
    catch { throw httpError(401, 'Invalid Kanban realtime ticket.', 'KANBAN_REALTIME_TICKET_INVALID'); }

    const now = Math.floor(Date.now() / 1000);
    if (payload.iss !== this.issuer || !payload.sub || Number(payload.exp || 0) <= now) {
      throw httpError(401, 'Kanban realtime ticket expired.', 'KANBAN_REALTIME_TICKET_EXPIRED');
    }
    return payload;
  }
}

export default KanbanRealtimeTicketService;
