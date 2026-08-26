'use strict';

const PROFILES = Object.freeze({
  LEGACY: 'legacy',
  STRICT: 'strict',
  ENTERPRISE: 'enterprise',
  PRODUCTION: 'production',
});

const PHASES = Object.freeze({
  PREPARE: 10,
  PRESENCE: 20,
  COERCE: 30,
  NORMALIZE: 35,
  TYPE: 40,
  CONSTRAINT: 50,
  RELATIONAL: 60,
  NESTED: 70,
  ASYNC: 80,
  TRANSFORM: 90,
});

const BLOCKED_KEYS = Object.freeze(new Set(['__proto__', 'prototype', 'constructor']));

const DEFAULT_LIMITS = Object.freeze({
  maxDepth: 32,
  maxKeys: 10_000,
  maxArrayItems: 100_000,
  maxStringBytes: 2 * 1024 * 1024,
  maxInputBytes: 16 * 1024 * 1024,
  maxErrors: 1_000,
  maxRuleExecutions: 1_000_000,
  maxAsyncConcurrency: 16,
  maxQueuedAsyncRules: 10_000,
  maxQueuedAsyncBytes: 16 * 1024 * 1024,
  maxWildcardPaths: 100_000,
  maxRegexBytes: 4_096,
  deadlineMs: 30_000,
  cooperativeBudgetMs: 6,
  cooperativeMaxPerSlice: 256,
});

const ERROR_CODES = Object.freeze({
  REQUIRED: 'REQUIRED',
  PRESENT: 'PRESENT',
  FILLED: 'FILLED',
  PROHIBITED: 'PROHIBITED',
  INVALID_TYPE: 'INVALID_TYPE',
  MIN_LENGTH: 'MIN_LENGTH',
  MAX_LENGTH: 'MAX_LENGTH',
  MIN_VALUE: 'MIN_VALUE',
  MAX_VALUE: 'MAX_VALUE',
  PATTERN_MISMATCH: 'PATTERN_MISMATCH',
  INVALID_VALUE: 'INVALID_VALUE',
  UNKNOWN_FIELD: 'UNKNOWN_FIELD',
  CUSTOM_ERROR: 'CUSTOM_ERROR',
  COMPLIANCE_ERROR: 'COMPLIANCE_ERROR',
  ASYNC_REQUIRED: 'ASYNC_VALIDATION_REQUIRED',
  ABORTED: 'VALIDATION_ABORTED',
  DEADLINE: 'VALIDATION_DEADLINE_EXCEEDED',
  LIMIT: 'VALIDATION_LIMIT_EXCEEDED',
  CONFIGURATION: 'VALIDATION_CONFIGURATION_ERROR',
  ADAPTER: 'VALIDATION_ADAPTER_ERROR',
});

module.exports = {
  PROFILES,
  PHASES,
  BLOCKED_KEYS,
  DEFAULT_LIMITS,
  ERROR_CODES,
};


