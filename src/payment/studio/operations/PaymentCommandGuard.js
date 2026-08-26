'use strict';

import {
  PaymentMutationDeniedError,
  PaymentOperationDeniedError,
} from '../errors/PaymentStudioError.js';
import {
  assertNoRawCardData,
  clone,
  csv,
  normalizeCurrency,
  normalizeMinorAmount,
  parseBool,
  redact,
  safeResolve,
  sha256,
  stableStringify,
} from '../support/index.js';

export class PaymentCommandGuard {
  constructor(options = {}) {
    this.app = options.app || null;
    this.environment = String(
      options.environment || process.env.PAYMENT_ENVIRONMENT || process.env.APP_ENV || 'sandbox',
    ).toLowerCase();
    this.mutationsEnabled = parseBool(
      options.mutationsEnabled ?? process.env.PAYMENT_CLI_MUTATIONS,
      false,
    );
    this.liveEnabled = parseBool(options.liveEnabled ?? process.env.PAYMENT_CLI_LIVE, false);
    this.allowedOperations = new Set(csv(
      options.allowedOperations ?? process.env.PAYMENT_CLI_ALLOWED_OPERATIONS,
    ).map((value) => value.toLowerCase()));
    this.allowedProviders = new Set(csv(
      options.allowedProviders ?? process.env.PAYMENT_CLI_ALLOWED_PROVIDERS,
    ).map((value) => value.toLowerCase()));
    this.allowedEnvironments = new Set(csv(
      options.allowedEnvironments ?? process.env.PAYMENT_CLI_ALLOWED_ENVIRONMENTS,
      ['sandbox', 'test', 'development'],
    ).map((value) => value.toLowerCase()));
    this.requireReason = options.requireReason !== false;
    this.requireIdempotency = options.requireIdempotency !== false;
    this.requireApproval = parseBool(
      options.requireApproval ?? process.env.PAYMENT_CLI_REQUIRE_APPROVAL,
      this.environment === 'production',
    );
    this.requireDistributedLock = parseBool(
      options.requireDistributedLock ?? process.env.PAYMENT_CLI_REQUIRE_DISTRIBUTED_LOCK,
      this.environment === 'production',
    );
    this.requireAudit = parseBool(
      options.requireAudit ?? process.env.PAYMENT_CLI_REQUIRE_AUDIT,
      true,
    );
    this.maximumAmount = Number(
      options.maximumAmount ?? process.env.PAYMENT_CLI_MAX_AMOUNT_MINOR ?? Number.MAX_SAFE_INTEGER,
    );
    this.lockTtlMs = Number(options.lockTtlMs || process.env.PAYMENT_CLI_LOCK_TTL_MS || 60_000);
    this.approvals = options.approvals || null;
    // Resolve financial audit and lock services lazily. Payment Studio is bound
    // during provider registration, before PaymentManager dependencies are ready.
    // Eager resolution here would accidentally construct the financial runtime.
    this.audit = options.audit || null;
    this.locks = options.locks || null;
    this.localLocks = options.localLocks || new Map();
  }

  plan(operation, input = {}, options = {}) {
    assertNoRawCardData(input);
    const name = String(operation || '').trim().toLowerCase();
    const amountAllowed = ['charge', 'authorize', 'capture', 'refund'].includes(name);
    const amount = amountAllowed && input.amount != null
      ? normalizeMinorAmount(input.amount, { maximum: this.maximumAmount })
      : null;
    const currency = amount == null && !input.currency
      ? null
      : normalizeCurrency(input.currency || 'USD');
    const provider = String(options.provider || input.provider || '').trim().toLowerCase() || null;
    const transactionId = input.transactionId
      || input.paymentId
      || input.providerReference
      || options.transactionId
      || null;
    const idempotencyKey = options.idempotencyKey || input.idempotencyKey || null;
    const approvalPayload = {
      schemaVersion: 1,
      operation: name,
      amount,
      currency,
      provider,
      transactionId: transactionId ? String(transactionId) : null,
      tenantId: options.tenantId || input.tenantId || null,
      reason: options.reason || input.reason || null,
      idempotencyKeyHash: idempotencyKey ? sha256(String(idempotencyKey)) : null,
      environment: this.environment,
    };
    return Object.freeze({
      ...approvalPayload,
      mutation: true,
      liveRequested: options.live === true,
      hasIdempotencyKey: Boolean(idempotencyKey),
      requestedAt: new Date().toISOString(),
      actor: redact(clone(options.actor || null)),
      digest: sha256(stableStringify(approvalPayload)),
    });
  }

