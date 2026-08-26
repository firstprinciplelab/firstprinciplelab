'use strict';

import { nowMs, requestId, requestMethod, requestPath, setResponseHeader } from './support.js';

export class RequestContextMiddleware {
  constructor(options = {}) {
    this.manager = options.manager || null;
    this.header = options.header || 'x-request-id';
    this.exposeHeader = options.exposeHeader !== false;
  }

  handle(request, response, next) {
    const id = requestId(request);
    const context = Object.assign(Object.create(null), request.context || {}, {
      id,
      requestId: id,
      method: requestMethod(request),
      path: requestPath(request),
      startedAt: Date.now(),
      startedMonotonic: nowMs(),
      protocol: 'http',
    });
    request.id = request.id || id;
    request.requestId = request.requestId || id;
    request.context = context;
    if (this.exposeHeader) setResponseHeader(response, this.header, id);
    return this.manager?.run ? this.manager.run(context, () => next()) : next();
  }
}

export default RequestContextMiddleware;
