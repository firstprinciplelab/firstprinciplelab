'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();
const SAFE_KEYS = new Set(['requestId', 'traceId', 'spanId', 'tenantId', 'issuer', 'subject', 'sessionId', 'operation', 'policy']);

function sanitize(context = {}) {
  const output = Object.create(null);
  for (const [key, value] of Object.entries(context || {})) {
    if (!SAFE_KEYS.has(key) || value === undefined || value === null) continue;
    const text = String(value);
    output[key] = text.length > 512 ? text.slice(0, 512) : text;
  }
  return Object.freeze(output);
}

export class JwtContext {
  static run(context, callback, ...args) {
    if (typeof callback !== 'function') throw new TypeError('JwtContext.run() requires a callback');
    return storage.run(sanitize(context), callback, ...args);
  }

  static enter(context) {
    storage.enterWith(sanitize(context));
  }

  static current() {
    return storage.getStore() || Object.freeze(Object.create(null));
  }

  static bind(callback, context = JwtContext.current()) {
    if (typeof callback !== 'function') throw new TypeError('JwtContext.bind() requires a callback');
    return (...args) => JwtContext.run(context, callback, ...args);
  }
}

export default JwtContext;
