'use strict';

import IdentityRepository from './IdentityRepository.js';
import { IdentityConflictError } from '../Errors/IdentityErrors.js';

function copy(value) { return value == null ? value : structuredClone(value); }

export default class MemoryIdentityRepository extends IdentityRepository {
  constructor() {
    super();
    this.state = {
      people: new Map(), accounts: new Map(), organizations: new Map(), memberships: new Map(),
      sessions: new Map(), governanceExceptions: new Map(), audit: [], outbox: new Map(), projections: new Map(),
    };
    this.lock = Promise.resolve();
  }

  async transaction(work) {
    const run = this.lock.then(async () => {
      const snapshot = await this.exportSnapshot();
      try { return await work({ repository: this }); }
      catch (error) { await this.restoreSnapshot(snapshot, { replace: true }); throw error; }
    });
    this.lock = run.catch(() => undefined);
    return run;
  }

  async createOwnerBundle(bundle) {
    if ([...this.state.accounts.values()].some((item) => item.normalizedEmail === bundle.account.normalizedEmail)) {
      throw new IdentityConflictError('An account already exists for this email address.');
    }
    if (this.state.organizations.has(bundle.organization.id)) throw new IdentityConflictError('The organization already exists.');
    this.state.people.set(bundle.person.id, copy(bundle.person));
    this.state.accounts.set(bundle.account.id, copy(bundle.account));
    this.state.organizations.set(bundle.organization.id, copy(bundle.organization));
    this.state.memberships.set(bundle.membership.id, copy(bundle.membership));
    return copy(bundle);
  }

  async findAccountByEmail(email) {
    return copy([...this.state.accounts.values()].find((item) => item.normalizedEmail === email) || null);
  }

  async findIdentityByAccountId(accountId) {
    const account = this.state.accounts.get(accountId);
    if (!account) return null;
    const person = this.state.people.get(account.personId);
    const memberships = [...this.state.memberships.values()].filter((item) => item.accountId === accountId && item.status === 'ACTIVE');
    const organization = memberships[0] ? this.state.organizations.get(memberships[0].organizationId) : null;
    return copy({ account, person, memberships, organization });
  }

  async listRecipientIdentities(query = {}) {
    const accountIds = new Set((query.accountIds || []).map(String));
    const roles = new Set((query.roles || []).map(String));
    const permissions = new Set((query.permissions || []).map(String));
    const output = [];
    for (const membership of this.state.memberships.values()) {
      if (membership.status !== 'ACTIVE') continue;
      if (query.organizationId && membership.organizationId !== String(query.organizationId)) continue;
      const selected = !accountIds.size && !roles.size && !permissions.size
        || accountIds.has(String(membership.accountId))
        || (membership.roles || []).some((value) => roles.has(String(value)))
        || (membership.permissions || []).some((value) => permissions.has(String(value)));
      if (!selected) continue;
      const account = this.state.accounts.get(membership.accountId);
      const person = account ? this.state.people.get(account.personId) : null;
      if (!account || account.status !== 'ACTIVE') continue;
      output.push({
        accountId: account.id,
        personId: person?.id || account.personId,
        displayName: person?.displayName || account.email,
        email: account.email,
        organizationId: membership.organizationId,
        roles: [...(membership.roles || [])],
        permissions: [...(membership.permissions || [])],
      });
    }
    return copy(output);
  }

