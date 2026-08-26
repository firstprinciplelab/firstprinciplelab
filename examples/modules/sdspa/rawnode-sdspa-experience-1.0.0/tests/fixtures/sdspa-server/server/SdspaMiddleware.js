'use strict';

import { SdspaConfiguration } from '../core/SdspaConfiguration.js';
import { SdspaProtocol } from '../protocol/SdspaProtocol.js';

export class SdspaMiddleware {
  constructor(options = {}) {
    this.configuration = options.configuration instanceof SdspaConfiguration
      ? options.configuration
      : SdspaConfiguration.from(options.configuration || options);
    this.protocol = options.protocol || new SdspaProtocol({ configuration: this.configuration });
    this.manager = options.manager || null;
    this.metrics = options.metrics || null;
  }

  detect(req) { return this.protocol.request(req); }

  async handle(req, res, next) {
    const request = this.detect(req);
    this.metrics?.increment?.('requests');
    this.metrics?.increment?.(request.accepted ? 'navigationRequests' : 'fullRequests');
    req.sdspa = request;
    req.rawnodeSdspa = request;
    if (res) {
      res.sdspa = request;
      if (!res.locals || typeof res.locals !== 'object') res.locals = Object.create(null);
      res.locals.__rnSdspaRequest = request;
      this.protocol.vary(res);
      if (request.accepted && this.configuration.value.middlewareLayer.markAccepted) {
        setHeader(res, 'X-RawNode-SDSPA-Accepted', '1');
        setHeader(res, 'X-RawNode-SDSPA-Version', String(this.configuration.value.protocol.version));
      }
    }
    if (typeof next === 'function') return await next();
    return undefined;
  }
}

export function createSdspaMiddleware(options = {}) {
  const middleware = new SdspaMiddleware(options);
  return middleware.handle.bind(middleware);
}
function setHeader(res, name, value) {
  if (typeof res?.setHeader === 'function') res.setHeader(name, value);
  else if (typeof res?.header === 'function') res.header(name, value);
  else if (res?.raw && typeof res.raw.setHeader === 'function') res.raw.setHeader(name, value);
}
export default SdspaMiddleware;
