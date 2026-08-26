'use strict';

import { assertNoRawCardData, clone, normalizeCurrency, normalizeMinorAmount, sha256, stableStringify } from '../support/index.js';
import { PaymentDefinitionInvalidError } from '../errors/PaymentStudioError.js';

export class PaymentEnvelope {
  constructor(input = {}) {
    assertNoRawCardData(input);
    const money = input.money || {};
    this.schemaVersion = 1;
    this.definition = String(input.definition || input.name || '').trim();
    this.operation = String(input.operation || 'charge').trim().toLowerCase();
    this.amount = normalizeMinorAmount(money.amount ?? input.amount ?? 0, { allowNegative: false });
    this.currency = normalizeCurrency(money.currency ?? input.currency ?? 'USD');
    this.provider = input.provider == null ? null : String(input.provider).trim().toLowerCase();
    this.tenantId = input.tenantId == null ? null : String(input.tenantId);
    this.customer = freezeSafe(input.customer || null);
    this.metadata = freezeSafe(input.metadata || {});
    this.payload = freezeSafe(input.payload || {});
    this.idempotencyKey = input.idempotencyKey == null ? null : String(input.idempotencyKey);
    this.receipt = freezeSafe(input.receipt || null);
    this.policy = freezeSafe(input.policy || null);
    this.tags = Object.freeze((input.tags || []).map(String));
    this.expiresAt = input.expiresAt ? new Date(input.expiresAt).toISOString() : null;
    this.context = freezeSafe(input.context || {});
    if (!this.definition) throw new PaymentDefinitionInvalidError('Payment envelope requires a definition name.');
    if (!/^[a-z][a-z0-9._:-]{1,63}$/i.test(this.operation)) throw new PaymentDefinitionInvalidError(`Invalid payment operation [${this.operation}].`);
    if (this.expiresAt && !Number.isFinite(Date.parse(this.expiresAt))) throw new PaymentDefinitionInvalidError('Payment expiration is invalid.');
    stableStringify(this);
    Object.freeze(this);
  }
  static create(value) { return value instanceof PaymentEnvelope ? value : new PaymentEnvelope(value); }
  toExecutionInput() { return { ...clone(this.payload), amount: this.amount, currency: this.currency, customer: clone(this.customer), metadata: clone(this.metadata) }; }
  toExecutionOptions(extra = {}) { return { ...extra, provider: extra.provider || this.provider, tenantId: extra.tenantId || this.tenantId, idempotencyKey: extra.idempotencyKey || this.idempotencyKey, tags: this.tags, context: clone(this.context) }; }
  toJSON(options = {}) {
    const output = {
      schemaVersion: this.schemaVersion,
      definition: this.definition,
      operation: this.operation,
      amount: this.amount,
      currency: this.currency,
      provider: this.provider,
      tenantId: this.tenantId,
      customer: clone(this.customer),
      metadata: clone(this.metadata),
      payload: clone(this.payload),
      hasIdempotencyKey: Boolean(this.idempotencyKey),
      idempotencyKeyHash: this.idempotencyKey ? sha256(this.idempotencyKey) : null,
      receipt: clone(this.receipt),
      policy: clone(this.policy),
      tags: [...this.tags],
      expiresAt: this.expiresAt,
      context: clone(this.context),
    };
    if (options.includeSensitive === true) output.idempotencyKey = this.idempotencyKey;
    return output;
  }
}
function freezeSafe(value) { const cloned = clone(value, { circular: 'throw' }); if (cloned && typeof cloned === 'object') deepFreeze(cloned); return cloned; }
function deepFreeze(value) { Object.freeze(value); for (const item of Object.values(value)) if (item && typeof item === 'object' && !Object.isFrozen(item)) deepFreeze(item); }
export default PaymentEnvelope;
