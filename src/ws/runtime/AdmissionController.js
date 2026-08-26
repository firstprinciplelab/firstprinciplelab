'use strict';

export const ADMISSION_DECISION = Object.freeze({
  ALLOW: 'allow',
  DENY: 'deny'
});

function timeoutError(timeoutMs) {
  const error = new Error(`WebSocket admission exceeded ${timeoutMs}ms`);
  error.name = 'AdmissionTimeoutError';
  error.code = 'WS_ADMISSION_TIMEOUT';
  error.status = 503;
  return error;
}

function abortError() {
  const error = new Error('WebSocket admission was aborted');
  error.name = 'AbortError';
  error.code = 'WS_ADMISSION_ABORTED';
  error.status = 503;
  return error;
}

function asDecision(value, priorContext) {
  if (value === undefined || value === null || value === true) {
    return { decision: ADMISSION_DECISION.ALLOW, allow: true, allowed: true, context: priorContext };
  }
  if (value === false) {
    return {
      decision: ADMISSION_DECISION.DENY,
      allow: false,
      allowed: false,
      status: 403,
      code: 'WS_ADMISSION_DENIED',
      publicMessage: 'Forbidden',
      context: priorContext
    };
  }
  if (value instanceof Error) {
    return {
      decision: ADMISSION_DECISION.DENY,
      allow: false,
      allowed: false,
      status: Number(value.status) || 403,
      code: value.code || 'WS_ADMISSION_DENIED',
      publicMessage: value.publicMessage || 'Forbidden',
      message: value.message,
      error: value,
      context: priorContext
    };
  }
  if (typeof value !== 'object') {
    return { decision: ADMISSION_DECISION.ALLOW, allow: true, allowed: true, context: priorContext };
  }

  const denied = value.decision === ADMISSION_DECISION.DENY || value.allow === false || value.allowed === false;
  return {
    ...value,
    decision: denied ? ADMISSION_DECISION.DENY : ADMISSION_DECISION.ALLOW,
    allow: !denied,
    allowed: !denied,
    status: denied ? Number(value.status) || 403 : undefined,
    code: value.code || (denied ? 'WS_ADMISSION_DENIED' : undefined),
    publicMessage: value.publicMessage || (denied ? 'Forbidden' : undefined),
    context: value.context === undefined ? priorContext : value.context
  };
}

async function runWithDeadline(fn, timeoutMs, externalSignal) {
  if (externalSignal?.aborted) throw abortError();
  const controller = new AbortController();
  const onAbort = () => controller.abort(externalSignal?.reason || abortError());
  externalSignal?.addEventListener?.('abort', onAbort, { once: true });

  let timer = null;
  try {
    const operation = Promise.resolve().then(() => fn(controller.signal));
    if (!(timeoutMs > 0)) return await operation;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort(timeoutError(timeoutMs));
        reject(timeoutError(timeoutMs));
      }, timeoutMs);
      timer.unref?.();
    });
    return await Promise.race([operation, deadline]);
  } finally {
    if (timer) clearTimeout(timer);
    externalSignal?.removeEventListener?.('abort', onAbort);
  }
}

/**
 * Async, deadline-bound pre-upgrade admission pipeline. Policies execute in
 * registration order and may enrich the context for later policies.
 */
export class AdmissionController {
  constructor(options = {}) {
    this.timeoutMs = Math.max(0, Number(options.timeoutMs) || 10_000);
    this.maxPending = Math.max(0, Number(options.maxPending) || 1024);
    this.failOpen = options.failOpen === true;
    this.policies = [];
    this.pending = 0;
    this.stats = {
      evaluated: 0,
      allowed: 0,
      denied: 0,
      failed: 0,
      timedOut: 0,
      capacityRejected: 0,
      maxPending: 0
    };
  }

  use(policy, options = {}) {
    if (typeof policy !== 'function') throw new TypeError('Admission policy must be a function');
    const entry = {
      id: options.id || Symbol('admission-policy'),
      name: options.name || policy.name || 'anonymous',
      priority: Number(options.priority) || 0,
      policy
    };
    this.policies.push(entry);
    this.policies.sort((a, b) => b.priority - a.priority);
    return entry.id;
  }

  eject(id) {
    const index = this.policies.findIndex((entry) => entry.id === id);
    if (index === -1) return false;
    this.policies.splice(index, 1);
    return true;
  }

  clear() {
    this.policies.length = 0;
    return this;
  }

  async evaluate(input = {}, options = {}) {
    this.stats.evaluated++;
    if (this.maxPending > 0 && this.pending >= this.maxPending) {
      this.stats.capacityRejected++;
      this.stats.denied++;
      return {
        decision: ADMISSION_DECISION.DENY,
        allow: false,
        allowed: false,
        status: 503,
        code: 'WS_ADMISSION_CAPACITY',
        publicMessage: 'Service Unavailable',
        context: input.context || null
      };
    }

    this.pending++;
    if (this.pending > this.stats.maxPending) this.stats.maxPending = this.pending;
    let context = input.context || null;

    try {
      for (const entry of this.policies) {
        let raw;
        try {
          raw = await runWithDeadline(
            (signal) => entry.policy({ ...input, context, signal, policy: entry.name }),
            options.timeoutMs ?? this.timeoutMs,
            options.signal || input.signal
          );
        } catch (error) {
          if (error?.code === 'WS_ADMISSION_TIMEOUT') this.stats.timedOut++;
          else this.stats.failed++;

          if (this.failOpen) continue;
          const decision = asDecision(error, context);
          decision.status = error?.status || 503;
          decision.publicMessage = error?.publicMessage || 'Service Unavailable';
          this.stats.denied++;
          return decision;
        }

        const decision = asDecision(raw, context);
        context = decision.context;
        if (!decision.allowed) {
          this.stats.denied++;
          return decision;
        }
      }

      this.stats.allowed++;
      return {
        decision: ADMISSION_DECISION.ALLOW,
        allow: true,
        allowed: true,
        context
      };
    } finally {
      this.pending = Math.max(0, this.pending - 1);
    }
  }

  snapshot() {
    return {
      timeoutMs: this.timeoutMs,
      maxPending: this.maxPending,
      pending: this.pending,
      failOpen: this.failOpen,
      policies: this.policies.map(({ name, priority }) => ({ name, priority })),
      stats: { ...this.stats }
    };
  }
}

export default AdmissionController;
