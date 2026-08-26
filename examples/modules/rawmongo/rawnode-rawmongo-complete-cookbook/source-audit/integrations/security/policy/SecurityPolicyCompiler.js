'use strict';

import { SecurityDecision } from '../contracts/SecurityDecision.js';
import { SecurityPolicyBuilder } from './SecurityPolicyBuilder.js';
import { SecurityPolicyError } from '../support/errors.js';
import { deepFreeze, randomId, redact, stableStringify } from '../support/safe.js';

export class SecurityPolicyCompiler {
  constructor(options = {}) {
    this.registry = options.registry;
    if (!this.registry) throw new TypeError('SecurityPolicyCompiler requires a policy registry.');
    this.unknownPolicy = options.unknownPolicy || 'deny';
    this.errorPolicy = options.errorPolicy || 'deny';
    this.defaultEffect = options.defaultEffect || 'deny';
    this.maxCache = Math.max(1, Number(options.maxCache) || 10_000);
    this.cache = new Map();
  }

  compile(plan, options = {}) {
    const normalized = normalizePlan(plan);
    const cacheKey = options.cacheKey || `${this.registry.revision}:${stableStringify(normalized.public)}`;
    if (options.cache !== false && this.cache.has(cacheKey)) return this.cache.get(cacheKey);

    const entries = normalized.entries.map((entry, index) => {
      if (entry.type === 'obligation') return { ...entry, index };
      const policy = this.registry.get(entry.name);
      if (!policy && (entry.required !== false || this.unknownPolicy === 'deny')) {
        if (this.unknownPolicy === 'error') throw new SecurityPolicyError(`Unknown security policy '${entry.name}'.`, { code: 'SECURITY_POLICY_UNKNOWN' });
      }
      return { ...entry, index, policy };
    }).sort((left, right) => {
      const lp = left.priority ?? left.policy?.priority ?? 0;
      const rp = right.priority ?? right.policy?.priority ?? 0;
      return lp - rp || left.index - right.index;
    });

    const compiled = Object.freeze({
      id: randomId('plan'),
      name: normalized.name,
      revision: this.registry.revision,
      metadata: deepFreeze(redact(normalized.metadata)),
      entries: deepFreeze(entries.map(publicCompiledEntry)),
      evaluate: async (operation, context, runtime = {}) => await this.evaluateEntries(entries, operation, context, runtime),
      toJSON() { return { id: this.id, name: this.name, revision: this.revision, metadata: this.metadata, entries: this.entries }; },
    });

    if (options.cache !== false) {
      if (!this.cache.has(cacheKey) && this.cache.size >= this.maxCache) this.cache.delete(this.cache.keys().next().value);
      this.cache.set(cacheKey, compiled);
    }
    return compiled;
  }

