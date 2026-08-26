'use strict';

// Laravel-like Session facade backed by request-local AsyncLocalStorage. The
// application fallback exists for framework-managed request scopes, but the
// active request is never stored globally by this module.

import { sessionContext } from './context.js';
import { SessionContextUnavailableError } from './errors.js';

let application = null;
let customResolver = null;

export class SessionFacade {
  static setApplication(app) { application = app || null; return this; }
  static application() { return application; }
  static clearApplication(app = null) {
    if (app == null || application === app) application = null;
    return this;
  }
  static setResolver(resolver = null) {
    if (resolver != null && typeof resolver !== 'function') throw new TypeError('Session facade resolver must be a function or null.');
    customResolver = resolver;
    return this;
  }

  static current(options = {}) {
    const active = sessionContext.session();
    if (active) return active;

    let resolved = null;
    if (customResolver) resolved = customResolver({ app: application, context: sessionContext.current() });
    if (!resolved) {
      const request = safeResolve(application, 'request') || safeResolve(application, 'http.request');
      resolved = request?.session || safeResolve(application, 'session.current');
    }
    if (resolved) return resolved;
    if (options.required === false) return null;
    throw new SessionContextUnavailableError();
  }

  static root(options = {}) { return this.current(options); }
  static manager(options = {}) {
    const active = sessionContext.manager() || this.current({ required: false })?.manager || safeResolve(application, 'session.manager') || safeResolve(application, 'session');
    if (active) return active;
    if (options.required === false) return null;
    throw new SessionContextUnavailableError('No active RawNode session manager is available.');
  }
  static context() { return sessionContext.current(); }
  static run(sessionOrContext, callback, ...args) { return sessionContext.run(sessionOrContext, callback, ...args); }
  static bind(callback) { return sessionContext.bind(callback); }
}

const handler = {
  get(target, property, receiver) {
    if (Reflect.has(target, property)) {
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    }
    const root = target.current();
    const value = Reflect.get(root, property, root);
    return typeof value === 'function' ? value.bind(root) : value;
  },
  set(target, property, value) {
    if (Reflect.has(target, property)) return Reflect.set(target, property, value, target);
    return Reflect.set(target.current(), property, value, target.current());
  },
  has(target, property) { return Reflect.has(target, property) || Reflect.has(target.current(), property); },
};

export const Session = new Proxy(SessionFacade, handler);

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}

export default Session;
