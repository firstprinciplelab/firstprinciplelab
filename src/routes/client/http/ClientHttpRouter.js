'use strict';

import ClientProtocolRouter from '../core/ClientProtocolRouter.js';
import FetchHttpTransportAdapter from './FetchHttpTransportAdapter.js';

export class ClientHttpRouter extends ClientProtocolRouter {
  constructor(options = {}) {
    const adapter = options.adapter || new FetchHttpTransportAdapter(options);
    super({ ...options, protocol: 'http', client: options.client || adapter, adapter });
    this.groupStack = [];
  }

  group(options = {}, callback) {
    this.groupStack.push({ prefix: String(options.prefix || ''), name: String(options.name || '') });
    try { callback?.(this); } finally { this.groupStack.pop(); }
    return this;
  }

  request(method, path, options = {}) {
    const group = this.groupStack.reduce((out, item) => ({ prefix: `${out.prefix}${item.prefix}`, name: `${out.name}${item.name}` }), { prefix: '', name: '' });
    const route = this.define({
      direction: 'client-to-server',
      kind: 'http',
      method,
      path: `${group.prefix}${path}`.replace(/\/+/gu, '/'),
      ...options,
    });
    if (options.name) route.name(`${group.name}${options.name}`);
    return route;
  }

  get(path, options = {}) { return this.request('GET', path, options); }
  post(path, options = {}) { return this.request('POST', path, options); }
  put(path, options = {}) { return this.request('PUT', path, options); }
  patch(path, options = {}) { return this.request('PATCH', path, options); }
  delete(path, options = {}) { return this.request('DELETE', path, options); }
}

export default ClientHttpRouter;
