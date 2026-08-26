'use strict';

import { Money } from '../domain/Money.mjs';
import { ChargeBuilder } from './ChargeBuilder.mjs';
import { OperationBuilder } from './OperationBuilder.mjs';
import { RefundBuilder } from './RefundBuilder.mjs';
import { SubscriptionBuilder } from './SubscriptionBuilder.mjs';

/** Immutable provider/request scope. Safe to reuse across concurrent requests. */
export class PaymentScope {
  constructor(manager, state = {}) {
    this.manager = manager;
    this.providerName = String(state.provider || state.providerName || manager.defaultProvider()).toLowerCase();
    this.context = Object.freeze({
      tenantId: state.tenantId ?? state.context?.tenantId ?? null,
      actorId: state.actorId ?? state.context?.actorId ?? null,
      providerAccount: state.providerAccount ?? state.context?.providerAccount ?? null,
      locale: state.locale ?? state.context?.locale ?? null,
      metadata: Object.freeze({ ...(state.context?.metadata || {}) }),
    });
    this.execution = Object.freeze({
      idempotencyKey: state.idempotencyKey || state.execution?.idempotencyKey || null,
      timeoutMs: state.timeoutMs ?? state.execution?.timeoutMs ?? null,
      signal: state.signal || state.execution?.signal || null,
      rawResult: state.rawResult === true || state.execution?.rawResult === true,
      requireIdempotency: state.requireIdempotency ?? state.execution?.requireIdempotency,
      priority: Number(state.priority ?? state.execution?.priority ?? 0),
      queueByDefault: state.queueByDefault === true || state.execution?.queueByDefault === true,
    });
    this.defaults = Object.freeze({
      customerId: state.customerId || null,
      paymentMethodId: state.paymentMethodId || null,
      description: state.description || null,
      metadata: Object.freeze({ ...(state.metadata || {}) }),
    });
    Object.freeze(this);
  }

