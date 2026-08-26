'use strict';

import assert from 'node:assert/strict';
import { AuthRequestContext } from '../src/context/AuthRequestContext.js';
import { authId } from '../src/contracts/authenticatable.js';

export class MemoryAuthSession {
  constructor(values = {}) {
    this.values = new Map(Object.entries(values || {}));
    this.regenerations = 0;
    this.destroyed = false;
  }

  async get(key, fallback = undefined) {
    return this.values.has(key) ? this.values.get(key) : fallback;
  }

  async set(key, value) {
    this.values.set(key, value);
    return value;
  }

  async remove(key) {
    return this.values.delete(key);
  }

  async delete(key) {
    return this.remove(key);
  }

  async regenerate() {
    this.regenerations++;
    return this;
  }

  async destroy() {
    this.destroyed = true;
    this.values.clear();
    return true;
  }

  flash(key, fallback = null) {
    const flashKey = `flash:${key}`;
    return this.values.has(flashKey) ? this.values.get(flashKey) : fallback;
  }

  snapshot() {
    return Object.freeze(Object.fromEntries(this.values));
  }
}

export function createAuthTestRequest(options = {}) {
  const session = options.session || new MemoryAuthSession(options.sessionValues || {});
  const controller = new AbortController();
  return {
    id: options.id || `auth-test-${Math.random().toString(36).slice(2)}`,
    headers: { ...(options.headers || {}) },
    url: options.url || '/',
    method: options.method || 'GET',
    session,
    signal: options.signal || controller.signal,
    abortController: controller,
    user: options.user || null,
    auth: null,
    authContext: null,
    authManager: null,
    guard: options.guard || null,
    tenantId: options.tenantId ?? null,
    teamId: options.teamId ?? null,
    params: { ...(options.params || {}) },
  };
}

export function createAuthTestContext(auth, options = {}) {
  if (!auth || typeof auth.context !== 'function') {
    throw new TypeError('createAuthTestContext() requires an AuthManager.');
  }
  const req = options.req || createAuthTestRequest(options);
  const res = options.res || null;
  const context = auth.context({ req, request: req, res, response: res, session: req.session }, {
    create: true,
    force: true,
    guard: options.guard || null,
    profile: options.profile || 'test',
  });
  if (!(context instanceof AuthRequestContext)) {
    throw new TypeError('AuthManager did not create an AuthRequestContext.');
  }
  return context;
}

export async function actingAs(auth, user, callback, options = {}) {
  const context = options.context || createAuthTestContext(auth, options);
  if (typeof callback !== 'function') {
    await context.setUser(user, options.guard || null);
    return context;
  }
  return await auth.actingAs(user, callback, context, options.guard || null);
}

export async function assertAuthenticated(subject, guard = null) {
  const context = await resolveContext(subject);
  assert.equal(await context.check(guard), true, 'Expected request to be authenticated.');
  return context;
}

export async function assertGuest(subject, guard = null) {
  const context = await resolveContext(subject);
  assert.equal(await context.guest(guard), true, 'Expected request to be a guest.');
  return context;
}

export async function assertAuthenticatedAs(subject, expected, guard = null) {
  const context = await resolveContext(subject);
  const actual = await context.user(guard);
  const expectedId = authId(expected);
  const actualId = authId(actual);
  assert.equal(String(actualId ?? ''), String(expectedId ?? ''), 'Authenticated user does not match the expected user.');
  return actual;
}

async function resolveContext(subject) {
  if (subject instanceof AuthRequestContext) return subject;
  if (subject?.authContext instanceof AuthRequestContext) return subject.authContext;
  if (subject && typeof subject.context === 'function') {
    const context = subject.context({}, { create: false, silent: true });
    if (context instanceof AuthRequestContext) return context;
  }
  throw new TypeError('Expected an AuthRequestContext, request with authContext, or AuthManager with an active context.');
}
