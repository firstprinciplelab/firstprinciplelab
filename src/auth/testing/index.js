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



/** Deterministic, opt-in clock for identity tests. It never patches globals unless run() is used. */
export class FakeClock {
  constructor(value = Date.now()) { this.current = Number(value instanceof Date ? value.getTime() : value); }
  now() { return this.current; }
  date() { return new Date(this.current); }
  set(value) { this.current = Number(value instanceof Date ? value.getTime() : value); return this.current; }
  advance(milliseconds) { this.current += Number(milliseconds || 0); return this.current; }
  async run(callback) {
    const original = Date.now;
    Date.now = () => this.current;
    try { return await callback(this); }
    finally { Date.now = original; }
  }
}

export class FakeAuditSink {
  constructor() { this.records = []; this.fail = false; }
  async write(record) { if (this.fail) throw Object.assign(new Error('Fake audit failure'), { code: 'FAKE_AUDIT_FAILURE' }); this.records.push(structuredClone(record)); return true; }
  async record(record) { return await this.write(record); }
  clear() { this.records.length = 0; }
  find(event) { return this.records.filter((record) => record?.event === event || record?.name === event); }
  snapshot() { return Object.freeze({ count: this.records.length, records: Object.freeze(this.records.map((entry) => structuredClone(entry))) }); }
  async close() { return this.snapshot(); }
}

export class FakeRiskEngine {
  constructor(decision = { action: 'allow', score: 0 }) { this.decision = decision; this.calls = []; }
  setDecision(decision) { this.decision = decision; return this; }
  async assess(context = {}) { this.calls.push(structuredClone(context)); return Object.freeze({ action: 'allow', score: 0, ...this.decision }); }
  async evaluate(context = {}) { return await this.assess(context); }
  snapshot() { return Object.freeze({ calls: this.calls.length, decision: { ...this.decision } }); }
}

export class FakeJwtRuntime {
  constructor(options = {}) { this.tokens = new Map(Object.entries(options.tokens || {})); this.signed = []; this.closed = false; }
  add(token, payload) { this.tokens.set(String(token), structuredClone(payload)); return this; }
  async verify(token) {
    if (this.closed) throw Object.assign(new Error('JWT runtime closed'), { code: 'FAKE_JWT_CLOSED' });
    if (!this.tokens.has(String(token))) throw Object.assign(new Error('Invalid token'), { code: 'invalid_token' });
    const payload = structuredClone(this.tokens.get(String(token)));
    return { payload, header: { alg: 'FAKE', typ: 'JWT' }, algorithm: 'FAKE', kid: 'fake', verifiedAt: new Date() };
  }
  async sign(payload) { const token = `fake.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${this.signed.length}`; this.tokens.set(token, structuredClone(payload)); this.signed.push(token); return token; }
  authenticate(options = {}) { return async (req, _res, next) => { const value = String(req?.headers?.authorization || '').replace(/^Bearer\s+/i, ''); const result = await this.verify(value); req[options.userProperty || 'user'] = result.payload; return next(); }; }
  async close() { this.closed = true; }
}

export class FakeMfaFactor {
  constructor(type = 'fake', result = { ok: true, method: type, assurance: 2 }) { this.type = type; this.result = result; this.calls = []; }
  async enroll(user, context = {}) { this.calls.push({ operation: 'enroll', user, context }); return { factorId: `${this.type}-factor`, type: this.type, confirmed: true }; }
  async verify(user, credential, context = {}) { this.calls.push({ operation: 'verify', user, credential, context }); return { ...this.result }; }
}

export class FakeSessionRegistry {
  constructor() { this.records = new Map(); this.revocations = []; }
  async register(session, principal, options = {}) { const id = String(session?.id || session?.sessionId || options.sessionId || `session-${this.records.size + 1}`); const record = { id, session_id: id, user_id: String(principal?.subjectId ?? principal?.id ?? ''), tenant_id: options.tenantId ?? principal?.tenantId ?? null, revoked_at: null, last_activity_at: new Date(), ...options }; this.records.set(id, record); return structuredClone(record); }
  async touch(session, principal, options = {}) { const id = String(session?.id || session?.sessionId || options.sessionId || ''); const current = this.records.get(id) || await this.register(session, principal, options); current.last_activity_at = new Date(); this.records.set(id, current); return structuredClone(current); }
  async revoke(id, options = {}) { const key = String(id); const record = this.records.get(key); if (!record) return false; record.revoked_at = new Date(); record.revocation_reason = options.reason || 'test'; this.revocations.push({ id: key, ...options }); return true; }
  async revokeForUser(user, options = {}) { const id = String(authId(user) ?? user); let count = 0; for (const record of this.records.values()) { if (String(record.user_id) !== id || record.session_id === options.exceptSessionId) continue; if (!record.revoked_at) { record.revoked_at = new Date(); count++; } } return count; }
  async listForUser(user) { const id = String(authId(user) ?? user); return Object.freeze([...this.records.values()].filter((record) => String(record.user_id) === id).map((record) => structuredClone(record))); }
  snapshot() { return Object.freeze({ records: this.records.size, revocations: this.revocations.length }); }
  async close() { this.records.clear(); }
}

