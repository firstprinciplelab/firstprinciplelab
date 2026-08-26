'use strict';

import { setResponseHeader } from './support.js';

export class NoStoreMiddleware {
  handle(_request, response, next) {
    setResponseHeader(response, 'cache-control', 'no-store, no-cache, must-revalidate, private');
    setResponseHeader(response, 'pragma', 'no-cache');
    setResponseHeader(response, 'expires', '0');
    return next();
  }
}

export class CacheControlMiddleware {
  constructor(options = {}) {
    this.value = options.value || 'public, max-age=60';
  }
  handle(_request, response, next) {
    setResponseHeader(response, 'cache-control', this.value);
    return next();
  }
}
