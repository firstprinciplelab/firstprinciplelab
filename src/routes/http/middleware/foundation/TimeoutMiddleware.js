'use strict';

import { parseDuration } from './support.js';
import { MiddlewareTimeoutError } from './errors.js';

export class TimeoutMiddleware {
  constructor(options = {}) {
    this.timeoutMs = Math.max(1, parseDuration(options.timeoutMs ?? options.timeout ?? 30_000, 30_000));
    this.unref = options.unref !== false;
  }

  async handle(request, response, next) {
    let timer = null;
    let settled = false;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        if (settled) return;
        try { request?.abortController?.abort?.(new MiddlewareTimeoutError()); } catch {}
        reject(new MiddlewareTimeoutError(`Request exceeded the ${this.timeoutMs}ms middleware deadline.`, {
          details: { timeoutMs: this.timeoutMs, route: request?.route?.name || null },
        }));
      }, this.timeoutMs);
      if (this.unref) timer.unref?.();
    });
    try {
      return await Promise.race([Promise.resolve().then(() => next()), timeout]);
    } finally {
      settled = true;
      if (timer) clearTimeout(timer);
    }
  }
}

export function createTimeoutMiddleware(value, options = {}) {
  return new TimeoutMiddleware({ ...options, timeoutMs: value });
}

export default TimeoutMiddleware;
