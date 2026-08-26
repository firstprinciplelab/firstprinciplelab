'use strict';

import { randomUUID, randomBytes } from 'node:crypto';

export class RequestIdMiddleware {
  constructor(options = {}) {
    this.header = String(options.header || 'x-request-id').toLowerCase();
    this.expose = options.expose !== false;
    this.trustInbound = options.trustInbound !== false;
    this.generator = typeof options.generator === 'function' ? options.generator : defaultId;
  }

  handle(req, res, next) {
    const inbound = this.trustInbound ? req?.headers?.[this.header] : null;
    const id = typeof inbound === 'string' && inbound.length > 0 ? inbound.slice(0, 128) : this.generator();
    req.id = id;
    if (req.raw) req.raw.id = id;
    if (this.expose) {
      try { (res.raw || res).setHeader(this.header, id); } catch {}
    }
    return next();
  }
}

function defaultId() {
  if (typeof randomUUID === 'function') return randomUUID();
  return `${Date.now().toString(36)}-${randomBytes(8).toString('hex')}`;
}


