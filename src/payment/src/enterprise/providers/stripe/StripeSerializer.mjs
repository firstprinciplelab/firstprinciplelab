'use strict';

import { Money } from '../../domain/Money.mjs';
import { encodeStripeForm } from './form.mjs';

export function normalizeStripePayload(input) {
  if (input instanceof Money) return { amount: input.toMinorNumber(), currency: input.currency.toLowerCase() };
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
  const output = Object.create(null);
  for (const [key, value] of Object.entries(input)) {
    if (value instanceof Money) {
      output[key] = value.toMinorNumber();
      if (!output.currency) output.currency = value.currency.toLowerCase();
    } else if (key === 'currency' && value != null) {
      output[key] = String(value).toLowerCase();
    } else if (key === 'paymentMethodId') {
      output.payment_method = value;
    } else if (key === 'customerId') {
      output.customer = value;
    } else if (key === 'chargeId' || key === 'paymentId' || key === 'subscriptionId' || key === 'disputeId') {
      output[key] = value;
    } else {
      output[key] = value;
    }
  }
  return output;
}

export function stripeFormEncode(input) {
  return encodeStripeForm(normalizeStripePayload(input));
}

export default stripeFormEncode;
