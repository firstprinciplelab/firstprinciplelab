'use strict';

import {
  deepFreeze,
  requestUrl,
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
    this.application = input.application || null;
    this.shell = input.shell || null;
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

  inspect() {
    return deepFreeze(sanitizeForInspection({
      routeName: this.routeName,
      path: this.path,
      url: this.url,
      method: this.method,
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

export default SdspaPageContext;
