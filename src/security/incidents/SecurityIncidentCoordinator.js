'use strict';

import { SecurityIncident } from '../contracts/SecurityIncident.js';
import { SecurityIncidentError } from '../support/errors.js';
import { deepFreeze, randomId, redact, withTimeout } from '../support/safe.js';

export class SecurityIncidentCoordinator {
  constructor(options = {}) {
    if (!options.store) throw new TypeError('SecurityIncidentCoordinator requires an incident store.');
    this.store = options.store;
    this.capabilities = options.capabilities || null;
    this.quarantine = options.quarantine || null;
    this.audit = options.audit || null;
    this.cluster = options.cluster || null;
    this.metrics = options.metrics || null;
    this.actionTimeoutMs = Math.max(1, Number(options.actionTimeoutMs) || 15_000);
    this.failFastActions = options.failFastActions === true;
    this.maxActions = Math.max(1, Number(options.maxActions) || 100);
    this.responders = new Map();
    this.inFlight = new Map();
    this.stats = { created: 0, acknowledged: 0, containmentRuns: 0, actions: 0, actionFailures: 0, resolved: 0 };
    this._registerDefaults();
  }

  _registerDefaults() {
    this.registerResponder('capability', async (action, incident, context, options) => await this.capabilities?.contain?.(action.type || action.name, context, { ...options, capabilities: action.capabilities, reason: action.reason || incident.code }));
    this.registerResponder('quarantine', async (action, incident, context, options) => {
      const scope = action.scope || {};
      const value = scope.fingerprint || scope.value || context?.[scope.type]?.fingerprint || context?.[scope.type]?.id;
      if (!this.quarantine || !scope.type || !value) return { supported: false };
      return await this.quarantine.quarantine(scope.type, value, { fingerprint: scope.fingerprint, tenantId: incident.tenantId, severity: incident.severity, reason: action.reason || incident.code, incidentId: incident.id, ttlMs: action.ttlMs, publish: options.publish });
    });
  }

  registerResponder(name, responder) { if (!name || typeof responder !== 'function') throw new TypeError('Incident responder requires a name and function.'); this.responders.set(String(name), responder); return this; }

  async create(input = {}, options = {}) {
    let incident = input instanceof SecurityIncident ? input : new SecurityIncident(input);
    incident = await this.store.put(incident, { expectedVersion: 0 });
    this.stats.created++;
    await this.audit?.record?.({ name: 'security.incident.created', category: 'incident', severity: incident.severity, outcome: 'success', incident: { id: incident.id, status: incident.status }, tenant: incident.tenantId ? { id: incident.tenantId } : null, evidence: incident.toJSON() }, { flush: incident.severity === 'critical' });
    if (options.publish !== false) await this.cluster?.publish?.('incident.created', incident.toJSON());
    if (options.contain === true) incident = await this.contain(incident.id, options);
    return incident;
  }

  async get(id) { return await this.store.get(id); }
  async list(options = {}) { return await this.store.list(options); }

  async acknowledge(id, options = {}) {
    const current = await this.required(id);
    const next = current.transition('acknowledged', { notes: [...current.notes, note(options, 'acknowledged')] });
    const saved = await this.store.put(next, { expectedVersion: current.version });
    this.stats.acknowledged++;
    await this.audit?.record?.({ name: 'security.incident.acknowledged', category: 'incident', severity: saved.severity, outcome: 'success', incident: { id: saved.id, status: saved.status }, evidence: { actor: options.actor || null } });
    if (options.publish !== false) await this.cluster?.publish?.('incident.updated', saved.toJSON());
    return saved;
  }

  async contain(id, options = {}) {
    if (this.inFlight.has(id)) return await this.inFlight.get(id);
    const work = this._contain(id, options).finally(() => this.inFlight.delete(id));
    this.inFlight.set(id, work);
    return await work;
  }