  async authorize(plan, options = {}) {
    const errors = [];
    const audit = this.auditSink();
    const locks = this.lockManager();
    if (!this.mutationsEnabled) errors.push('PAYMENT_CLI_MUTATIONS=false');
    if (options.live !== true || plan.liveRequested !== true) errors.push('--live is required');
    if (!this.liveEnabled) errors.push('PAYMENT_CLI_LIVE=false');
    if (!this.allowedEnvironments.has(this.environment)) {
      errors.push(`environment [${this.environment}] is not allowed`);
    }
    if (!this.allowedOperations.size) errors.push('PAYMENT_CLI_ALLOWED_OPERATIONS is empty');
    else if (!this.allowedOperations.has(plan.operation)) {
      errors.push(`operation [${plan.operation}] is not allowlisted`);
    }
    if (!plan.provider) errors.push('an explicit provider is required');
    if (!this.allowedProviders.size) errors.push('PAYMENT_CLI_ALLOWED_PROVIDERS is empty');
    else if (!this.allowedProviders.has(plan.provider)) {
      errors.push(`provider [${plan.provider}] is not allowlisted`);
    }
    if (this.requireReason && !plan.reason) errors.push('an explicit reason is required');
    if (this.requireIdempotency && !plan.hasIdempotencyKey) {
      errors.push('an explicit idempotency key is required');
    }
    if (this.requireAudit && !supportsAudit(audit)) {
      errors.push('a durable payment audit sink is required');
    }
    if (this.requireDistributedLock && !hasLockManager(locks)) {
      errors.push('a distributed payment command lock is required');
    }

    if (errors.length) {
      throw new PaymentMutationDeniedError(`Payment mutation denied: ${errors.join('; ')}.`, {
        details: {
          operation: plan.operation,
          provider: plan.provider,
          environment: this.environment,
          errors,
        },
      });
    }

    let approval = null;
    if (this.requireApproval) {
      if (!options.approvalId) {
        throw new PaymentMutationDeniedError('Payment mutation requires an approved operation ID.', {
          code: 'PAYMENT_APPROVAL_REQUIRED',
        });
      }
      if (!this.approvals?.verify || !this.approvals?.claim) {
        throw new PaymentMutationDeniedError('Payment approval service is unavailable.', {
          code: 'PAYMENT_APPROVAL_SERVICE_UNAVAILABLE',
        });
      }
      // Verify before lock acquisition, but consume only after the operation
      // lock is held. This avoids burning a one-time approval on contention.
      approval = await this.approvals.verify(options.approvalId, plan);
    }
    return { ok: true, plan, approval };
  }

  async execute(plan, callback, options = {}) {
    const authorization = await this.authorize(plan, options);
    const lockKey = `payment:cli:${plan.tenantId || 'global'}:${plan.operation}:${plan.transactionId || plan.idempotencyKeyHash || plan.digest}`;
    return await this.withLock(lockKey, async () => {
      if (this.requireApproval) {
        authorization.approval = await this.approvals.claim(
          options.approvalId,
          plan,
          { actor: options.actor },
        );
      }
      await this.record('payment:cli:mutation-started', plan, { ...options, critical: true });
      try {
        const result = await callback();
        await this.record('payment:cli:mutation-completed', {
          ...plan,
          result: summarizeResult(result),
        }, options);
        return result;
      } catch (error) {
        await this.record('payment:cli:mutation-failed', {
          ...plan,
          error: { name: error.name, code: error.code, message: error.message },
        }, options);
        throw error;
      }
    });
  }

