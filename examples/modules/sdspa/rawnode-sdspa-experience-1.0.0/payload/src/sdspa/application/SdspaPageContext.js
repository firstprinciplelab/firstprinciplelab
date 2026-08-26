'use strict';

import {
  deepFreeze,
  requestUrl,
  safeResolve,
  sanitizeForInspection,
} from './support.js';

export class SdspaPageContext {
  constructor(input = {}) {
    const req = input.req || input.request || null;
    const res = input.res || input.response || null;
    const url = input.url instanceof URL
      ? input.url
      : requestUrl(req, input.path || '/');
    const route = input.route || req?.route || null;
    const auth = input.auth || req?.auth || null;
    const user = input.user ?? req?.user ?? req?.context?.user ?? null;
    const tenant = input.tenant ?? req?.tenant ?? req?.context?.tenant ?? null;

    this.app = input.app || req?.app || res?.app || null;
    this.config = input.config || safeResolve(this.app, 'config', null);
    this.req = req;
    this.res = res;
    this.request = req;
    this.response = res;
    this.route = route;
    this.routeName = input.routeName || route?.name || req?.routeName || null;
    this.path = url.pathname;
    this.currentPath = url.pathname;
    this.url = url.href;
    this.method = String(req?.method || input.method || 'GET').toUpperCase();
    this.params = deepFreeze({ ...(req?.params || input.params || {}) });
    this.query = deepFreeze(Object.fromEntries(url.searchParams));
    this.user = user;
    this.auth = auth;
    this.tenant = tenant;
    this.session = input.session ?? req?.session ?? null;
    this.locale = input.locale ?? req?.locale ?? req?.context?.locale ?? null;
    this.signal = input.signal || req?.signal || req?.context?.signal || null;
    this.requestId = input.requestId || req?.id || req?.requestId || req?.context?.requestId || null;
    this.traceId = input.traceId || req?.traceId || req?.context?.traceId || this.requestId || null;
    this.isSdspaNavigation = input.isSdspaNavigation ?? detectsSdspaNavigation(req);
    this.isInitialRequest = input.isInitialRequest ?? !this.isSdspaNavigation;
    this.application = input.application || null;
    this.shell = input.shell || null;
    this.layout = input.layout || this.shell;
    this.page = input.page || null;
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    this.data = deepFreeze({ ...(input.data || {}) });
    Object.freeze(this);
  }

  with(input = {}) {
    return new SdspaPageContext({
      ...this,
      ...input,
      req: input.req || this.req,
      res: input.res || this.res,
    });
  }

  resolve(key, fallback = null) {
    return safeResolve(this.app, key, fallback);
  }

  routeIs(...patterns) {
    const name = String(this.routeName || '');
    const path = String(this.currentPath || '/');
    return patterns.flat(Infinity).some((pattern) => {
      if (pattern instanceof RegExp) return pattern.test(name) || pattern.test(path);
      const value = String(pattern || '').trim();
      if (!value) return false;
      if (value === name || value === path) return true;
      if (!value.includes('*')) return false;
      const expression = new RegExp(`^${escapeRegExp(value).replace(/\\\*/g, '.*')}$`);
      return expression.test(name) || expression.test(path);
    });
  }

  urlFor(name, params = {}, query = null) {
    const router = this.resolve('router');
    if (!router || typeof router.url !== 'function') {
      const error = new Error('RawNode Router.url() is unavailable in the current SDSPA page context.');
      error.code = 'SDSPA_CONTEXT_ROUTER_UNAVAILABLE';
      throw error;
    }
    return router.url(String(name), params || Object.create(null), query || null);
  }

  throwIfAborted(message = 'SDSPA page work was aborted.') {
    if (!this.signal?.aborted) return this;
    const reason = this.signal.reason;
    if (reason instanceof Error) throw reason;
    const error = new Error(String(reason || message));
    error.name = 'AbortError';
    error.code = 'SDSPA_PAGE_ABORTED';
    throw error;
  }

  inspect() {
    return deepFreeze(sanitizeForInspection({
      routeName: this.routeName,
      path: this.path,
      url: this.url,
      method: this.method,
      requestId: this.requestId,
      traceId: this.traceId,
      isInitialRequest: this.isInitialRequest,
      isSdspaNavigation: this.isSdspaNavigation,
      params: this.params,
      query: this.query,
      locale: this.locale,
      application: this.application?.id || this.application || null,
      shell: this.shell?.id || this.shell || null,
      page: this.page?.id || this.page || null,
      tenant: this.tenant?.id || this.tenant?.key || this.tenant || null,
      user: this.user?.id || this.user?._id || null,
      metadata: this.metadata,
    }));
  }

  static create(input = {}) {
    return input instanceof this ? input : new this(input);
  }
}

function detectsSdspaNavigation(req) {
  const headers = req?.headers || {};
  for (const name of ['x-rawnode-sdspa', 'x-rawnode-spa', 'x-rawpress-spa', 'x-rn-sdspa']) {
    const value = headers[name] ?? headers[name.toUpperCase()];
    if (value === true || value === 1 || ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase())) return true;
  }
  try {
    const url = requestUrl(req, '/');
    for (const key of ['__rawnode_sdspa', '__rawnode_spa', '__rn_sdspa', '__raw_spa_mode']) {
      if (url.searchParams.has(key)) return true;
    }
  } catch {}
  return false;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default SdspaPageContext;
