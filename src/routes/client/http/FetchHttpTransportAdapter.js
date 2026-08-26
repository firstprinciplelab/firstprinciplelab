'use strict';

import { clientRouteError } from '../core/errors/ClientProtocolRouteError.js';

export class FetchHttpTransportAdapter {
  constructor(options = {}) {
    this.fetch = options.fetch || globalThis.fetch;
    this.baseUrl = String(options.baseUrl || '');
    this.defaults = { ...(options.defaults || {}) };
    if (typeof this.fetch !== 'function') {
      throw clientRouteError('fetch() is required for HTTP client routing.', 'HTTP_CLIENT_FETCH_UNAVAILABLE');
    }
  }

  syncRoutes() {}
  attach() { return () => {}; }

  async execute(route, payload, params = {}, options = {}) {
    const path = route.pattern.interpolate(params);
    const url = new URL(path, options.baseUrl || this.baseUrl || globalThis.location?.origin || 'http://localhost');
    const method = String(route.method || 'GET').toUpperCase();
    const query = payload?.query || options.query;
    if (query && typeof query === 'object') {
      for (const [key, value] of Object.entries(query)) {
        if (Array.isArray(value)) for (const item of value) url.searchParams.append(key, String(item));
        else if (value != null) url.searchParams.set(key, String(value));
      }
    }

    const headers = new Headers({ ...(this.defaults.headers || {}), ...(options.headers || payload?.headers || {}) });
    const init = {
      ...this.defaults,
      ...options,
      method,
      headers,
      signal: options.signal,
    };
    delete init.baseUrl;
    delete init.query;

    const body = payload?.body !== undefined ? payload.body : (payload?.data !== undefined ? payload.data : payload);
    if (!['GET', 'HEAD'].includes(method) && body !== undefined) {
      if (body instanceof FormData || body instanceof Blob || typeof body === 'string' || body instanceof ArrayBuffer || ArrayBuffer.isView(body)) init.body = body;
      else {
        if (!headers.has('content-type')) headers.set('content-type', 'application/json');
        init.body = JSON.stringify(body);
      }
    }

    const response = await this.fetch(url, init);
    const contentType = response.headers.get('content-type') || '';
    let data = null;
    if (response.status !== 204 && response.status !== 205) {
      data = contentType.includes('application/json') ? await response.json() : await response.text();
    }
    if (!response.ok) {
      throw clientRouteError(
        `HTTP route '${route.nameOrSignature}' failed with status ${response.status}.`,
        'HTTP_CLIENT_RESPONSE_ERROR',
        {
          protocol: 'http',
          route: route.nameOrSignature,
          status: response.status,
          retryable: response.status >= 500,
          details: { data },
        },
      );
    }
    return options.returnResponse === true ? { response, data } : data;
  }
}

export default FetchHttpTransportAdapter;
