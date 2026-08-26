'use strict';

export const DEFAULT_OPTIONS = Object.freeze({
  locale: 'en',
  fallbackLocale: 'en',
  mode: 'secure',
  seed: undefined,
  tenant: null,
  safety: Object.freeze({
    allowSensitive: false,
    syntheticMarkers: true,
  }),
  cache: Object.freeze({
    maxItems: 1_000,
    maxBytes: 16 * 1024 * 1024,
    ttlMs: 0,
  }),
  memo: Object.freeze({
    prefix: 'rawnode:faker:memo:',
  }),
  unique: Object.freeze({
    maxRetries: 100,
    maxItemsPerScope: 1_000_000,
  }),
  events: Object.freeze({
    maxListeners: 100,
    historyLimit: 100,
    maxHistoryEvents: 256,
    maxHistoryBytes: 4 * 1024 * 1024,
    maxPayloadBytes: 64 * 1024,
    historyAllow: ['faker:**'],
    historyDeny: ['faker:value:**'],
    external: null,
  }),
  metrics: Object.freeze({
    enabled: true,
    prefix: 'rawnode_faker',
    slowMs: 25,
    historyLimit: 256,
  }),
  stream: Object.freeze({
    highWaterMark: 16,
    budgetMs: 4,
    maxPerSlice: 1_000,
  }),
});

export function mergeOptions(options = {}) {
  const mode = options.mode ?? (options.seed === undefined ? DEFAULT_OPTIONS.mode : 'deterministic');
  return {
    ...DEFAULT_OPTIONS,
    ...options,
    mode,
    safety: { ...DEFAULT_OPTIONS.safety, ...(options.safety || {}) },
    cache: { ...DEFAULT_OPTIONS.cache, ...(options.cache || {}) },
    memo: { ...DEFAULT_OPTIONS.memo, ...(options.memo || {}) },
    unique: { ...DEFAULT_OPTIONS.unique, ...(options.unique || {}) },
    events: { ...DEFAULT_OPTIONS.events, ...(options.events || {}) },
    metrics: { ...DEFAULT_OPTIONS.metrics, ...(options.metrics || {}) },
    stream: { ...DEFAULT_OPTIONS.stream, ...(options.stream || {}) },
  };
}
