'use strict';

import { PaymentOperationDeniedError } from '../errors/PaymentStudioError.js';
import {
  assertNoRawCardData,
  normalizeCurrency,
  normalizeMinorAmount,
} from '../support/index.js';

export class PaymentOperationValidator {
  constructor(options = {}) {
    this.allowedOperations = new Set(options.allowedOperations || [
      'charge', 'authorize', 'capture', 'refund', 'void', 'retry', 'setup', 'subscribe', 'cancel_subscription',
    ]);
    this.maximumAmount = options.maximumAmount ?? Number.MAX_SAFE_INTEGER;
  }

  validate(operation, input = {}, options = {}) {
    assertNoRawCardData(input);
    const name = String(operation || '').trim().toLowerCase();
    const errors = [];
    if (!this.allowedOperations.has(name) && options.allowCustom !== true) {
      errors.push({ code: 'PAYMENT_OPERATION_UNSUPPORTED', field: 'operation', message: `Operation [${name}] is not allowed.` });
    }

    let amount = null;
    let currency = null;
    const amountRequired = ['charge', 'authorize'].includes(name);
    const amountAllowed = ['charge', 'authorize', 'refund', 'capture'].includes(name);
    if (amountRequired || (amountAllowed && input.amount != null)) {
      try {
        amount = normalizeMinorAmount(input.amount, { maximum: this.maximumAmount });
        if (amount === 0 && amountRequired) throw new TypeError('Amount must be greater than zero.');
      } catch (error) {
        errors.push({ code: 'PAYMENT_AMOUNT_INVALID', field: 'amount', message: error.message });
      }
      try {
        currency = normalizeCurrency(input.currency);
      } catch (error) {
        errors.push({ code: 'PAYMENT_CURRENCY_INVALID', field: 'currency', message: error.message });
      }
    }

    if (['refund', 'capture', 'void', 'retry'].includes(name)
      && !input.transactionId
      && !input.paymentId
      && !input.providerReference) {
      errors.push({
        code: 'PAYMENT_TRANSACTION_REQUIRED',
        field: 'transactionId',
        message: `${name} requires a transaction identifier.`,
      });
    }

    const result = { ok: errors.length === 0, operation: name, amount, currency, errors };
    if (!result.ok && options.throw !== false) {
      throw new PaymentOperationDeniedError('Payment operation validation failed.', {
        code: 'PAYMENT_OPERATION_VALIDATION_FAILED',
        details: result,
      });
    }
    return result;
  }
}

export default PaymentOperationValidator;
