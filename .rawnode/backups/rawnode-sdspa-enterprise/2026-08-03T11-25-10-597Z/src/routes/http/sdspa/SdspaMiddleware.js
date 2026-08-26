'use strict';

// src/http/sdspa/SdspaMiddleware.js

import {
  SDSPA_HEADER,
  appendSdspaVary,
  detectSdspaRequest,
  setHeader,
} from './SdspaProtocol.js';

export class SdspaMiddleware {
  constructor(options = {}) {
    this.options = options || {};
    this.enabled = this.options.enabled !== false;
    this.allowedMethods = new Set((this.options.allowedMethods || ['GET', 'HEAD']).map((m) => String(m).toUpperCase()));
    this.markAccepted = this.options.markAccepted !== false;
    this.__rawnodeSdspaMiddleware = true;
  }

  handle(req, res, next) {
    if (!this.enabled) return next();

    const method = String(req?.method || req?.raw?.method || 'GET').toUpperCase();
    const detected = detectSdspaRequest(req, this.options.protocol || {});
    const accepted = detected.enabled === true && this.allowedMethods.has(method);

    req.sdspa = {
      ...(req.sdspa && typeof req.sdspa === 'object' ? req.sdspa : {}),
      requested: detected.enabled === true,
      accepted,
      method,
      source: detected.source,
      header: detected.key,
      legacy: detected.legacy === true,
      target: this.options.target || '#app',
      layoutTarget: this.options.layoutTarget || '#rn-layout',
      startedAt: Date.now(),
    };

    if (detected.enabled) {
      appendSdspaVary(res);
      if (this.markAccepted) setHeader(res, SDSPA_HEADER.ACCEPTED, accepted ? '1' : '0');
    }

    return next();
  }
}

export default SdspaMiddleware;
