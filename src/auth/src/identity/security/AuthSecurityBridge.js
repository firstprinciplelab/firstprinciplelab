'use strict';

import { AuthenticationStatus } from '../results/AuthenticationStatus.js';
import { cloneSafe, deepFreeze, emit } from '../support.js';

export class AuthSecurityBridge {
  constructor(options = {}) {
    this.security = options.security || null;
    this.events = options.events || null;
    this.audit = options.audit || null;
    this.logger = options.logger || console;
    this.enabled = options.enabled !== false;
    this.failClosed = options.failClosed === true;
    this.operationPrefix = options.operationPrefix || 'auth';
  }

  async assess(operation, context = {}, evidence = {}) {
    if (!this.enabled || !this.security?.evaluate) return allow('security_unavailable');
    const name = String(operation).startsWith(`${this.operationPrefix}.`) ? String(operation) : `${this.operationPrefix}.${operation}`;
    try {
      const decision = await this.security.evaluate(name, {
        ...context,
        auth: cloneSafe(evidence, { redact: true }),
      }, { global: true, capabilities: true });
      return normalizeDecision(decision);
    } catch (error) {
      this.logger?.warn?.('[auth:security] risk evaluation failed', { operation: name, code: error?.code, message: error?.message });
      if (this.failClosed) return deny(AuthenticationStatus.RISK_DENIED, 'security_evaluation_failed', { error });
      return allow('security_evaluation_failed_open');
    }
  }

  signal(name, payload = {}, options = {}) {
    const event = String(name).startsWith('auth:') ? String(name) : `auth:${name}`;
    const safe = cloneSafe(payload, { redact: true });
    emit(this.events, event, safe);
    try { this.audit?.record?.(event, safe, options); } catch {}
    return safe;
  }
}

function normalizeDecision(decision) {
  if (!decision) return allow('no_decision');
  const effect = decision.effect || (decision.allowed ? 'allow' : decision.challenge ? 'challenge' : 'deny');
  if (effect === 'allow') return allow(decision.code || 'allowed', decision);
  if (effect === 'challenge') return deepFreeze({
    allowed: false,
    challenge: true,
    status: AuthenticationStatus.STEP_UP_REQUIRED,
    reason: decision.code || 'security_challenge',
    riskScore: decision.riskScore ?? null,
    decisionId: decision.id || null,
    obligations: Object.freeze([...(decision.obligations || [])]),
    metadata: cloneSafe(decision.metadata || {}, { redact: true }),
  });
  return deny(AuthenticationStatus.RISK_DENIED, decision.code || 'security_denied', decision);
}
function allow(reason, decision = null) { return deepFreeze({ allowed: true, challenge: false, status: AuthenticationStatus.AUTHENTICATED, reason, riskScore: decision?.riskScore ?? null, decisionId: decision?.id || null, obligations: Object.freeze([...(decision?.obligations || [])]), metadata: cloneSafe(decision?.metadata || {}, { redact: true }) }); }
function deny(status, reason, decision = {}) { return deepFreeze({ allowed: false, challenge: false, status, reason, riskScore: decision?.riskScore ?? null, decisionId: decision?.id || null, obligations: Object.freeze([...(decision?.obligations || [])]), metadata: cloneSafe(decision?.metadata || {}, { redact: true }) }); }

export default AuthSecurityBridge;
