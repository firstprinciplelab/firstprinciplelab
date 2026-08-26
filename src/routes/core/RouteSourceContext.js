'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export class RouteSourceContext {
  static run(source, callback) {
    return storage.run(Object.freeze({ source: String(source || 'unknown') }), callback);
  }
  static current(fallback = 'runtime') { return storage.getStore()?.source || fallback; }
}

export default RouteSourceContext;