  async _contain(id, options) {
    let incident = await this.required(id);
    if (incident.status === 'contained' || incident.status === 'resolved' || incident.status === 'closed') return incident;
    if (incident.status !== 'containing') {
      const containing = incident.transition('containing');
      incident = await this.store.put(containing, { expectedVersion: incident.version });
    }
    const context = contextFromIncident(incident, options.context || {});
    const plan = (options.actions || buildDefaultActions(incident, context)).slice(0, this.maxActions);
    const results = [];
    this.stats.containmentRuns++;
    for (const action of plan) {
      const actionId = action.id || randomId('action');
      const responder = this.responders.get(action.responder || 'capability');
      const startedAt = new Date().toISOString();
      this.stats.actions++;
      try {
        if (!responder) throw new SecurityIncidentError(`Incident responder '${action.responder}' is not registered.`, { code: 'SECURITY_INCIDENT_RESPONDER_MISSING' });
        const value = await withTimeout(responder({ ...action, id: actionId }, incident, context, options), action.timeoutMs || this.actionTimeoutMs, `security incident action ${action.type || action.name}`, { signal: options.signal });
        results.push({ id: actionId, type: action.type || action.name, responder: action.responder || 'capability', ok: true, startedAt, completedAt: new Date().toISOString(), result: redact(value) });
      } catch (error) {
        const failure = { id: actionId, type: action.type || action.name, responder: action.responder || 'capability', ok: false, startedAt, completedAt: new Date().toISOString(), error: { name: error?.name, code: error?.code, message: error?.message || String(error) } };
        results.push(failure); this.stats.actionFailures++;
        if (options.failFast ?? this.failFastActions) break;
      }
    }
    const failed = results.filter((entry) => !entry.ok);
    const target = failed.length && (options.requireAll === true) ? 'acknowledged' : 'contained';
    const next = incident.transition(target, { actions: [...incident.actions, ...results] });
    const saved = await this.store.put(next, { expectedVersion: incident.version });
    await this.audit?.record?.({ name: target === 'contained' ? 'security.incident.contained' : 'security.incident.containment_failed', category: 'incident', severity: saved.severity, outcome: failed.length ? 'partial' : 'success', incident: { id: saved.id, status: saved.status }, evidence: { actions: results } }, { flush: true });
    if (options.publish !== false) await this.cluster?.publish?.('incident.updated', saved.toJSON());
    return saved;
  }

  async resolve(id, options = {}) {
    const current = await this.required(id);
    const next = current.transition('resolved', { notes: [...current.notes, note(options, 'resolved')] });
    const saved = await this.store.put(next, { expectedVersion: current.version });
    this.stats.resolved++;
    await this.audit?.record?.({ name: 'security.incident.resolved', category: 'incident', severity: saved.severity, outcome: 'success', incident: { id: saved.id, status: saved.status }, evidence: { resolution: options.resolution || null } }, { flush: true });
    if (options.publish !== false) await this.cluster?.publish?.('incident.updated', saved.toJSON());
    return saved;
  }

  async activeForContext(context = {}) {
    const rows = await this.store.list({ status: ['open', 'acknowledged', 'containing', 'contained'], tenantId: context.tenant?.id || undefined, limit: 1000 });
    return rows.filter((incident) => matchesContext(incident, context));
  }

  async applyRemote(type, payload) {
    if (type !== 'incident.created' && type !== 'incident.updated') return false;
    const incoming = new SecurityIncident(payload);
    const current = await this.store.get(incoming.id);
    if (current && incoming.version <= current.version) {
      return { applied: false, stale: true, current, incoming };
    }
    const saved = await this.store.put(incoming, { expectedVersion: current?.version || 0 });
    return { applied: true, stale: false, incident: saved };
  }
  async required(id) { const incident = await this.store.get(id); if (!incident) throw new SecurityIncidentError(`Security incident '${id}' was not found.`, { code: 'SECURITY_INCIDENT_NOT_FOUND', status: 404 }); return incident; }
  async health() { const store = await this.store.health?.() || { ok: true }; return { ok: store.ok !== false, ready: store.ready !== false, live: store.live !== false, distributed: this.store.distributed === true, responders: this.responders.size, inFlight: this.inFlight.size, store, stats: { ...this.stats } }; }
  snapshot() { return { distributed: this.store.distributed === true, responders: [...this.responders.keys()], inFlight: this.inFlight.size, store: this.store.snapshot?.() || null, stats: { ...this.stats } }; }
  async close() { await Promise.allSettled([...this.inFlight.values()]); await this.store.close?.(); this.responders.clear(); }
}