  using(providerName) { return this.#with({ provider: providerName }); }
  forTenant(tenantId) { return this.#with({ tenantId }); }
  asActor(actorId) { return this.#with({ actorId }); }
  forAccount(providerAccount) { return this.#with({ providerAccount }); }
  withLocale(locale) { return this.#with({ locale }); }
  withIdempotencyKey(idempotencyKey) { return this.#with({ idempotencyKey: String(idempotencyKey) }); }
  withTimeout(timeoutMs) { return this.#with({ timeoutMs: Number(timeoutMs) }); }
  withSignal(signal) { return this.#with({ signal }); }
  requireIdempotency(enabled = true) { return this.#with({ requireIdempotency: enabled === true }); }
  returningRaw(enabled = true) { return this.#with({ rawResult: enabled === true }); }
  normalized() { return this.returningRaw(false); }
  withCustomer(customerId) { return this.#with({ customerId }); }
  withPaymentMethod(paymentMethodId) { return this.#with({ paymentMethodId }); }
  withDescription(description) { return this.#with({ description }); }
  withMetadata(metadata) { return this.#with({ metadata: { ...this.defaults.metadata, ...(metadata || {}) } }); }
  priority(value) { return this.#with({ priority: Number(value) || 0 }); }

  get queued() { return this.#with({ queueByDefault: true }); }
  immediate() { return this.#with({ queueByDefault: false }); }
  raw() { return this.manager.getProvider(this.providerName); }

  charge(value, currencyOrData = undefined, maybeData = {}) {
    const { money, data } = moneyAndData(value, currencyOrData, maybeData);
    return new ChargeBuilder(this, 'payments.create', this.#decorate({ ...data, ...money }), this.execution);
  }

  authorize(value, currencyOrData = undefined, maybeData = {}) {
    const { money, data } = moneyAndData(value, currencyOrData, maybeData);
    return new ChargeBuilder(this, 'payments.authorize', this.#decorate({ ...data, ...money, capture: false }), this.execution);
  }

  refund(paymentId, value = null, currencyOrData = undefined, maybeData = {}) {
    let data = {};
    let money = {};
    if (value != null) {
      const parsed = moneyAndData(value, currencyOrData, maybeData);
      money = parsed.money;
      data = parsed.data;
    } else if (currencyOrData && typeof currencyOrData === 'object') {
      data = currencyOrData;
    }
    return new RefundBuilder(this, 'refunds.create', this.#decorate({ ...data, ...money, paymentId }), this.execution);
  }

  subscription(data = {}) {
    return new SubscriptionBuilder(this, 'subscriptions.create', this.#decorate(data), this.execution);
  }

  operation(operation, data = {}) {
    return new OperationBuilder(this, operation, this.#decorate(data), this.execution);
  }

  // Friendly immediate aliases retained for the previous facade proposal.
  process(data, options = {}) { return this.#run('payments.create', this.#decorate(data), { ...options, rawResult: options.normalized === true ? false : true }); }
  invoice(data, options = {}) { return this.#run('invoices.create', this.#decorate(data), { ...options, rawResult: options.normalized === true ? false : true }); }
  customer(data, options = {}) { return this.#run('customers.create', this.#decorate(data), { ...options, rawResult: options.normalized === true ? false : true }); }

  capture(paymentId, value = null, currencyOrData = undefined, maybeData = {}) {
    const payload = { paymentId };
    if (value != null) {
      const parsed = moneyAndData(value, currencyOrData, maybeData);
      Object.assign(payload, parsed.money, parsed.data);
    }
    return this.#run('payments.capture', this.#decorate(payload));
  }
  cancel(paymentId, data = {}, options = {}) { return this.#run('payments.cancel', { ...data, paymentId }, options); }
  retrieve(paymentId, options = {}) { return this.#run('payments.retrieve', { paymentId }, options); }
  createCustomer(data = {}, options = {}) { return this.#run('customers.create', this.#decorate(data), options); }
  createInvoice(data = {}, options = {}) { return this.#run('invoices.create', this.#decorate(data), options); }
  createSubscription(data = {}, options = {}) { return this.#run('subscriptions.create', this.#decorate(data), options); }
  cancelSubscription(subscriptionId, options = {}) { return this.#run('subscriptions.cancel', { subscriptionId }, options); }
  updateDispute(disputeId, data = {}, options = {}) { return this.#run('disputes.update', { ...data, disputeId }, options); }

  #run(operation, data, options = {}) {
    const execution = {
      ...this.execution,
      ...options,
      context: { ...this.context, ...(options.context || {}) },
      tenantId: options.tenantId ?? this.context.tenantId,
      actorId: options.actorId ?? this.context.actorId,
    };
    if (execution.queueByDefault === true) return this.manager.queueOperation(operation, this.providerName, data, execution);
    return this.manager.execute(operation, this.providerName, data, execution);
  }

  #decorate(data = {}) {
    return {
      ...data,
      ...(this.defaults.customerId && data.customer == null && data.customerId == null
        ? { customer: this.defaults.customerId }
        : {}),
      ...(this.defaults.paymentMethodId && data.payment_method == null && data.paymentMethodId == null && data.source == null
        ? { payment_method: this.defaults.paymentMethodId }
        : {}),
      ...(this.defaults.description && data.description == null ? { description: this.defaults.description } : {}),
      ...((Object.keys(this.defaults.metadata).length || data.metadata)
        ? { metadata: { ...this.defaults.metadata, ...(data.metadata || {}) } }
        : {}),
    };
  }

  #with(changes) {
    return new PaymentScope(this.manager, {
      provider: this.providerName,
      ...this.context,
      ...this.execution,
      ...this.defaults,
      ...changes,
    });
  }
}

function moneyAndData(value, currencyOrData, maybeData) {
  let currency;
  let data;
  if (typeof currencyOrData === 'string') {
    currency = currencyOrData;
    data = maybeData || {};
  } else {
    data = currencyOrData && typeof currencyOrData === 'object' ? currencyOrData : (maybeData || {});
    currency = data.currency;
  }
  const money = value instanceof Money ? value : Money.from(value, currency);
  return {
    money: { amount: money.toMinorNumber(), currency: money.currency },
    data,
  };
}

export default PaymentScope;
