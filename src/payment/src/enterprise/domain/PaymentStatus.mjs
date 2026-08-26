'use strict';

import { PaymentStateConflictError } from '../errors/PaymentError.mjs';

export const PaymentStatus = Object.freeze({
  CREATED: 'created',
  REQUIRES_ACTION: 'requires_action',
  AUTHORIZED: 'authorized',
  CAPTURED: 'captured',
  PARTIALLY_REFUNDED: 'partially_refunded',
  REFUNDED: 'refunded',
  CANCELLED: 'cancelled',
  FAILED: 'failed',
});

const TRANSITIONS = Object.freeze({
  created: new Set(['requires_action', 'authorized', 'captured', 'failed', 'cancelled']),
  requires_action: new Set(['authorized', 'captured', 'failed', 'cancelled']),
  authorized: new Set(['captured', 'cancelled', 'failed']),
  captured: new Set(['partially_refunded', 'refunded']),
  partially_refunded: new Set(['partially_refunded', 'refunded']),
  refunded: new Set(),
  cancelled: new Set(),
  failed: new Set(),
});

export function assertPaymentTransition(from, to) {
  if (from === to) return true;
  if (!TRANSITIONS[from]?.has(to)) {
    throw new PaymentStateConflictError(`Payment cannot transition from [${from}] to [${to}].`, {
      details: { from, to },
    });
  }
  return true;
}
