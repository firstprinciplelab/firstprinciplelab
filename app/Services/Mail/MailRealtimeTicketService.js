// app/Services/Mail/MailRealtimeTicketService.js


import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import crypto from 'node:crypto';
import { httpError } from './MailSupport.js';

function b64url(value) { return Buffer.from(value).toString('base64url'); }
function decode(value) { return Buffer.from(String(value || ''), 'base64url').toString('utf8'); }

export default class MailRealtimeTicketService {
  constructor(options = {}) {
    this.secret = String(options.secret || process.env.MAIL_REALTIME_SECRET || process.env.APP_KEY || '');
    this.ttl = Math.max(30, Number(options.ttl || process.env.MAIL_REALTIME_TICKET_TTL || 180));
  }

  issue(userId) {
    if (!this.secret) throw httpError(500, 'Mail realtime secret is not configured.', 'MAIL_REALTIME_SECRET_MISSING');
    const now = Math.floor(Date.now() / 1000);
    const payload = { sub: String(userId), iat: now, exp: now + this.ttl, nonce: crypto.randomBytes(10).toString('hex') };
    const encoded = b64url(JSON.stringify(payload));
    const signature = crypto.createHmac('sha256', this.secret).update(encoded).digest('base64url');
    return `${encoded}.${signature}`;
  }

  verify(ticket) {
    if (!this.secret) throw httpError(500, 'Mail realtime secret is not configured.', 'MAIL_REALTIME_SECRET_MISSING');
    const [encoded, signature] = String(ticket || '').split('.');
    if (!encoded || !signature) throw httpError(401, 'Invalid mail realtime ticket.', 'MAIL_REALTIME_TICKET_INVALID');
    const expected = crypto.createHmac('sha256', this.secret).update(encoded).digest('base64url');
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw httpError(401, 'Invalid mail realtime ticket.', 'MAIL_REALTIME_TICKET_INVALID');
    let payload;
    try { payload = JSON.parse(decode(encoded)); }
    catch { throw httpError(401, 'Invalid mail realtime ticket.', 'MAIL_REALTIME_TICKET_INVALID'); }
    if (!payload?.sub || Number(payload.exp || 0) < Math.floor(Date.now() / 1000)) {
      throw httpError(401, 'Mail realtime ticket expired.', 'MAIL_REALTIME_TICKET_EXPIRED');
    }
    return payload;
  }
}
