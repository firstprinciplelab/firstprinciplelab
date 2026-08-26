'use strict';

import { parseDurationMs, parseBytes } from '../support/config.js';

export class RoutePolicy {
  constructor(input = {}) {
    this.session = input.session ?? input.usesSession ?? null;
    this.csrf = input.csrf ?? input.usesCsrf ?? null;
    this.body = normalizeBodyPolicy(input.body ?? input.bodyPolicy ?? null);
    this.auth = input.auth ?? input.authPolicy ?? null;
    this.rateLimit = normalizeRateLimit(input.rateLimit ?? input.rateLimitPolicy ?? null);
    this.timeoutMs = input.timeoutMs ?? (input.timeout ? parseDurationMs(input.timeout, 0) : null);
    this.cache = input.cache ?? null;
    this.response = input.response ?? null;
    this.observability = input.observability ?? null;
  }

  merge(input = {}) {
    const next = new RoutePolicy(this);
    const other = input instanceof RoutePolicy ? input : new RoutePolicy(input);
    for (const key of Object.keys(next)) {
      if (other[key] !== null && other[key] !== undefined) next[key] = other[key];
    }
    return next;
  }

  toJSON() {
    return {
      session: this.session,
      csrf: this.csrf,
      body: this.body,
      auth: this.auth,
      rateLimit: this.rateLimit,
      timeoutMs: this.timeoutMs,
      cache: this.cache,
      response: this.response,
      observability: this.observability,
    };
  }

  static from(route, defaults = {}) {
    const base = defaults instanceof RoutePolicy ? defaults : new RoutePolicy(defaults);
    return base.merge({ ...(route?.policy || {}),
      session: route?._usesSession ?? route?.usesSession ?? route?.policy?.session,
      csrf: route?.usesCsrf ?? route?.policy?.csrf,
      body: route?.bodyPolicy ?? route?.policy?.body,
      auth: route?.authPolicy ?? route?.policy?.auth,
      rateLimit: route?.rateLimitPolicy ?? route?.policy?.rateLimit,
      timeoutMs: route?.timeoutMs ?? route?.policy?.timeoutMs,
    });
  }
}

export function normalizeBodyPolicy(policy) {
  if (policy == null || policy === false) return null;
  if (typeof policy === 'string') return { type: policy };
  if (typeof policy === 'object') {
    return {
      ...policy,
      maxBytes: policy.maxBytes != null ? parseBytes(policy.maxBytes, policy.maxBytes) : undefined,
    };
  }
  return null;
}

export function normalizeRateLimit(policy) {
  if (policy == null || policy === false) return null;
  if (typeof policy === 'string') return { name: policy };
  if (typeof policy === 'number') return { limit: policy };
  if (typeof policy === 'object') return { ...policy };
  return null;
}

export default RoutePolicy;


