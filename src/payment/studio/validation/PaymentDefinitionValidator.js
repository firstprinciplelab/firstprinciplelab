'use strict';

import PaymentEnvelope from '../contracts/PaymentEnvelope.js';
import PaymentVariableValidator from './PaymentVariableValidator.js';
import { PaymentDefinitionInvalidError } from '../errors/PaymentStudioError.js';
import {
  assertNoRawCardData,
  clone,
  redact,
  stableStringify,
} from '../support/index.js';

export class PaymentDefinitionValidator {
  constructor(options = {}) {
    this.variables = options.variables || new PaymentVariableValidator(options);
    this.allowedOperations = new Set(options.allowedOperations || [
      'charge',
      'authorize',
      'capture',
      'refund',
      'void',
      'retry',
      'setup',
      'subscribe',
    ]);
    this.maxMetadataKeys = options.maxMetadataKeys || 50;
    this.maxMetadataValueBytes = options.maxMetadataValueBytes || 500;
  }

  async validate(definition, context = {}, options = {}) {
    if (!definition || typeof definition.resolveContext !== 'function') {
      throw new PaymentDefinitionInvalidError(
        'Payment definition must expose resolveContext().',
      );
    }

    const resolved = await definition.resolveContext(context);
    assertNoRawCardData(resolved);

    const operation = String(resolved.operation || '').toLowerCase();
    if (!this.allowedOperations.has(operation) && options.allowCustomOperation !== true) {
      throw new PaymentDefinitionInvalidError(
        `Unsupported Payment Studio operation [${resolved.operation}].`,
      );
    }

    const variableResult = await this.variables.validate(
      resolved.payload || {},
      resolved.variables || {},
      { ...options, throw: false },
    );

    const metadata = resolved.metadata || {};
    const errors = [...variableResult.errors];
    const warnings = [...variableResult.warnings];

    if (Object.keys(metadata).length > this.maxMetadataKeys) {
      errors.push({
        code: 'PAYMENT_METADATA_KEYS_EXCEEDED',
        path: 'metadata',
        message: `Metadata exceeds ${this.maxMetadataKeys} keys.`,
      });
    }

    for (const [key, value] of Object.entries(metadata)) {
      const bytes = Buffer.byteLength(
        typeof value === 'string' ? value : stableStringify(value),
      );
      if (bytes > this.maxMetadataValueBytes) {
        errors.push({
          code: 'PAYMENT_METADATA_VALUE_TOO_LARGE',
          path: `metadata.${key}`,
          message: `Metadata value exceeds ${this.maxMetadataValueBytes} bytes.`,
        });
      }
    }

    let envelope = null;
    try {
      envelope = PaymentEnvelope.create({
        ...resolved,
        definition: definition.name?.() || definition.constructor.name,
        payload: variableResult.data,
      });
    } catch (error) {
      errors.push({
        code: error.code || 'PAYMENT_ENVELOPE_INVALID',
        path: '$',
        message: error.message,
      });
    }

    const result = {
      ok: errors.length === 0,
      definition: definition.name?.() || definition.constructor.name,
      envelope,
      // Public command output must not expose idempotency keys, provider
      // secrets, authorization data, or card-like fields from a definition.
      resolved: redact(clone(resolved, { circular: 'throw' })),
      errors: Object.freeze(errors.map((item) => Object.freeze({ ...item }))),
      warnings: Object.freeze(warnings.map((item) => Object.freeze({ ...item }))),
    };

    Object.defineProperties(result, {
      resolvedRaw: {
        value: resolved,
        enumerable: false,
        configurable: false,
        writable: false,
      },
      toJSON: {
        value() {
          return {
            ok: result.ok,
            definition: result.definition,
            envelope: result.envelope?.toJSON?.() || null,
            resolved: clone(result.resolved),
            errors: result.errors.map((item) => ({ ...item })),
            warnings: result.warnings.map((item) => ({ ...item })),
          };
        },
        enumerable: false,
        configurable: false,
        writable: false,
      },
    });

    Object.freeze(result);

    if (!result.ok && options.throw !== false) {
      throw new PaymentDefinitionInvalidError(
        'Payment definition validation failed.',
        { details: result.toJSON() },
      );
    }

    return result;
  }
}

export default PaymentDefinitionValidator;
