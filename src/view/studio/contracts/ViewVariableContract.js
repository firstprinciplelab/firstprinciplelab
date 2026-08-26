'use strict';

import {
  deepFreeze,
  isPlainObject,
  stableStringify,
} from '../support/index.js';

const TYPES =
  new Set([
    'any',
    'string',
    'boolean',
    'integer',
    'number',
    'array',
    'object',
    'url',
    'email',
    'html',
  ]);

export class ViewVariableContract {
  constructor(
    name,
    input = {},
  ) {
    const rule =
      typeof input === 'string'
        ? {
            type: input,
          }
        : input;

    if (!isPlainObject(rule)) {
      throw new TypeError(
        `View variable [${name}] must be a plain object.`,
      );
    }

    this.name = String(name);
    this.type =
      String(rule.type || 'any');

    if (!TYPES.has(this.type)) {
      throw new TypeError(
        `Unsupported View variable type [${this.type}].`,
      );
    }

    this.required =
      rule.required === true;

    this.nullable =
      rule.nullable === true;

    this.sensitive =
      rule.sensitive === true;

    this.default =
      Object.hasOwn(rule, 'default')
        ? rule.default
        : undefined;

    this.maxBytes =
      Math.max(
        1,
        Number(rule.maxBytes)
          || 1_048_576,
      );

    this.minimum =
      Number.isFinite(
        Number(rule.minimum),
      )
        ? Number(rule.minimum)
        : null;

    this.maximum =
      Number.isFinite(
        Number(rule.maximum),
      )
        ? Number(rule.maximum)
        : null;

    this.pattern =
      rule.pattern
        ? new RegExp(
            String(rule.pattern),
          )
        : null;

    this.description =
      String(rule.description || '');

    this.validateValue =
      typeof rule.validate
      === 'function'
        ? rule.validate
        : null;

    deepFreeze(this);
  }

  validate(
    value,
    context = {},
  ) {
    const issues = [];

    if (value === undefined) {
      if (this.required) {
        issues.push({
          code:
            'VIEW_VARIABLE_REQUIRED',

          severity:
            'error',

          variable:
            this.name,

          message:
            `View variable [${this.name}] is required.`,
        });
      }

      return issues;
    }

    if (value === null) {
      if (!this.nullable) {
        issues.push({
          code:
            'VIEW_VARIABLE_NULL',

          severity:
            'error',

          variable:
            this.name,

          message:
            `View variable [${this.name}] cannot be null.`,
        });
      }

      return issues;
    }

    let valid = true;

    if (
      this.type === 'string'
      || this.type === 'html'
    ) {
      valid =
        typeof value === 'string';
    } else if (
      this.type === 'boolean'
    ) {
      valid =
        typeof value === 'boolean';
    } else if (
      this.type === 'integer'
    ) {
      valid =
        Number.isSafeInteger(value);
    } else if (
      this.type === 'number'
    ) {
      valid =
        typeof value === 'number'
        && Number.isFinite(value);
    } else if (
      this.type === 'array'
    ) {
      valid =
        Array.isArray(value);
    } else if (
      this.type === 'object'
    ) {
      valid =
        isPlainObject(value);
    } else if (
      this.type === 'url'
    ) {
      try {
        new URL(String(value));
        valid = true;
      } catch {
        valid = false;
      }
    } else if (
      this.type === 'email'
    ) {
      valid =
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/
          .test(String(value));
    }

    if (!valid) {
      issues.push({
        code:
          'VIEW_VARIABLE_TYPE',

        severity:
          'error',

        variable:
          this.name,

        message:
          `View variable [${this.name}] does not satisfy type [${this.type}].`,
      });

      return issues;
    }

    const bytes =
      Buffer.byteLength(
        stableStringify(value),
      );

    if (bytes > this.maxBytes) {
      issues.push({
        code:
          'VIEW_VARIABLE_BYTES',

        severity:
          'error',

        variable:
          this.name,

        message:
          `View variable [${this.name}] exceeds ${this.maxBytes} bytes.`,
      });
    }

    if (
      this.minimum !== null
      && Number(value)
        < this.minimum
    ) {
      issues.push({
        code:
          'VIEW_VARIABLE_MINIMUM',

        severity:
          'error',

        variable:
          this.name,

        message:
          `View variable [${this.name}] is below its minimum.`,
      });
    }

    if (
      this.maximum !== null
      && Number(value)
        > this.maximum
    ) {
      issues.push({
        code:
          'VIEW_VARIABLE_MAXIMUM',

        severity:
          'error',

        variable:
          this.name,

        message:
          `View variable [${this.name}] exceeds its maximum.`,
      });
    }

    if (
      this.pattern
      && !this.pattern.test(
        String(value),
      )
    ) {
      issues.push({
        code:
          'VIEW_VARIABLE_PATTERN',

        severity:
          'error',

        variable:
          this.name,

        message:
          `View variable [${this.name}] does not match its pattern.`,
      });
    }

    if (
      this.validateValue
    ) {
      const result =
        this.validateValue(
          value,
          context,
        );

      if (
        result !== true
        && result !== undefined
      ) {
        issues.push({
          code:
            'VIEW_VARIABLE_CUSTOM',

          severity:
            'error',

          variable:
            this.name,

          message:
            typeof result === 'string'
              ? result
              : `View variable [${this.name}] failed custom validation.`,
        });
      }
    }

    return issues;
  }

  toJSON() {
    return {
      name:
        this.name,

      type:
        this.type,

      required:
        this.required,

      nullable:
        this.nullable,

      sensitive:
        this.sensitive,

      hasDefault:
        this.default !== undefined,

      maxBytes:
        this.maxBytes,

      minimum:
        this.minimum,

      maximum:
        this.maximum,

      pattern:
        this.pattern?.source
        || null,

      description:
        this.description,
    };
  }
}

export default ViewVariableContract;
