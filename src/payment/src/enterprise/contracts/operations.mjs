'use strict';

export const PaymentOperation = Object.freeze({
  CREATE_PAYMENT: 'payments.create',
  AUTHORIZE_PAYMENT: 'payments.authorize',
  CAPTURE_PAYMENT: 'payments.capture',
  CANCEL_PAYMENT: 'payments.cancel',
  RETRIEVE_PAYMENT: 'payments.retrieve',
  CREATE_CUSTOMER: 'customers.create',
  CREATE_INVOICE: 'invoices.create',
  CREATE_SUBSCRIPTION: 'subscriptions.create',
  CANCEL_SUBSCRIPTION: 'subscriptions.cancel',
  CREATE_REFUND: 'refunds.create',
  UPDATE_DISPUTE: 'disputes.update',
});

const ALIASES = Object.freeze({
  'payment.charge': PaymentOperation.CREATE_PAYMENT,
  'payment.create': PaymentOperation.CREATE_PAYMENT,
  'payments.charge': PaymentOperation.CREATE_PAYMENT,
  'payment.authorize': PaymentOperation.AUTHORIZE_PAYMENT,
  'payment.capture': PaymentOperation.CAPTURE_PAYMENT,
  'payment.cancel': PaymentOperation.CANCEL_PAYMENT,
  'payment.retrieve': PaymentOperation.RETRIEVE_PAYMENT,
  'customer.create': PaymentOperation.CREATE_CUSTOMER,
  'invoice.create': PaymentOperation.CREATE_INVOICE,
  'subscription.create': PaymentOperation.CREATE_SUBSCRIPTION,
  'subscription.cancel': PaymentOperation.CANCEL_SUBSCRIPTION,
  'refund.create': PaymentOperation.CREATE_REFUND,
  'dispute.update': PaymentOperation.UPDATE_DISPUTE,
});

export const PAYMENT_OPERATION_METHODS = Object.freeze({
  [PaymentOperation.CREATE_PAYMENT]: 'processPayment',
  [PaymentOperation.AUTHORIZE_PAYMENT]: 'authorizePayment',
  [PaymentOperation.CAPTURE_PAYMENT]: 'capturePayment',
  [PaymentOperation.CANCEL_PAYMENT]: 'cancelPayment',
  [PaymentOperation.RETRIEVE_PAYMENT]: 'retrievePayment',
  [PaymentOperation.CREATE_CUSTOMER]: 'createCustomer',
  [PaymentOperation.CREATE_INVOICE]: 'createInvoice',
  [PaymentOperation.CREATE_SUBSCRIPTION]: 'createSubscription',
  [PaymentOperation.CANCEL_SUBSCRIPTION]: 'cancelSubscription',
  [PaymentOperation.CREATE_REFUND]: 'refundPayment',
  [PaymentOperation.UPDATE_DISPUTE]: 'handleDispute',
});

export const PAYMENT_WRITE_OPERATIONS = Object.freeze(new Set([
  PaymentOperation.CREATE_PAYMENT,
  PaymentOperation.AUTHORIZE_PAYMENT,
  PaymentOperation.CAPTURE_PAYMENT,
  PaymentOperation.CANCEL_PAYMENT,
  PaymentOperation.CREATE_CUSTOMER,
  PaymentOperation.CREATE_INVOICE,
  PaymentOperation.CREATE_SUBSCRIPTION,
  PaymentOperation.CANCEL_SUBSCRIPTION,
  PaymentOperation.CREATE_REFUND,
  PaymentOperation.UPDATE_DISPUTE,
]));

export function canonicalPaymentOperation(operation) {
  const value = String(operation || '').trim().toLowerCase();
  return ALIASES[value] || value;
}

export function paymentOperationMethod(operation) {
  return PAYMENT_OPERATION_METHODS[canonicalPaymentOperation(operation)] || null;
}

export function isPaymentWriteOperation(operation) {
  return PAYMENT_WRITE_OPERATIONS.has(canonicalPaymentOperation(operation));
}

export function paymentOperationAliases() {
  return { ...ALIASES };
}
