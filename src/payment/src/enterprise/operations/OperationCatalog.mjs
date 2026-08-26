'use strict';

const DEFINITIONS = Object.freeze({
  'payments.create': define('payments.create', true, 'payment', 'payment:created', ['processPayment', 'createPayment', 'charge']),
  'payments.authorize': define('payments.authorize', true, 'payment', 'payment:authorized', ['authorizePayment', 'authorize']),
  'payments.capture': define('payments.capture', true, 'generic', 'payment:captured', ['capturePayment', 'capture']),
  'payments.cancel': define('payments.cancel', true, 'generic', 'payment:cancelled', ['cancelPayment', 'cancel']),
  'payments.retrieve': define('payments.retrieve', false, null, 'payment:retrieved', ['retrievePayment', 'getPayment']),
  'customers.create': define('customers.create', true, 'customer', 'payment:customer:created', ['createCustomer', 'billCustomer']),
  'customers.retrieve': define('customers.retrieve', false, null, 'payment:customer:retrieved', ['retrieveCustomer', 'getCustomer']),
  'invoices.create': define('invoices.create', true, 'generic', 'payment:invoice:created', ['createInvoice']),
  'invoices.retrieve': define('invoices.retrieve', false, null, 'payment:invoice:retrieved', ['retrieveInvoice', 'getInvoice']),
  'subscriptions.create': define('subscriptions.create', true, 'generic', 'payment:subscription:created', ['createSubscription']),
  'subscriptions.cancel': define('subscriptions.cancel', true, 'generic', 'payment:subscription:cancelled', ['cancelSubscription']),
  'subscriptions.retrieve': define('subscriptions.retrieve', false, null, 'payment:subscription:retrieved', ['retrieveSubscription', 'getSubscription']),
  'refunds.create': define('refunds.create', true, 'generic', 'payment:refunded', ['refundPayment', 'createRefund']),
  'refunds.retrieve': define('refunds.retrieve', false, null, 'payment:refund:retrieved', ['retrieveRefund', 'getRefund']),
  'disputes.retrieve': define('disputes.retrieve', false, null, 'payment:dispute:retrieved', ['retrieveDispute', 'getDispute']),
  'disputes.update': define('disputes.update', true, 'generic', 'payment:dispute:updated', ['handleDispute', 'updateDispute']),
  'payouts.retrieve': define('payouts.retrieve', false, null, 'payment:payout:retrieved', ['retrievePayout', 'getPayout']),
  'webhooks.verify': define('webhooks.verify', false, null, 'payment:webhook:verified', ['verifyWebhook']),
});

const ALIASES = Object.freeze({
  'payment.charge': 'payments.create',
  'payment.create': 'payments.create',
  'payments.charge': 'payments.create',
  'charge.create': 'payments.create',
  'payment.authorize': 'payments.authorize',
  'payment.capture': 'payments.capture',
  'payment.cancel': 'payments.cancel',
  'payment.retrieve': 'payments.retrieve',
  'customer.create': 'customers.create',
  'customer.retrieve': 'customers.retrieve',
  'invoice.create': 'invoices.create',
  'invoice.retrieve': 'invoices.retrieve',
  'subscription.create': 'subscriptions.create',
  'subscription.cancel': 'subscriptions.cancel',
  'subscription.retrieve': 'subscriptions.retrieve',
  'refund.create': 'refunds.create',
  'refund.retrieve': 'refunds.retrieve',
  'dispute.retrieve': 'disputes.retrieve',
  'dispute.update': 'disputes.update',
  processPayment: 'payments.create',
  createInvoice: 'invoices.create',
  billCustomer: 'customers.create',
  createSubscription: 'subscriptions.create',
  cancelSubscription: 'subscriptions.cancel',
  refundPayment: 'refunds.create',
  handleDispute: 'disputes.update',
  authorizePayment: 'payments.authorize',
  capturePayment: 'payments.capture',
  cancelPayment: 'payments.cancel',
  retrievePayment: 'payments.retrieve',
});

function define(capability, write, validator, event, methods) {
  return Object.freeze({ capability, write, validator, event, methods: Object.freeze(methods.slice()) });
}

export function canonicalOperation(operation) {
  const input = String(operation || '').trim();
  return ALIASES[input] || ALIASES[input.toLowerCase()] || input.toLowerCase();
}

export function operationDescriptor(operation) {
  const canonical = canonicalOperation(operation);
  const descriptor = DEFINITIONS[canonical];
  if (!descriptor) return null;
  return Object.freeze({ canonical, ...descriptor, method: descriptor.methods[0], fallbackMethod: descriptor.methods[1] || null });
}

export const operationDefinition = operationDescriptor;
export function operationMethods(operation) { return operationDescriptor(operation)?.methods || []; }
export function isWriteOperation(operation) { return operationDescriptor(operation)?.write === true; }
export function knownOperations() { return Object.keys(DEFINITIONS); }
export const PAYMENT_OPERATION_DEFINITIONS = DEFINITIONS;
export const PAYMENT_OPERATION_ALIASES = ALIASES;