export class FakeDeviceRegistry {
  constructor() { this.records = new Map(); }
  async register(user, input = {}) { const id = String(input.deviceId || input.id || `device-${this.records.size + 1}`); const record = { id, device_id: id, user_id: String(authId(user) ?? user), trusted: input.trusted === true, revoked_at: null, ...input }; this.records.set(id, record); return structuredClone(record); }
  async find(id) { const value = this.records.get(String(id)); return value ? structuredClone(value) : null; }
  async trust(id) { const value = this.records.get(String(id)); if (!value) return null; value.trusted = true; return structuredClone(value); }
  async revoke(id) { const value = this.records.get(String(id)); if (!value) return false; value.revoked_at = new Date(); return true; }
  async listForUser(user) { const id = String(authId(user) ?? user); return Object.freeze([...this.records.values()].filter((record) => String(record.user_id) === id).map((record) => structuredClone(record))); }
  snapshot() { return Object.freeze({ records: this.records.size }); }
}

export class FakeTenantResolver {
  constructor(values = {}) { this.values = new Map(Object.entries(values)); }
  set(key, tenantId) { this.values.set(String(key), tenantId); return this; }
  async resolve(context = {}) { const key = String(context.host || context.header || context.key || 'default'); return this.values.get(key) ?? context.tenantId ?? null; }
}

export class FakeDistributedRevocationTransport {
  constructor() { this.listeners = new Set(); this.messages = []; this.closed = false; }
  onMessage(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  async publish(message) { if (this.closed) throw new Error('Transport closed'); const copy = structuredClone(message); this.messages.push(copy); for (const listener of this.listeners) await listener(copy); return true; }
  snapshot() { return Object.freeze({ messages: this.messages.length, listeners: this.listeners.size, closed: this.closed }); }
  async close() { this.closed = true; this.listeners.clear(); }
}

export async function assertAuthenticatedVia(subject, expectedGuard) {
  const context = await resolveContext(subject);
  const principal = await context.principal(expectedGuard);
  assert.equal(principal?.authenticated, true, `Expected authentication via guard [${expectedGuard}].`);
  assert.equal(principal?.guard, expectedGuard, `Expected principal guard [${expectedGuard}].`);
  return principal;
}

export async function assertPrincipalHasAssurance(subject, minimum, guard = null) {
  const context = await resolveContext(subject);
  const principal = await context.principal(guard);
  const level = typeof minimum === 'object' ? Number(minimum.level || 0) : typeof minimum === 'string' ? assuranceLevel(minimum) : Number(minimum || 0);
  assert.ok(Number(principal?.assurance?.level || 0) >= level, `Expected principal assurance >= ${level}.`);
  return principal;
}

export function assertTokenCan(tokenOrPrincipal, ability) {
  const abilities = tokenOrPrincipal?.abilities || tokenOrPrincipal?.scopes || [];
  assert.equal(matchesAbility(abilities, ability), true, `Expected token/principal to allow [${ability}].`);
  return tokenOrPrincipal;
}

export function assertSessionRevoked(registry, sessionId) {
  const record = registry?.records?.get?.(String(sessionId));
  assert.ok(record?.revoked_at || record?.revokedAt, `Expected session [${sessionId}] to be revoked.`);
  return record;
}

export function assertMfaChallenged(result) {
  assert.equal(result?.challengeRequired, true, 'Expected an MFA or step-up challenge.');
  assert.ok(['mfa_required', 'step_up_required'].includes(String(result?.status)), `Unexpected challenge status [${result?.status}].`);
  return result;
}

export function assertAuditRecorded(audit, event) {
  const records = audit?.records || audit?.queue || audit?.snapshot?.()?.records || [];
  const found = Array.from(records).find((record) => record?.event === event || record?.name === event);
  assert.ok(found, `Expected audit event [${event}].`);
  return found;
}

export function assertAuthorizationDeniedBecause(response, reason) {
  assert.equal(response?.allowed ?? response?.ok, false, 'Expected authorization to be denied.');
  assert.equal(response?.reason || response?.message || response?.code, reason, `Expected denial reason [${reason}].`);
  return response;
}

export function assertNoCredentialLeak(value) {
  const text = JSON.stringify(value);
  assert.equal(/(?:password|secret|authorization|refresh_token|remember_token|private_key)"?\s*:\s*"(?!\[redacted\]|undefined|null)/i.test(text), false, 'Sensitive credential material leaked from the inspected value.');
  return value;
}

function assuranceLevel(value) { const name = String(value).toLowerCase(); return name.includes('hardware') ? 4 : name.includes('phishing') ? 3 : name.includes('mfa') || name.includes('multi') ? 2 : name.includes('single') ? 1 : 0; }
function matchesAbility(values, required) { const target = String(required); for (const granted of values || []) { if (granted === '*' || granted === target) return true; const left = String(granted).split('.'); const right = target.split('.'); let ok = true; for (let index = 0; index < Math.max(left.length, right.length); index++) { if (left[index] === '**') return true; if (left[index] === '*' || left[index] === right[index]) continue; ok = false; break; } if (ok && left.length === right.length) return true; } return false; }