function note(options, action) { return { action, actor: redact(options.actor || null), message: options.note || options.resolution || null, at: new Date().toISOString() }; }
function contextFromIncident(incident, supplied) { return { ...supplied, tenant: supplied.tenant || (incident.tenantId ? { id: incident.tenantId } : null), subject: supplied.subject || incident.scope?.subject || null, actor: supplied.actor || incident.scope?.actor || null, network: supplied.network || incident.scope?.network || null, device: supplied.device || incident.scope?.device || null, token: supplied.token || incident.scope?.token || null, session: supplied.session || incident.scope?.session || null, connectionId: supplied.connectionId || supplied.transport?.connectionId || incident.scope?.connectionId || null, tenantId: incident.tenantId }; }
function buildDefaultActions(incident, context) {
  const actions = [];
  if (context.subject?.id || context.subject?.fingerprint) {
    actions.push({ type: 'invalidateSubject', responder: 'capability', capabilities: ['jwt', 'session', 'auth', 'access', 'cache'] });
    actions.push({ type: 'disconnectSubject', responder: 'capability', capabilities: ['websocket', 'tcp', 'live'] });
    actions.push({ type: 'quarantineSubject', responder: 'quarantine', scope: { type: 'subject', value: context.subject?.id, fingerprint: context.subject?.fingerprint } });
  }
  if (context.tenant?.id) {
    actions.push({ type: 'invalidateTenant', responder: 'capability', capabilities: ['session', 'access', 'cache'] });
    actions.push({ type: 'disconnectTenant', responder: 'capability', capabilities: ['websocket', 'tcp', 'live'] });
  }
  if (context.token?.fingerprint || context.token?.jti) actions.push({ type: 'revokeToken', responder: 'capability', capabilities: ['jwt'] });
  if (context.session?.id || context.session?.fingerprint) actions.push({ type: 'invalidateSession', responder: 'capability', capabilities: ['session'] });
  if (context.network?.ip || context.network?.ipFingerprint) actions.push({ type: 'quarantineIp', responder: 'quarantine', scope: { type: 'ip', value: context.network?.ip, fingerprint: context.network?.ipFingerprint } });
  if (context.device?.id || context.device?.fingerprint) actions.push({ type: 'quarantineDevice', responder: 'quarantine', scope: { type: 'device', value: context.device?.id, fingerprint: context.device?.fingerprint } });
  if (context.connectionId) actions.push({ type: 'disconnectConnection', responder: 'capability', capabilities: ['websocket', 'tcp'] });
  return actions;
}
function matchesContext(incident, context) {
  if (incident.tenantId) {
    if (!context.tenant?.id) return false;
    if (String(incident.tenantId) !== String(context.tenant.id)) return false;
  }
  const scope = incident.scope || {};
  let scoped = false;
  for (const type of ['subject', 'actor', 'device', 'token', 'session']) {
    if (!scope[type]) continue;
    scoped = true;
    const expected = scope[type].fingerprint || scope[type].id;
    const actual = context[type]?.fingerprint || context[type]?.id;
    if (expected && actual && String(expected) === String(actual)) return true;
  }
  if (scope.network) {
    scoped = true;
    const expected = scope.network.ipFingerprint || scope.network.ip;
    const actual = context.network?.ipFingerprint || context.network?.ip;
    if (expected && actual && String(expected) === String(actual)) return true;
  }
  if (scope.connectionId) {
    scoped = true;
    const actual = context.connectionId || context.transport?.connectionId;
    if (actual && String(scope.connectionId) === String(actual)) return true;
  }
  return !scoped && (!incident.tenantId || String(incident.tenantId) === String(context.tenant?.id));
}
export default SecurityIncidentCoordinator;
