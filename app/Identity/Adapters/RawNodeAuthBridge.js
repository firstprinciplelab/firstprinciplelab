'use strict';

import { IdentityConfigurationError } from '../Errors/IdentityErrors.js';

function root(module) { return module?.default ?? module?.Auth ?? module?.auth ?? module; }

export default class RawNodeAuthBridge {
  constructor(service, { strict = false } = {}) { this.service = root(service); this.strict = strict; }

  async login(req, identity) {
    const requestAuth = req?.auth;
    for (const target of [requestAuth, this.service]) {
      for (const name of ['login', 'setUser', 'establish']) {
        if (typeof target?.[name] === 'function') { await target[name](identity, req); return true; }
      }
      if (typeof target?.guard === 'function') {
        const guard = target.guard('web');
        if (typeof guard?.login === 'function') { await guard.login(identity); return true; }
      }
    }
    if (this.strict) throw new IdentityConfigurationError('RawNode Auth is required but no supported login contract is bound.');
    return false;
  }

  async logout(req) {
    for (const target of [req?.auth, this.service]) {
      for (const name of ['logout', 'clearUser', 'invalidate']) {
        if (typeof target?.[name] === 'function') { await target[name](req); return true; }
      }
      if (typeof target?.guard === 'function') {
        const guard = target.guard('web');
        if (typeof guard?.logout === 'function') { await guard.logout(); return true; }
      }
    }
    return false;
  }

  async user(req) {
    for (const value of [req?.user, req?.auth?.user, req?.context?.auth?.user]) {
      if (value) return typeof value === 'function' ? await value.call(req.auth) : value;
    }
    for (const target of [req?.auth, this.service]) {
      for (const name of ['user', 'resolve', 'currentUser']) if (typeof target?.[name] === 'function') {
        const value = await target[name](req); if (value) return value;
      }
    }
    return null;
  }

  diagnostics() { return { bound: Boolean(this.service), strict: this.strict }; }
}
