'use strict';

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { NotificationConfigurationError, NotificationCsrfError } from '../Errors/NotificationErrors.js';

export class NotificationCsrf {
  constructor(options = {}) {
    this.secret = String(options.secret || '');
    this.production = options.production === true;
    this.ttlMs = Math.max(60_000, Number(options.ttlMs) || 30 * 60_000);
    if (this.production && this.secret.length < 32) {
      throw new NotificationConfigurationError('FPL notification CSRF requires a purpose-specific secret of at least 32 characters in production.');
    }
  }

  issue(actor, action, resource = '*') {
    const payload = {
      actorId: String(actor?.id || ''),
      sessionId: actor?.sessionId || null,
      action: String(action || ''),
      resource: String(resource || '*'),
      expiresAt: Date.now() + this.ttlMs,
      nonce: randomBytes(16).toString('base64url'),
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${encoded}.${this.sign(encoded)}`;
  }

  verify(token, actor, action, resource = '*') {
    const [encoded, signature] = String(token || '').split('.');
    if (!encoded || !signature || !constant(signature, this.sign(encoded))) throw new NotificationCsrfError('The notification security token is invalid.');
    let payload;
    try { payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')); }
    catch { throw new NotificationCsrfError('The notification security token is malformed.'); }
    if (payload.expiresAt <= Date.now()) throw new NotificationCsrfError('The notification security token has expired.');
    if (payload.actorId !== String(actor?.id || '')) throw new NotificationCsrfError('The notification security token belongs to another actor.');
    if ((payload.sessionId || null) !== (actor?.sessionId || null)) throw new NotificationCsrfError('The notification security token belongs to another session.');
    if (payload.action !== String(action || '') || payload.resource !== String(resource || '*')) throw new NotificationCsrfError('The notification security token does not authorize this operation.');
    return true;
  }

  sign(value) {
    const secret = this.secret || 'first-principle-lab-development-notification-csrf';
    return createHmac('sha256', secret).update(value).digest('base64url');
  }
}

function constant(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

export default NotificationCsrf;
