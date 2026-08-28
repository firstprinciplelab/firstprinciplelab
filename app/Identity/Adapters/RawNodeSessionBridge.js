'use strict';

import { IdentityConfigurationError } from '../Errors/IdentityErrors.js';
import { stableId } from '../Support/canonical.js';

async function invoke(target, names, ...args) {
  for (const name of names) if (typeof target?.[name] === 'function') return target[name](...args);
  return undefined;
}

export default class RawNodeSessionBridge {
  constructor({ sessionKey, production = false } = {}) { this.sessionKey = sessionKey; this.production = production; }
  fromRequest(req) { return req?.session ?? req?.context?.session ?? req?.auth?.session ?? null; }

  async rotate(req) {
    const session = this.fromRequest(req);
    if (!session && this.production) throw new IdentityConfigurationError('RawNode Session is required for production authentication.');
    await invoke(session, ['regenerate', 'rotate', 'migrate', 'regenerateId'], true);
    return this.id(req) || stableId('fpl-session');
  }

  id(req) {
    const session = this.fromRequest(req);
    const direct = session?.id ?? session?.sessionId ?? req?.sessionId;
    if (direct) return String(typeof direct === 'function' ? direct.call(session) : direct);
    for (const name of ['getId', 'id']) if (typeof session?.[name] === 'function') return String(session[name]());
    return null;
  }

  async set(req, key, value) {
    const session = this.fromRequest(req);
    if (!session) {
      if (this.production) throw new IdentityConfigurationError('No RawNode session is attached to the request.');
      req.__fplSession ??= new Map(); req.__fplSession.set(key, structuredClone(value)); return;
    }
    const result = await invoke(session, ['put', 'set', 'flashPersistent'], key, value);
    if (result === undefined && typeof session === 'object') session[key] = value;
  }

  async get(req, key) {
    const session = this.fromRequest(req);
    if (!session) return req?.__fplSession?.get(key) ?? null;
    for (const name of ['get', 'pull']) if (typeof session?.[name] === 'function') return session[name](key);
    return session[key] ?? null;
  }

  async remove(req, key) {
    const session = this.fromRequest(req);
    if (!session) { req?.__fplSession?.delete(key); return; }
    const result = await invoke(session, ['forget', 'delete', 'remove'], key);
    if (result === undefined && typeof session === 'object') delete session[key];
  }

  async destroy(req) {
    const session = this.fromRequest(req);
    await invoke(session, ['invalidate', 'destroy', 'clear']);
    req?.__fplSession?.clear();
  }
}
