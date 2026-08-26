'use strict';

import { PaymentValidationError } from '../errors/PaymentError.mjs';
import { canonicalPaymentOperation, PaymentOperation } from '../contracts/operations.mjs';
import { cloneValue, stableSerialize } from '../support/stable.mjs';

const RAW_CARD_KEYS = new Set([
  'cardnumber', 'pan', 'primaryaccountnumber', 'cvc', 'cvv', 'securitycode',
  'track1', 'track2', 'magneticstripe',
]);
const AMOUNT_OPERATIONS = new Set([
  PaymentOperation.CREATE_PAYMENT,
  PaymentOperation.AUTHORIZE_PAYMENT,
]);
const OPTIONAL_AMOUNT_OPERATIONS = new Set([
  PaymentOperation.CAPTURE_PAYMENT,
  PaymentOperation.CREATE_REFUND,
]);

export class PaymentValidator {
  constructor(options = {}) {
    this.rejectRawCardData = options.rejectRawCardData !== false;
    this.maxDepth = Number.isInteger(options.maxDepth) ? options.maxDepth : 24;
    this.maxKeys = Number.isInteger(options.maxKeys) ? options.maxKeys : 4_096;
    this.maxInputBytes = Number.isInteger(options.maxInputBytes) ? options.maxInputBytes : 2 * 1024 * 1024;
    this.maxMetadataKeys = Number.isInteger(options.maxMetadataKeys) ? options.maxMetadataKeys : 50;
    this.maxMetadataValueBytes = Number.isInteger(options.maxMetadataValueBytes) ? options.maxMetadataValueBytes : 500;
  }

  validate(operation, input, options = {}) {
    const canonical = canonicalPaymentOperation(operation);
    const issues = [];
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new PaymentValidationError('Payment operation data must be an object.', {
        issues: [{ path: '$', code: 'invalid_type', expected: 'object' }],
      });
    }

    const value = cloneValue(input);
    let bytes = 0;
    try { bytes = Buffer.byteLength(stableSerialize(value)); }
    catch (cause) {
      throw new PaymentValidationError('Payment operation data must be serializable.', {
        cause,
        issues: [{ path: '$', code: 'not_serializable' }],
      });
    }
    if (bytes > this.maxInputBytes) {
      issues.push({ path: '$', code: 'input_too_large', maxBytes: this.maxInputBytes, actualBytes: bytes });
    }

    const traversal = { keys: 0 };
    this.#inspect(value, '$', 0, traversal, issues, new WeakSet());
    if (traversal.keys > this.maxKeys) issues.push({ path: '$', code: 'too_many_keys', max: this.maxKeys, actual: traversal.keys });

    if (AMOUNT_OPERATIONS.has(canonical)) this.#amount(value, issues, true);
    if (OPTIONAL_AMOUNT_OPERATIONS.has(canonical) && value.amount != null) this.#amount(value, issues, false);

    if (value.currency != null) {
      const currency = String(value.currency).trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) issues.push({ path: 'currency', code: 'invalid_currency' });
      else value.currency = currency;
    } else if (AMOUNT_OPERATIONS.has(canonical)) {
      issues.push({ path: 'currency', code: 'required' });
    }

    if (value.description != null && (typeof value.description !== 'string' || Buffer.byteLength(value.description) > 255)) {
      issues.push({ path: 'description', code: 'invalid_description', maxBytes: 255 });
    }

    if (value.metadata != null) this.#metadata(value.metadata, issues);
    if (canonical === PaymentOperation.CREATE_CUSTOMER && value.email != null && !isEmail(value.email)) {
      issues.push({ path: 'email', code: 'invalid_email' });
    }
    if (canonical === PaymentOperation.CAPTURE_PAYMENT && !(value.paymentId || value.chargeId || value.id)) {
      issues.push({ path: 'paymentId', code: 'required' });
    }
    if (canonical === PaymentOperation.CANCEL_PAYMENT && !(value.paymentIntentId || value.paymentId || value.id)) {
      issues.push({ path: 'paymentId', code: 'required' });
    }
    if (canonical === PaymentOperation.CREATE_REFUND && !(value.paymentId || value.charge || value.chargeId || value.payment_intent)) {
      issues.push({ path: 'paymentId', code: 'required' });
    }
    if (canonical === PaymentOperation.CANCEL_SUBSCRIPTION && !(value.subscriptionId || value.id)) {
      issues.push({ path: 'subscriptionId', code: 'required' });
    }

    if (issues.length && options.profile?.validateWrites !== false) {
      throw new PaymentValidationError('Payment operation data failed validation.', { issues });
    }
    return { operation: canonical, value, issues, valid: issues.length === 0 };
  }

  #amount(value, issues, required) {
    if (required && value.amount == null) {
      issues.push({ path: 'amount', code: 'required' });
      return;
    }
    if (value.amount != null && (!Number.isSafeInteger(value.amount) || value.amount <= 0)) {
      issues.push({ path: 'amount', code: 'positive_safe_integer_required' });
    }
  }

  #metadata(metadata, issues) {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
      issues.push({ path: 'metadata', code: 'invalid_type', expected: 'object' });
      return;
    }
    const entries = Object.entries(metadata);
    if (entries.length > this.maxMetadataKeys) issues.push({ path: 'metadata', code: 'too_many_keys', max: this.maxMetadataKeys });
    for (const [key, value] of entries) {
      if (Buffer.byteLength(String(key)) > 40) issues.push({ path: `metadata.${key}`, code: 'key_too_large', maxBytes: 40 });
      if (Buffer.byteLength(String(value)) > this.maxMetadataValueBytes) {
        issues.push({ path: `metadata.${key}`, code: 'value_too_large', maxBytes: this.maxMetadataValueBytes });
      }
    }
  }

  #inspect(value, path, depth, traversal, issues, seen) {
    if (value == null || typeof value !== 'object') return;
    if (seen.has(value)) {
      issues.push({ path, code: 'circular_reference' });
      return;
    }
    if (depth > this.maxDepth) {
      issues.push({ path, code: 'max_depth_exceeded', maxDepth: this.maxDepth });
      return;
    }
    seen.add(value);
    for (const [key, child] of Object.entries(value)) {
      traversal.keys++;
      const normalized = key.replaceAll('-', '').replaceAll('_', '').toLowerCase();
      if (['__proto__', 'prototype', 'constructor'].includes(key.toLowerCase())) {
        issues.push({ path: `${path}.${key}`, code: 'blocked_key' });
      }
      if (this.rejectRawCardData && RAW_CARD_KEYS.has(normalized)) {
        issues.push({ path: `${path}.${key}`, code: 'raw_card_data_forbidden' });
      }
      this.#inspect(child, `${path}.${key}`, depth + 1, traversal, issues, seen);
    }
    seen.delete(value);
  }
}

function isEmail(value) {
  return typeof value === 'string' && value.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default PaymentValidator;
