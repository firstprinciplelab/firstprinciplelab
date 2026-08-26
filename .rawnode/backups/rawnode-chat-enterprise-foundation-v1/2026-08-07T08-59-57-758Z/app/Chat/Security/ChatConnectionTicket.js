'use strict';

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { chatError } from '../../Websocket/Support/ChatError.js';

export default class ChatConnectionTicket {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.required = options.required === true;
    this.secret = normalizeSecret(options.secret);
    this.ttlMs = Math.max(5_000, Number(options.ttlMs) || 300_000);
    this.namespace = options.namespace || '/chat';
    this.issuer = options.issuer || 'rawnode-chat';
    this.audience = options.audience || 'rawnode-chat-websocket';
    if (this.required && !this.secret) {
      const error = new Error('CHAT_CONNECTION_TICKET_SECRET is required when Chat connection tickets are required.');
      error.code = 'CHAT_TICKET_SECRET_REQUIRED';
      throw error;
    }
  }

  issue(input = {}) {
    if (!this.enabled || !this.secret) return null;
    const now = Date.now();
    const payload = Object.freeze({
      v: 1, iss: this.issuer, aud: this.audience, ns: input.namespace || this.namespace,
      sub: input.userId ? String(input.userId) : null, guest: input.guest === true,
      iat: now, exp: now + this.ttlMs, nonce: randomBytes(12).toString('base64url'),
    });
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    return `${encoded}.${this._signature(encoded)}`;
  }

  verify(token, context = {}) {
    if (!this.enabled) return null;
    if (!token) {
      if (!this.required) return null;
      throw chatError('A valid Chat connection ticket is required.', 'CHAT_CONNECTION_TICKET_REQUIRED', { status: 401, expose: true });
    }
    if (!this.secret) throw chatError('Chat connection ticket verification is unavailable.', 'CHAT_STORAGE_UNAVAILABLE', { status: 503, retryable: true, expose: false });
    const [encoded, supplied] = String(token).split('.');
    if (!encoded || !supplied || !secureEqual(supplied, this._signature(encoded))) {
      throw chatError('The Chat connection ticket is invalid.', 'CHAT_CONNECTION_TICKET_INVALID', { status: 401, expose: true });
    }
    let payload;
    try { payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')); }
    catch { throw chatError('The Chat connection ticket is invalid.', 'CHAT_CONNECTION_TICKET_INVALID', { status: 401, expose: true }); }
    if (payload.iss !== this.issuer || payload.aud !== this.audience || Number(payload.exp) <= Date.now()) {
      throw chatError('The Chat connection ticket has expired or is not valid for this application.', 'CHAT_CONNECTION_TICKET_EXPIRED', { status: 401, expose: true });
    }
    const namespace = context.namespace || this.namespace;
    if (payload.ns !== namespace) throw chatError('The Chat connection ticket is not valid for this namespace.', 'CHAT_CONNECTION_TICKET_SCOPE', { status: 403, expose: true });
    if (payload.sub && context.userId && String(payload.sub) !== String(context.userId)) {
      throw chatError('The Chat connection ticket does not match the authenticated user.', 'CHAT_CONNECTION_TICKET_SUBJECT', { status: 403, expose: true });
    }
    return Object.freeze({ ...payload });
  }

  snapshot() { return Object.freeze({ enabled: this.enabled, required: this.required, configured: Boolean(this.secret), ttlMs: this.ttlMs, namespace: this.namespace }); }
  _signature(encoded) { return createHmac('sha256', this.secret).update(encoded).digest('base64url'); }
}
function normalizeSecret(value) { const text = value == null ? '' : String(value); return text.length >= 32 ? text : null; }
function secureEqual(left, right) { const a = Buffer.from(String(left)); const b = Buffer.from(String(right)); return a.length === b.length && timingSafeEqual(a, b); }
