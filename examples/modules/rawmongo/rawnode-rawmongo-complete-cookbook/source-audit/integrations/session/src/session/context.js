'use strict';

// Request-local session context for facades, helpers, jobs spawned from the
// request, and framework integrations. AsyncLocalStorage preserves context
// across awaits without placing the active request on globalThis.

import { AsyncLocalStorage } from 'node:async_hooks';
import { SessionContextUnavailableError } from './errors.js';

const storage = new AsyncLocalStorage();

export class SessionContextStorage {
  run(context, callback, ...args) {
    if (typeof callback !== 'function') {
      throw new TypeError('SessionContextStorage.run(context, callback) requires a callback.');
    }
    const normalized = normalizeContext(context);
    return storage.run(normalized, callback, ...args);
  }

  enter(context) {
    const normalized = normalizeContext(context);
    storage.enterWith(normalized);
    return normalized;
  }

  current() { return storage.getStore() || null; }
  session() { return this.current()?.session || null; }
  request() { return this.current()?.request || null; }
  response() { return this.current()?.response || null; }
  manager() { return this.current()?.manager || this.session()?.manager || null; }
  coordinator() { return this.current()?.coordinator || this.session()?.coordinator || null; }

  requireSession() {
    const session = this.session();
    if (session) return session;
    throw new SessionContextUnavailableError();
  }

  bind(callback, context = this.current()) {
    if (typeof callback !== 'function') throw new TypeError('SessionContextStorage.bind(callback) requires a callback.');
    if (!context) return callback;
    const owner = this;
    return function boundSessionContext(...args) {
      const receiver = this;
      return owner.run(context, () => callback.apply(receiver, args));
    };
  }

  snapshot() {
    const context = this.current();
    if (!context) return null;
    return Object.freeze({
      session: context.session || null,
      request: context.request || null,
      response: context.response || null,
      manager: context.manager || context.session?.manager || null,
      coordinator: context.coordinator || context.session?.coordinator || null,
      requestId: context.requestId || null,
      tenantId: context.tenantId || null,
    });
  }

  disable() { storage.disable(); }
}

export const sessionContext = new SessionContextStorage();

export function runWithSessionContext(context, callback, ...args) {
  return sessionContext.run(context, callback, ...args);
}

export function currentSession() { return sessionContext.session(); }
export function requireSession() { return sessionContext.requireSession(); }
export function currentSessionContext() { return sessionContext.current(); }

function normalizeContext(input) {
  if (input?.session) {
    return Object.freeze({
      ...input,
      request: input.request || input.req || null,
      response: input.response || input.res || null,
      manager: input.manager || input.session?.manager || null,
      coordinator: input.coordinator || input.session?.coordinator || null,
    });
  }
  if (input && typeof input === 'object') {
    return Object.freeze({
      session: input,
      request: null,
      response: null,
      manager: input.manager || null,
      coordinator: input.coordinator || null,
    });
  }
  throw new TypeError('A session or session context object is required.');
}

export default sessionContext;