  async createSession(record) { this.state.sessions.set(record.id, copy(record)); return copy(record); }
  async getSession(id) { return copy(this.state.sessions.get(id) || null); }
  async listSessions(accountId) {
    return copy([...this.state.sessions.values()].filter((item) => item.accountId === accountId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }
  async touchSession(id, patch) {
    const current = this.state.sessions.get(id);
    if (!current) return null;
    const next = { ...current, ...copy(patch) };
    this.state.sessions.set(id, next);
    return copy(next);
  }
  async revokeSession(id, record) { return this.touchSession(id, { revokedAt: record.revokedAt, revokedBy: record.revokedBy, revocationReason: record.reason || null, status: 'REVOKED' }); }

  async createGovernanceException(record) { this.state.governanceExceptions.set(record.id, copy(record)); return copy(record); }
  async getGovernanceException(id) { return copy(this.state.governanceExceptions.get(id) || null); }
  async consumeGovernanceException(id, record) {
    const current = this.state.governanceExceptions.get(id);
    if (!current || current.status !== 'ACTIVE') return null;
    const next = { ...current, status: 'CONSUMED', consumedAt: record.consumedAt, consumedBy: record.consumedBy, transitionId: record.transitionId || null };
    this.state.governanceExceptions.set(id, next);
    return copy(next);
  }

  async appendAudit(record) { this.state.audit.push(copy(record)); return copy(record); }
  async appendOutbox(record) {
    if (this.state.outbox.has(record.id)) return copy(this.state.outbox.get(record.id));
    this.state.outbox.set(record.id, copy(record));
    return copy(record);
  }

  async claimOutbox(options = {}) {
    const owner = String(options.owner || '').trim();
    if (!owner) throw new Error('Identity outbox claim requires an owner.');
    const limit = Math.max(1, Math.min(10_000, Number(options.limit) || 50));
    const now = String(options.now || new Date().toISOString());
    const leaseExpiresAt = new Date(Date.parse(now) + Math.max(1_000, Number(options.leaseMs) || 30_000)).toISOString();
    return this.transaction(async () => {
      const eligible = [...this.state.outbox.values()]
        .filter((entry) => identityOutboxEligible(entry, now))
        .sort((left, right) => String(left.nextAttemptAt || left.createdAt).localeCompare(String(right.nextAttemptAt || right.createdAt)))
        .slice(0, limit);
      return eligible.map((entry) => {
        const next = {
          ...entry, status: 'PROCESSING', owner,
          fence: Math.max(0, Number(entry.fence) || 0) + 1,
          claimedAt: now, leaseExpiresAt, updatedAt: now,
        };
        this.state.outbox.set(entry.id, next);
        return copy(next);
      });
    });
  }

  async renewOutboxLease(id, options = {}) {
    return this.transaction(async () => {
      const current = this.requireOutboxLease(id, options);
      const now = String(options.now || new Date().toISOString());
      const next = { ...current, leaseExpiresAt: new Date(Date.parse(now) + Math.max(1_000, Number(options.leaseMs) || 30_000)).toISOString(), updatedAt: now };
      this.state.outbox.set(current.id, next);
      return copy(next);
    });
  }

  async completeOutbox(id, options = {}) {
    return this.transaction(async () => {
      const current = this.requireOutboxLease(id, options);
      const deliveredAt = String(options.deliveredAt || new Date().toISOString());
      const next = { ...current, status: 'DELIVERED', deliveredAt, deliveryResult: copy(options.result || null), updatedAt: deliveredAt, owner: null, leaseExpiresAt: null };
      this.state.outbox.set(current.id, next);
      return copy(next);
    });
  }

  async retryOutbox(id, options = {}) {
    return this.transaction(async () => {
      const current = this.requireOutboxLease(id, options);
      const updatedAt = String(options.updatedAt || new Date().toISOString());
      const next = {
        ...current, status: 'RETRY', attempts: Math.max(0, Number(options.attempts) || 0),
        nextAttemptAt: options.nextAttemptAt, lastError: copy(options.error || null), updatedAt,
        owner: null, leaseExpiresAt: null,
      };
      this.state.outbox.set(current.id, next);
      return copy(next);
    });
  }

  async deadLetterOutbox(id, options = {}) {
    return this.transaction(async () => {
      const current = this.requireOutboxLease(id, options);
      const deadLetteredAt = String(options.deadLetteredAt || new Date().toISOString());
      const next = {
        ...current, status: 'DEAD_LETTER', attempts: Math.max(0, Number(options.attempts) || 0),
        lastError: copy(options.error || null), deadLetteredAt, updatedAt: deadLetteredAt,
        owner: null, leaseExpiresAt: null,
      };
      this.state.outbox.set(current.id, next);
      return copy(next);
    });
  }

  async listOutbox(query = {}) {
    const limit = Math.max(1, Math.min(10_000, Number(query.limit) || 100));
    return copy([...this.state.outbox.values()]
      .filter((entry) => !query.status || entry.status === query.status)
      .sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)))
      .slice(0, limit));
  }

  async outboxDiagnostics() {
    const states = {};
    for (const entry of this.state.outbox.values()) states[entry.status] = (states[entry.status] || 0) + 1;
    return { driver: 'memory', total: this.state.outbox.size, states };
  }

  requireOutboxLease(id, options = {}) {
    const current = this.state.outbox.get(String(id));
    if (!current || current.status !== 'PROCESSING' || current.owner !== String(options.owner || '') || Number(current.fence) !== Number(options.fence)) {
      throw Object.assign(new Error('The identity outbox lease is no longer owned by this worker.'), { code: 'IDENTITY_OUTBOX_LEASE_LOST', status: 409 });
    }
    return current;
  }

  async saveProjection(record) {
    const key = `${record.subjectId}:${record.subjectRevisionId}`;
    const existing = this.state.projections.get(key);
    if (existing && existing.contentHash !== record.contentHash) throw new IdentityConflictError('A different projection already exists for this subject revision.');
    this.state.projections.set(key, copy(record));
    return copy(record);
  }
  async getProjection(subjectId, revisionId) { return copy(this.state.projections.get(`${subjectId}:${revisionId}`) || null); }

  async exportSnapshot() {
    const serializeMap = (map) => [...map.values()].map(copy);
    return {
      schema: 'fpl-institutional-snapshot@1',
      people: serializeMap(this.state.people), accounts: serializeMap(this.state.accounts),
      organizations: serializeMap(this.state.organizations), memberships: serializeMap(this.state.memberships),
      sessions: serializeMap(this.state.sessions), governanceExceptions: serializeMap(this.state.governanceExceptions),
      audit: copy(this.state.audit), outbox: serializeMap(this.state.outbox), projections: serializeMap(this.state.projections),
    };
  }

  async restoreSnapshot(snapshot, { replace = false } = {}) {
    if (!replace && [...this.state.accounts.values()].length) throw new IdentityConflictError('Restore target is not empty.');
    const mapBy = (items, key = 'id') => new Map((items || []).map((item) => [item[key], copy(item)]));
    this.state.people = mapBy(snapshot.people);
    this.state.accounts = mapBy(snapshot.accounts);
    this.state.organizations = mapBy(snapshot.organizations);
    this.state.memberships = mapBy(snapshot.memberships);
    this.state.sessions = mapBy(snapshot.sessions);
    this.state.governanceExceptions = mapBy(snapshot.governanceExceptions);
    this.state.audit = copy(snapshot.audit || []);
    this.state.outbox = mapBy(snapshot.outbox);
    this.state.projections = new Map((snapshot.projections || []).map((item) => [`${item.subjectId}:${item.subjectRevisionId}`, copy(item)]));
    return this.diagnostics();
  }

  async diagnostics() {
    return {
      driver: 'memory', people: this.state.people.size, accounts: this.state.accounts.size,
      organizations: this.state.organizations.size, memberships: this.state.memberships.size,
      sessions: this.state.sessions.size, governanceExceptions: this.state.governanceExceptions.size,
      audit: this.state.audit.length, outbox: this.state.outbox.size, projections: this.state.projections.size,
      outboxStates: (await this.outboxDiagnostics()).states,
    };
  }
}

function identityOutboxEligible(entry, now) {
  const status = String(entry.status || '').toUpperCase();
  const pending = status === 'PENDING' || status === 'RETRY';
  const stale = status === 'PROCESSING' && entry.leaseExpiresAt && Date.parse(entry.leaseExpiresAt) <= Date.parse(now);
  const due = !entry.nextAttemptAt || Date.parse(entry.nextAttemptAt) <= Date.parse(now);
  return due && (pending || stale);
}
