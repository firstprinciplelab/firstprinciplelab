'use strict';

import { ProviderCapabilityError } from '../errors/PaymentError.mjs';
import {
  canonicalPaymentOperation,
  paymentOperationMethod,
} from './operations.mjs';

export class PaymentProvider {
  constructor(options = {}) {
    this.name = String(options.name || this.constructor.providerName || this.constructor.name).toLowerCase();
    this.version = options.version || this.constructor.providerVersion || '1';
    this.capabilities = new Set(
      Array.from(options.capabilities || this.constructor.capabilities || [], canonicalPaymentOperation),
    );
    this.options = options;
  }

  supports(capability) {
    return this.capabilities.has(canonicalPaymentOperation(capability));
  }

  assertCapability(capability) {
    const canonical = canonicalPaymentOperation(capability);
    if (!this.supports(canonical)) throw new ProviderCapabilityError(this.name, canonical);
    return canonical;
  }

  async execute(operation, payload, context = {}) {
    const canonical = this.assertCapability(operation);
    const method = paymentOperationMethod(canonical);
    if (!method || typeof this[method] !== 'function') {
      throw new ProviderCapabilityError(this.name, canonical, {
        details: { reason: 'provider_method_missing', method },
      });
    }

    let args = [payload, context];
    if (canonical === 'subscriptions.cancel') {
      args = [payload?.subscriptionId || payload?.id || payload, context];
    } else if (canonical === 'payments.retrieve') {
      args = [payload?.paymentId || payload?.id || payload, context];
    }

    const value = await this[method](...args);
    if (value && typeof value === 'object' && ('raw' in value || 'response' in value)) {
      return { raw: value.raw ?? value, response: value.response ?? null };
    }
    return { raw: value, response: null };
  }

  normalize(raw, operation) {
    return {
      id: raw?.id || null,
      status: raw?.status || null,
      providerRequestId: raw?.request_id || raw?.requestId || null,
      operation: canonicalPaymentOperation(operation),
    };
  }

  async health() {
    return {
      ok: true,
      provider: this.name,
      status: 'unknown',
      capabilities: Array.from(this.capabilities),
    };
  }

  async close() {}
}

export { canonicalPaymentOperation, paymentOperationMethod } from './operations.mjs';
export default PaymentProvider;