  async withLock(key, callback) {
    const manager = this.lockManager();
    let lease = null;
    try {
      if (typeof manager?.lock === 'function') {
        lease = manager.lock(key, this.lockTtlMs, { autoRenew: true });
        if (typeof lease?.acquire === 'function') {
          const acquired = await lease.acquire({ waitMs: 0 });
          if (!acquired) throw locked(key);
        }
        if (this.requireDistributedLock && !isDistributedLock(lease, manager)) {
          throw new PaymentOperationDeniedError('The configured command lock is not verifiably distributed.', {
            code: 'PAYMENT_DISTRIBUTED_LOCK_REQUIRED',
            details: { key, lock: lease?.constructor?.name || manager?.constructor?.name || null },
          });
        }
        return await callback();
      }
      if (typeof manager?.add === 'function') {
        if (this.requireDistributedLock && !isDistributedManager(manager)) {
          throw new PaymentOperationDeniedError(
            'The configured cache add() lock is not verifiably distributed.',
            {
              code: 'PAYMENT_DISTRIBUTED_LOCK_REQUIRED',
              details: { key, lock: manager?.constructor?.name || null },
            },
          );
        }
        const acquired = await manager.add(key, process.pid, this.lockTtlMs);
        if (!acquired) throw locked(key);
        try {
          return await callback();
        } finally {
          await manager.forget?.(key);
        }
      }
      if (this.requireDistributedLock) {
        throw new PaymentOperationDeniedError(
          'A distributed payment command lock is required but unavailable.',
          { code: 'PAYMENT_DISTRIBUTED_LOCK_REQUIRED' },
        );
      }
      if (this.localLocks.has(key)) throw locked(key);
      this.localLocks.set(key, Date.now() + this.lockTtlMs);
      try {
        return await callback();
      } finally {
        this.localLocks.delete(key);
      }
    } finally {
      if (lease?.release) {
        try { await lease.release(); } catch {}
      }
    }
  }

  async record(event, payload, options = {}) {
    const audit = this.auditSink();
    try {
      if (typeof audit?.record === 'function') {
        return await audit.record(event, redact(payload), {
          actor: options.actor,
          source: 'console',
        });
      }
      if (typeof audit?.write === 'function') {
        return await audit.write({ event, ...redact(payload) });
      }
      if (options.critical === true || this.requireAudit) {
        throw new PaymentOperationDeniedError('Payment audit sink is unavailable.', {
          code: 'PAYMENT_AUDIT_REQUIRED',
        });
      }
    } catch (error) {
      if (options.critical === true) throw error;
    }
    return null;
  }

  auditSink() {
    if (!this.audit) this.audit = safeResolve(this.app, 'payment.audit');
    return this.audit;
  }

  lockManager() {
    if (!this.locks) {
      this.locks = safeResolve(this.app, 'payment.command.lock')
        || safeResolve(this.app, 'cache');
    }
    return this.locks;
  }
}

function locked(key) {
  return new PaymentOperationDeniedError('Another payment operation holds the command lock.', {
    code: 'PAYMENT_COMMAND_LOCKED',
    details: { key },
  });
}

function supportsAudit(audit) {
  return typeof audit?.record === 'function' || typeof audit?.write === 'function';
}

function hasLockManager(manager) {
  return typeof manager?.lock === 'function' || typeof manager?.add === 'function';
}

function isDistributedManager(manager) {
  if (manager?.distributed === true) return true;
  const identity = String(manager?.constructor?.name || '');
  return /redis|distributed|cluster/i.test(identity);
}

function isDistributedLock(lease, manager) {
  if (lease?.distributed === true || isDistributedManager(manager)) return true;
  const identity = `${lease?.constructor?.name || ''} ${manager?.constructor?.name || ''}`;
  return /redis|distributed|cluster/i.test(identity) || lease?.fencingToken != null;
}

function summarizeResult(result) {
  return result && typeof result === 'object'
    ? {
        id: result.id || result.transactionId || null,
        status: result.status || null,
        provider: result.provider || null,
      }
    : { status: String(result) };
}

export default PaymentCommandGuard;