  async evaluateEntries(entries, operation, context, runtime = {}) {
    const reasons = [];
    const obligations = [];
    const decisions = [];
    let effect = null;
    let severity = 'info';
    let retryAfterMs = 0;
    let riskScore = context?.risk?.score ?? null;

    for (const entry of entries) {
      if (entry.type === 'obligation') { obligations.push({ name: entry.name, value: entry.value }); continue; }
      if (entry.when && !(await entry.when(operation, context, runtime))) continue;
      if (!entry.policy) {
        const unknown = this.unknownPolicy === 'allow'
          ? SecurityDecision.allow({ policy: entry.name, code: 'SECURITY_POLICY_UNKNOWN_ALLOWED' })
          : SecurityDecision.deny({ policy: entry.name, code: 'SECURITY_POLICY_UNKNOWN', message: `Unknown security policy '${entry.name}'.` });
        decisions.push(unknown.toJSON());
        if (!unknown.allowed) { effect = unknown.effect; reasons.push(...unknown.reasons, { code: unknown.code, policy: entry.name }); break; }
        continue;
      }

      let decision;
      try {
        const result = await entry.policy.evaluate(operation, context, { ...runtime, options: entry.options || {}, entry });
        decision = normalizeDecision(result, entry.policy.name, operation);
      } catch (error) {
        if (this.errorPolicy === 'throw') throw error;
        decision = this.errorPolicy === 'allow'
          ? SecurityDecision.allow({ policy: entry.policy.name, code: 'SECURITY_POLICY_ERROR_ALLOWED', reasons: [{ error: error?.message || String(error) }] })
          : SecurityDecision.deny({ policy: entry.policy.name, code: 'SECURITY_POLICY_ERROR', message: error?.message || String(error), reasons: [{ error: error?.message || String(error) }] });
      }
      decisions.push(decision.toJSON());
      if (decision.reasons.length) reasons.push(...decision.reasons);
      if (decision.obligations.length) obligations.push(...decision.obligations);
      if (decision.riskScore != null) riskScore = Math.max(riskScore || 0, decision.riskScore);
      retryAfterMs = Math.max(retryAfterMs, decision.retryAfterMs || 0);
      if (decision.effect === 'deny') { effect = 'deny'; severity = decision.severity; break; }
      if (decision.effect === 'challenge' && effect !== 'deny') { effect = 'challenge'; severity = decision.severity; if (entry.policy.terminal || entry.terminal) break; }
      if (decision.effect === 'defer' && !effect) effect = 'defer';
      if (decision.effect === 'allow' && !effect) effect = 'allow';
      if ((entry.policy.terminal || entry.terminal) && decision.effect !== 'defer') break;
    }

    effect ||= this.defaultEffect;
    return new SecurityDecision({
      effect,
      operation,
      code: `SECURITY_PLAN_${effect.toUpperCase()}`,
      severity,
      reasons,
      obligations,
      riskScore,
      retryAfterMs,
      metadata: { decisions, planRevision: this.registry.revision },
    });
  }

  clear() { this.cache.clear(); }
  snapshot() { return { registryRevision: this.registry.revision, cacheSize: this.cache.size, unknownPolicy: this.unknownPolicy, errorPolicy: this.errorPolicy, defaultEffect: this.defaultEffect }; }
}

function normalizePlan(plan) {
  if (plan instanceof SecurityPolicyBuilder) return { name: plan.name, metadata: plan.metadata, entries: plan.entries, public: plan.toJSON() };
  if (Array.isArray(plan)) return { name: null, metadata: {}, entries: plan.map((name) => typeof name === 'string' ? { type: 'policy', name } : name), public: plan };
  if (typeof plan === 'string') return { name: null, metadata: {}, entries: [{ type: 'policy', name: plan }], public: [plan] };
  const entries = Array.isArray(plan?.entries) ? plan.entries : Array.isArray(plan?.policies) ? plan.policies.map((name) => typeof name === 'string' ? { type: 'policy', name } : name) : [];
  return { name: plan?.name || null, metadata: plan?.metadata || {}, entries, public: plan || {} };
}
function normalizeDecision(value, policy, operation) {
  if (value instanceof SecurityDecision) return value;
  if (typeof value === 'boolean') return value ? SecurityDecision.allow({ policy, operation }) : SecurityDecision.deny({ policy, operation });
  if (value == null) return SecurityDecision.defer({ policy, operation });
  if (typeof value === 'string') return new SecurityDecision({ effect: value, policy, operation });
  return new SecurityDecision({ ...value, policy: value.policy || policy, operation: value.operation || operation });
}
function publicCompiledEntry(entry) { return entry.type === 'obligation' ? { type: 'obligation', name: entry.name, value: redact(entry.value) } : { type: 'policy', name: entry.name, required: entry.required !== false, priority: entry.priority ?? entry.policy?.priority ?? 0, terminal: entry.terminal === true || entry.policy?.terminal === true, available: !!entry.policy, options: redact(entry.options || {}) }; }

export default SecurityPolicyCompiler;
