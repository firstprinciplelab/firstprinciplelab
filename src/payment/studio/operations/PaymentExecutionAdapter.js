'use strict';

import { assertNoRawCardData, callFirst } from '../support/index.js';
import { PaymentOperationUnsupportedError } from '../errors/PaymentStudioError.js';

const ALIASES = Object.freeze({
  charge: ['charge', 'createCharge', 'pay'],
  authorize: ['authorize', 'createAuthorization'],
  capture: ['capture', 'capturePayment', 'captureAuthorization'],
  refund: ['refund', 'createRefund'],
  void: ['void', 'cancel', 'cancelAuthorization'],
  retry: ['retry', 'retryOperation'],
  subscribe: ['subscribe', 'createSubscription'],
  cancel_subscription: ['cancelSubscription', 'unsubscribe'],
});

export class PaymentExecutionAdapter {
  constructor(options = {}) { this.manager = options.manager || null; }
  setManager(manager) { this.manager = manager; return this; }

  async execute(operation, payload = {}, options = {}) {
    const manager = options.manager || this.manager;
    if (!manager) throw new PaymentOperationUnsupportedError(operation, { details: { cause: 'payment manager unavailable' } });
    assertNoRawCardData(payload, options.limits || {});
    const normalized = String(operation || '').trim().toLowerCase();
    const provider = options.provider || payload.provider || null;
    const scope = provider && typeof manager.using === 'function' ? manager.using(provider) : manager;
    const executionOptions = { ...options, provider, idempotencyKey: options.idempotencyKey || payload.idempotencyKey || payload.idempotency_key };

    if (typeof manager.execute === 'function') return await manager.execute(normalized, payload, executionOptions);
    if (scope !== manager && typeof scope.execute === 'function') return await scope.execute(normalized, payload, executionOptions);

    for (const method of ALIASES[normalized] || [normalized]) {
      if (typeof scope?.[method] === 'function') return await scope[method](payload, executionOptions);
      if (typeof manager?.[method] === 'function') return await manager[method](payload, executionOptions);
    }

    const result = await callFirst([scope, manager], ['operation', 'perform', 'dispatch'], [normalized, payload, executionOptions], Symbol.for('missing'));
    if (result !== Symbol.for('missing')) return result;
    throw new PaymentOperationUnsupportedError(normalized, { details: { provider, candidates: ALIASES[normalized] || [normalized] } });
  }
}

export default PaymentExecutionAdapter;
