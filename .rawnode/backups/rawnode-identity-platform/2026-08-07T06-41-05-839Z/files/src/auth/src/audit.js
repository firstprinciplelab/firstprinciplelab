'use strict';

import { safeAuthPayload } from './support.js';

export class AuthAudit {
  constructor({ events = null, logger = console, enabled = true } = {}) {
    this.events = events;
    this.logger = logger || console;
    this.enabled = enabled !== false;
  }

  async record(event, payload = {}) {
    if (!this.enabled) return;
    const name = event.startsWith('auth:') ? event : `auth:${event}`;
    const safe = sanitizeAuditPayload(payload);

    try {
      if (this.events && typeof this.events.dispatch === 'function') {
        await this.events.dispatch(name, safe);
      }
    } catch (err) {
      this.logger?.warn?.('[auth:audit] event dispatch failed', { event: name, error: err?.message });
    }

    try {
      this.logger?.info?.(`[auth] ${name}`, safe);
    } catch {}
  }

  attempting(ctx = {}) { return this.record('attempting', safeAuthPayload(ctx)); }
  loginSucceeded(ctx = {}) { return this.record('login:succeeded', safeAuthPayload(ctx)); }
  loginFailed(ctx = {}) { return this.record('login:failed', safeAuthPayload(ctx)); }
  logout(ctx = {}) { return this.record('logout', safeAuthPayload(ctx)); }
  denied(ctx = {}) { return this.record('gate:denied', safeAuthPayload(ctx)); }
}

const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|mfa|totp|recovery/i;

function sanitizeAuditPayload(value, depth = 0) {
  if (value == null) return value;
  if (depth > 4) return '[truncated]';
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 30).map((x) => sanitizeAuditPayload(x, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SECRETISH.test(k) ? '[redacted]' : sanitizeAuditPayload(v, depth + 1);
  }
  return out;
}
