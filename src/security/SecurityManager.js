'use strict';

import { SecurityContext } from './contracts/SecurityContext.js';
import { SecurityDecision } from './contracts/SecurityDecision.js';
import { SecurityPolicyBuilder } from './policy/SecurityPolicyBuilder.js';
import { SecurityLifecycleError, SecurityPolicyDeniedError } from './support/errors.js';
import { deepFreeze, redact, sanitizeIdentifier } from './support/safe.js';

export class SecurityManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.configuration = options.configuration;
    this.profile = options.profile || this.configuration?.profile || {};
    this.capabilities = options.capabilities;
    this.contextFactory = options.contextFactory;
    this.policies = options.policies;
    this.compiler = options.compiler;
    this.postureEngine = options.posture;
    this.surfaceScanner = options.surface;
    this.doctorService = options.doctor;
    this.audit = options.audit;
    this.auditVerifier = options.auditVerifier || null;
    this.eventBridge = options.eventBridge;
    this.admission = options.admission;
    this.concurrency = options.concurrency;
    this.risk = options.risk;
    this.threat = options.threat;
    this.quarantine = options.quarantine;
    this.incidents = options.incidents;
    this.keys = options.keys;
    this.metrics = options.metrics;
    this.healthService = options.health;
    this.recorder = options.recorder;
    this.cluster = options.cluster;
    this.attestor = options.attestor || null;
    this.controlCatalog = options.controls || null;
    this.studio = options.studio || null;
    this.plans = new Map();
    this.globalPolicies = Array.isArray(options.globalPolicies)
      ? [...options.globalPolicies]
      : ['not-quarantined', 'incident-mode', 'risk', 'admission'];
    this.started = false;
    this.closed = false;
    this.stats = { contexts: 0, evaluations: 0, allowed: 0, denied: 0, challenged: 0, errors: 0 };
    this._clusterBound = false;
    this._clusterHandlers = new Map();
    this._startPromise = null;
    this._closePromise = null;
  }

  async start(options = {}) {
    if (this.closed) {
      throw new SecurityLifecycleError('RawNode Security is closed and cannot be restarted.', {
        code: 'SECURITY_MANAGER_CLOSED',
      });
    }
    if (this.started) return this;
    if (this._startPromise) return await this._startPromise;

    this._startPromise = (async () => {
      let eventsStarted = false;
      let clusterStarted = false;
      let registriesFrozen = false;
      try {
        if (this.configuration?.get?.('discovery.tagged', true) && options.discovery !== false) {
          this.capabilities?.discoverTagged?.({
            app: this.app,
            tags: [this.configuration.get('discovery.adapterTag', 'security.capability')],
            duplicate: 'ignore',
            failFast: this.configuration.get('failFast', false),
          });
        }

        const discoverKeys = options.keys === true
          || (options.keys !== false && this.configuration?.get?.('keys.discoverOnBoot', false));
        if (discoverKeys) {
          await this.keys?.discover?.({ failFast: this.configuration?.get?.('failFast', false) });
        }

        if (options.events !== false) {
          this.eventBridge?.start?.();
          eventsStarted = this.eventBridge?.started === true;
        }

        if (options.cluster !== false) {
          await this.cluster?.start?.();
          clusterStarted = this.cluster?.state === 'started' || this.cluster?.state === 'degraded';
          this._bindCluster();
        }

        if (this.configuration?.get?.('discovery.freezeInProduction', false)) {
          this.capabilities?.freeze?.();
          this.policies?.freeze?.();
          registriesFrozen = true;
        }

        const runPosture = options.posture === true
          || (options.posture !== false && (
            this.profile?.boot?.runPosture === true
            || this.configuration?.get?.('posture.runOnBoot', false)
          ));
        if (runPosture) {
          const report = await this.posture({
            refresh: true,
            signal: options.signal,
            diagnostics: options.postureDiagnostics === true,
            lightweight: options.postureLightweight !== false,
          });
          if (this.profile?.boot?.mode === 'block') this.postureEngine?.assert?.(report);
        }

        this.started = true;
        this.recorder?.record?.('security.started', {
          profile: this.profile?.name || null,
          capabilitiesRevision: this.capabilities?.revision ?? null,
          policiesRevision: this.policies?.revision ?? null,
        });
        return this;
      } catch (error) {
        this.started = false;
        this._unbindCluster();
        if (registriesFrozen) {
          try { this.capabilities?.unfreeze?.(); } catch {}
          try { this.policies?.unfreeze?.(); } catch {}
        }
        if (clusterStarted) {
          try { await this.cluster?.stop?.(); } catch {}
        }
        if (eventsStarted) {
          try { await this.eventBridge?.close?.(); } catch {}
        }
        this.recorder?.record?.('security.start.failed', {
          error: { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) },
        }, { severity: 'critical' });
        throw error;
      }
    })().finally(() => {
      this._startPromise = null;
    });

    return await this._startPromise;
  }

  _bindCluster() {
    if (!this.cluster || this._clusterBound) return;
    const handlers = new Map([
      ['incident.created', (payload) => this._handleClusterUpdate('incident.created', () => this.incidents?.applyRemote?.('incident.created', payload))],
      ['incident.updated', (payload) => this._handleClusterUpdate('incident.updated', () => this.incidents?.applyRemote?.('incident.updated', payload))],
      ['quarantine.added', (payload) => this._handleClusterUpdate('quarantine.added', () => this.quarantine?.applyRemote?.('quarantine.added', payload))],
      ['quarantine.released', (payload) => this._handleClusterUpdate('quarantine.released', () => this.quarantine?.applyRemote?.('quarantine.released', payload))],
      ['posture.invalidate', () => { if (this.postureEngine) this.postureEngine.lastReport = null; }],
    ]);
    for (const [name, handler] of handlers) this.cluster.on?.(name, handler);
    this._clusterHandlers = handlers;
    this._clusterBound = true;
  }

  _unbindCluster() {
    if (!this.cluster || !this._clusterBound) return;
    for (const [name, handler] of this._clusterHandlers) {
      try { this.cluster.off?.(name, handler) || this.cluster.removeListener?.(name, handler); } catch {}
    }
    this._clusterHandlers.clear();
    this._clusterBound = false;
  }

  _handleClusterUpdate(name, operation) {
    void Promise.resolve().then(operation).catch((error) => {
      this.stats.errors++;
      this.metrics?.inc?.('cluster_apply_errors_total', { type: name, code: error?.code || 'unknown' });
      this.recorder?.record?.('cluster.apply.failed', {
        type: name,
        error: { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) },
      }, { severity: 'high' });
    });
  }

  async context(input = {}, overrides = {}) {
    this._assertOpen();
    if (input instanceof SecurityContext) return Object.keys(overrides).length ? input.with(overrides) : input;
    const context = await this.contextFactory.from(input, overrides);
    this.stats.contexts++;
    this.recorder?.record?.('context.created', { id: context.id, kind: context.kind, protocol: context.protocol, operation: context.operation, tenant: context.tenant, actor: context.actor });
    return context;
  }

  define(name, policies, options = {}) {
    const key = sanitizeIdentifier(name, 'plan', 256);
    const builder = policies instanceof SecurityPolicyBuilder
      ? policies
      : new SecurityPolicyBuilder(key);
    if (!(policies instanceof SecurityPolicyBuilder)) {
      for (const policy of Array.isArray(policies) ? policies : [policies]) builder.use(policy);
    }
    builder.describe(options.metadata || {});
    const compiled = this.compiler.compile(builder, { cacheKey: `named:${key}:${this.policies.revision}`, cache: options.cache !== false });
    this.plans.set(key, compiled);
    return compiled;
  }

  plan(name) { return this.plans.get(String(name)) || null; }
  policy(name, evaluator, options = {}) { return this.policies.register(name, evaluator, options); }
  capability(capability, options = {}) { return this.capabilities.register(capability, options); }

  async evaluate(operation, input = {}, options = {}) {
    this._assertOpen();
    const context = input instanceof SecurityContext ? input : await this.context(input, { operation });
    const normalizedOperation = sanitizeIdentifier(operation || context.operation, 'unknown', 512);
    const started = performance.now();
    this.stats.evaluations++;
    try {
      let compiled = options.plan && typeof options.plan === 'string' ? this.plan(options.plan) : options.plan;
      if (!compiled) {
        const supplied = options.policies == null ? [] : Array.isArray(options.policies) ? options.policies : [options.policies];
        const entries = options.global === false ? supplied : [...this.globalPolicies, ...supplied];
        compiled = this.compiler.compile({ name: options.name || null, policies: entries }, { cache: options.cache !== false });
      }
      let decision = await compiled.evaluate(normalizedOperation, context, {
        manager: this,
        app: this.app,
        signal: options.signal,
        metadata: options.metadata || {},
      });

      const capabilityDecisions = options.capabilities === false
        ? []
        : await this.capabilities.evaluate(normalizedOperation, context, options);
      for (const entry of capabilityDecisions) {
        const candidate = entry.decision instanceof SecurityDecision ? entry.decision : new SecurityDecision(entry.decision || {});
        if (candidate.effect === 'deny' || (candidate.effect === 'challenge' && decision.effect === 'allow')) {
          decision = new SecurityDecision({ ...candidate.toJSON(), metadata: { ...candidate.metadata, capability: entry.capability, planDecision: decision.toJSON() } });
          break;
        }
      }

      this.stats[decision.allowed ? 'allowed' : decision.challenge ? 'challenged' : 'denied']++;
      this.metrics?.inc?.('policy_decisions_total', { outcome: decision.effect, operation: normalizedOperation });
      this.metrics?.observe?.('policy_duration_ms', performance.now() - started, { outcome: decision.effect });
      this.recorder?.record?.('policy.decision', { decision: decision.toJSON(), context: { id: context.id, operation: context.operation, protocol: context.protocol } }, { severity: decision.allowed ? 'info' : decision.severity });
      await this.audit?.record?.({
        name: `security.policy.${decision.effect}`,
        category: 'policy',
        action: normalizedOperation,
        outcome: decision.effect,
        severity: decision.severity,
        tenant: context.tenant,
        actor: context.actor,
        subject: context.subject,
        network: context.network,
        trace: context.trace,
        policy: { decisionId: decision.id, code: decision.code },
        evidence: { reasons: decision.reasons, obligations: decision.obligations, riskScore: decision.riskScore },
      }, { flush: decision.severity === 'critical' });
      if (options.applyObligations === true) await this.applyObligations(decision, context, options);
      return decision;
    } catch (error) {
      this.stats.errors++;
      this.metrics?.inc?.('policy_errors_total', { operation: normalizedOperation, code: error?.code || 'unknown' });
      if (this.profile?.policies?.error === 'allow') return SecurityDecision.allow({ code: 'SECURITY_POLICY_RUNTIME_ERROR_ALLOWED', operation: normalizedOperation, reasons: [{ error: error?.message || String(error) }] });
      throw error;
    }
  }

  async authorize(operation, input = {}, options = {}) {
    const decision = await this.evaluate(operation, input, options);
    if (!decision.allowed) throw new SecurityPolicyDeniedError(decision.message || 'Security policy denied the operation.', { code: decision.code, status: decision.challenge ? 401 : decision.retryAfterMs ? 429 : 403, details: { decisionId: decision.id, obligations: decision.obligations, retryAfterMs: decision.retryAfterMs } });
    return decision;
  }

  async applyObligations(decision, context, options = {}) {
    const results = [];
    for (const obligation of decision.obligations || []) {
      if ((obligation.type || obligation.name) === 'quarantine') {
        const value = context.subject?.fingerprint || context.subject?.id || context.network?.ipFingerprint || context.network?.ip;
        const type = context.subject ? 'subject' : 'ip';
        if (value) results.push(await this.quarantine?.quarantine?.(type, value, { fingerprint: /^[a-f0-9]{64}$/i.test(String(value)) ? value : undefined, tenantId: context.tenant?.id, reason: decision.code, severity: decision.severity }));
      }
    }
    return results;
  }

  async run(operation, input, fn, options = {}) {
    this._assertOpen();
    const context = input instanceof SecurityContext ? input : await this.context(input, { operation });
    await this.authorize(operation, context, options);
    if (options.concurrency === false || !this.concurrency) return await fn(context);
    const key = options.concurrencyKey || `${context.tenant?.id || '*'}:${context.principalKey()}:${operation}`;
    return await this.concurrency.run(key, () => fn(context), options.concurrency || {});
  }

  async posture(options = {}) { return await this.postureEngine.inspect({}, options); }
  async surface(options = {}) { return await this.surfaceScanner.scan(options); }
  async doctor(options = {}) { return await this.doctorService.inspect(options); }
  async health(options = {}) { return await this.healthService.check(options); }
  async verifyAudit(source = null, options = {}) {
    if (!this.auditVerifier) throw new SecurityLifecycleError('Security audit verifier is not configured.', { code: 'SECURITY_AUDIT_VERIFIER_UNAVAILABLE' });
    if (typeof source === 'string') return await this.auditVerifier.verifyJsonl(source, options);
    if (source) return await this.auditVerifier.verify(source, options);
    const memory = this.audit?.sinks?.find?.((sink) => typeof sink?.all === 'function');
    if (!memory) throw new SecurityLifecycleError('No in-memory audit source is available; pass a JSONL file path.', { code: 'SECURITY_AUDIT_SOURCE_REQUIRED' });
    return await this.auditVerifier.verify(memory.all(), options);
  }
  controls(options = {}) {
    const controls = this.controlCatalog?.list?.() || [];
    if (options.evidence !== true) return controls;
    return this.controlCatalog?.evidence?.(options.capabilityReport || {}) || controls;
  }
  verifyAttestation(attestation, options = {}) {
    if (!this.attestor) throw new SecurityLifecycleError('Deployment attestor is not configured.', { code: 'SECURITY_ATTESTOR_UNAVAILABLE' });
    return this.attestor.verify(attestation, options);
  }
  async incident(input, options = {}) { return await this.incidents.create(input, options); }
  async contain(id, options = {}) { return await this.incidents.contain(id, options); }
  async attest(options = {}) {
    if (!this.attestor) throw new TypeError('Deployment attestor is not configured.');
    const posture = await this.posture({ refresh: options.refresh === true });
    const surface = options.surface === false ? null : await this.surface({});
    const payload = {
      posture: { ok: posture.ok, status: posture.status, score: posture.score, checkedAt: posture.checkedAt, findings: posture.summary },
      surface: surface ? { ok: surface.ok, counts: surface.counts } : null,
      capabilitiesRevision: this.capabilities.revision,
      policiesRevision: this.policies.revision,
      manifest: options.manifest || null,
      deployment: redact(options.deployment || {}),
    };
    return this.attestor.sign(payload, options);
  }

  _assertOpen() {
    if (!this.closed) return;
    throw new SecurityLifecycleError('RawNode Security is closed.', { code: 'SECURITY_MANAGER_CLOSED' });
  }

  snapshot(options = {}) {
    const output = {
      started: this.started,
      closed: this.closed,
      profile: this.profile?.name || this.configuration?.get?.('profile') || null,
      stats: { ...this.stats },
      capabilities: this.capabilities?.snapshot?.() || null,
      policies: this.policies?.snapshot?.() || null,
      compiler: this.compiler?.snapshot?.() || null,
      posture: this.postureEngine?.lastReport || null,
      admission: this.admission?.snapshot?.() || null,
      concurrency: this.concurrency?.snapshot?.() || null,
      risk: this.risk?.snapshot?.() || null,
      threat: this.threat?.snapshot?.() || null,
      incidents: this.incidents?.snapshot?.() || null,
      quarantine: this.quarantine?.snapshot?.() || null,
      keys: this.keys?.snapshot?.() || null,
      audit: this.audit?.snapshot?.() || null,
      auditVerifier: this.auditVerifier ? { algorithm: this.auditVerifier.algorithm, stream: this.auditVerifier.stream } : null,
      cluster: this.cluster?.snapshot?.() || null,
      health: this.healthService?.snapshot?.() || null,
      metrics: options.compact ? undefined : this.metrics?.snapshot?.() || null,
    };
    return deepFreeze(output);
  }

  async close(options = {}) {
    if (this._closePromise) return await this._closePromise;
    if (this.closed) return { ok: true, alreadyClosed: true, errors: [] };

    this._closePromise = (async () => {
      const errors = [];
      this.closed = true;
      this.started = false;
      this._unbindCluster();

      if (this._startPromise) {
        try { await this._startPromise; }
        catch {}
      }

      const components = [
        ['cluster', this.cluster],
        ['eventBridge', this.eventBridge],
        ['threat', this.threat],
        ['incidents', this.incidents],
        ['quarantine', this.quarantine],
        ['admission', this.admission],
        ['concurrency', this.concurrency],
        ['keys', this.keys],
        ['capabilities', this.capabilities],
        ['risk', this.risk],
        ['audit', this.audit],
      ];
      for (const [name, component] of components) {
        try { await component?.close?.(); }
        catch (error) {
          errors.push({ name, error: { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) } });
        }
      }

      const report = deepFreeze({ ok: errors.length === 0, closed: true, errors });
      this.recorder?.record?.('security.closed', report, { severity: errors.length ? 'high' : 'info' });
      if (errors.length && (options.throwOnError ?? this.profile?.failClosed) === true) {
        throw new SecurityLifecycleError('One or more RawNode Security components failed to close cleanly.', {
          code: 'SECURITY_SHUTDOWN_FAILED',
          details: { errors },
        });
      }
      return report;
    })().finally(() => {
      this._closePromise = null;
    });

    return await this._closePromise;
  }

}

export default SecurityManager;
