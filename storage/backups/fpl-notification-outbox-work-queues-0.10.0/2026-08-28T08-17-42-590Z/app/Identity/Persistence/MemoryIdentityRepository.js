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
    };
  }
}
