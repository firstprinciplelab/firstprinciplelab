'use strict';

// src/http/support/ResponseListenerBudget.js
// Bounded, response-local EventEmitter capacity for RawNode lifecycle observers
// and Node's stream.pipeline() bookkeeping. This module never changes
// EventEmitter.defaultMaxListeners and never disables warnings with an
// unlimited listener count.

import { pipeline } from 'node:stream/promises';

const DEFAULT_MAX_LISTENERS = 32;
const DEFAULT_PIPELINE_HEADROOM = 8;
const MIN_MAX_LISTENERS = 16;
const MAX_MAX_LISTENERS = 256;
const MIN_PIPELINE_HEADROOM = 4;
const MAX_PIPELINE_HEADROOM = 32;

const BUDGET_STATE = Symbol.for('rawnode.http.response.listenerBudget');
const APP_OPTIONS_CACHE = new WeakMap();

function boundedInteger(value, fallback, minimum, maximum) {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(parsed)) return fallback;
  return Math.min(maximum, Math.max(minimum, parsed));
}

function readConfigValue(config, key, fallback = undefined) {
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  let current = config;
  for (const part of String(key).split('.')) {
    if (!current || typeof current !== 'object' || !(part in current)) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function safeResolve(app, key) {
  try {
    return app?.resolve?.(key);
  } catch {
    return undefined;
  }
}

function normalizeBudgetOptions(options = {}) {
  return Object.freeze({
    maxListeners: boundedInteger(
      options.maxListeners,
      RESPONSE_MAX_LISTENERS,
      MIN_MAX_LISTENERS,
      MAX_MAX_LISTENERS,
    ),
    pipelineHeadroom: boundedInteger(
      options.pipelineHeadroom ?? options.pipelineListenerHeadroom,
      RESPONSE_PIPELINE_LISTENER_HEADROOM,
      MIN_PIPELINE_HEADROOM,
      MAX_PIPELINE_HEADROOM,
    ),
  });
}

export const RESPONSE_MAX_LISTENERS = boundedInteger(
  process.env.HTTP_RESPONSE_MAX_LISTENERS
    ?? process.env.RAWNODE_HTTP_RESPONSE_MAX_LISTENERS,
  DEFAULT_MAX_LISTENERS,
  MIN_MAX_LISTENERS,
  MAX_MAX_LISTENERS,
);

export const RESPONSE_PIPELINE_LISTENER_HEADROOM = boundedInteger(
  process.env.HTTP_PIPELINE_LISTENER_HEADROOM
    ?? process.env.RAWNODE_HTTP_PIPELINE_LISTENER_HEADROOM,
  DEFAULT_PIPELINE_HEADROOM,
  MIN_PIPELINE_HEADROOM,
  MAX_PIPELINE_HEADROOM,
);

export function unwrapRawResponse(response) {
  return response?.raw || response || null;
}

export function clearResponseListenerBudgetCache(app = null) {
  if (app && (typeof app === 'object' || typeof app === 'function')) {
    APP_OPTIONS_CACHE.delete(app);
  }
}

/**
 * Resolve the application-level response budget once per Application instance.
 * `http.responseListenerBudget` is preferred; config/http.response is retained
 * as a fallback for applications that construct the HTTP kernel directly.
 */
export function resolveResponseListenerBudgetOptions(app = null, overrides = {}) {
  let configured = null;

  if (app && (typeof app === 'object' || typeof app === 'function')) {
    configured = APP_OPTIONS_CACHE.get(app) || null;

    if (!configured) {
      const bound = safeResolve(app, 'http.responseListenerBudget');
      if (bound && typeof bound === 'object') {
        configured = normalizeBudgetOptions(bound);
      } else {
        const httpConfig = safeResolve(app, 'http.config');
        const rootConfig = safeResolve(app, 'config');
        const raw = readConfigValue(httpConfig, 'response', undefined)
          ?? readConfigValue(rootConfig, 'http.response', undefined)
          ?? {};
        configured = normalizeBudgetOptions(raw);
      }

      APP_OPTIONS_CACHE.set(app, configured);
    }
  }

  const merged = { ...(configured || {}) };
  if (overrides?.maxListeners !== undefined) merged.maxListeners = overrides.maxListeners;
  if (overrides?.pipelineHeadroom !== undefined) merged.pipelineHeadroom = overrides.pipelineHeadroom;
  else if (overrides?.pipelineListenerHeadroom !== undefined) {
    merged.pipelineHeadroom = overrides.pipelineListenerHeadroom;
  }
  return normalizeBudgetOptions(merged);
}

function countListeners(target, event) {
  try {
    return typeof target?.listenerCount === 'function'
      ? target.listenerCount(event)
      : 0;
  } catch {
    return 0;
  }
}

/**
 * Ensure a single response has enough bounded listener capacity for RawNode's
 * legitimate lifecycle observers plus Node's pipeline bookkeeping.
 *
 * The operation is idempotent and response-local. A deliberately unlimited
 * emitter (`maxListeners === 0`) is respected, but this module never creates one.
 */
export function ensureResponseListenerBudget(response, options = {}) {
  const raw = unwrapRawResponse(response);
  if (
    !raw
    || typeof raw.getMaxListeners !== 'function'
    || typeof raw.setMaxListeners !== 'function'
  ) {
    return raw;
  }

  const currentMaximum = raw.getMaxListeners();
  if (currentMaximum === 0) return raw;

  const app = options.app || response?.app || response?.req?.app || null;
  const budget = resolveResponseListenerBudgetOptions(app, options);

  // Node 22 stream.pipeline() can temporarily add enough close/error/finish
  // observers to cross EventEmitter's generic default of 10. Reserve bounded
  // headroom from the response's actual current listener counts so framework
  // observers and pipeline bookkeeping coexist without muting genuine growth.
  const observed = {
    close: countListeners(raw, 'close'),
    finish: countListeners(raw, 'finish'),
    error: countListeners(raw, 'error'),
  };

  const required = Math.min(
    MAX_MAX_LISTENERS,
    Math.max(
      budget.maxListeners,
      observed.close + budget.pipelineHeadroom,
      observed.finish + 4,
      observed.error + 4,
    ),
  );

  if (currentMaximum < required) raw.setMaxListeners(required);

  const state = raw[BUDGET_STATE] || Object.create(null);
  state.maxListeners = budget.maxListeners;
  state.pipelineHeadroom = budget.pipelineHeadroom;
  state.required = required;
  state.applied = raw.getMaxListeners();
  state.observed = observed;
  state.updatedAt = Date.now();

  if (!raw[BUDGET_STATE]) {
    try {
      Object.defineProperty(raw, BUDGET_STATE, {
        configurable: true,
        enumerable: false,
        writable: false,
        value: state,
      });
    } catch {
      // Non-extensible response-like objects still receive the listener budget.
    }
  }

  return raw;
}

export function responseListenerBudgetSnapshot(response) {
  const raw = unwrapRawResponse(response);
  if (!raw) return null;

  const state = raw[BUDGET_STATE] || null;
  return {
    maxListeners: typeof raw.getMaxListeners === 'function' ? raw.getMaxListeners() : null,
    listeners: {
      close: countListeners(raw, 'close'),
      finish: countListeners(raw, 'finish'),
      error: countListeners(raw, 'error'),
    },
    budget: state ? {
      maxListeners: state.maxListeners,
      pipelineHeadroom: state.pipelineHeadroom,
      required: state.required,
      applied: state.applied,
      observed: { ...state.observed },
      updatedAt: state.updatedAt,
    } : null,
  };
}

/**
 * Backpressure-safe two-stream delivery to an HTTP response.
 */
export async function pipelineToResponse(readable, response, options = {}) {
  if (!readable || typeof readable.pipe !== 'function') {
    throw new TypeError('pipelineToResponse() requires a readable stream.');
  }

  const raw = ensureResponseListenerBudget(response, options);
  if (!raw || typeof raw.write !== 'function' || typeof raw.end !== 'function') {
    throw new TypeError('pipelineToResponse() requires a writable HTTP response.');
  }

  if (options.signal) return pipeline(readable, raw, { signal: options.signal });
  return pipeline(readable, raw);
}

export default pipelineToResponse;


