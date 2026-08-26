'use strict';

// config/faker.js

const envBool = (name, fallback = false) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
};

const envInt = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
};

export default {
  locale: process.env.FAKER_LOCALE || 'en',
  fallbackLocale: process.env.FAKER_FALLBACK_LOCALE || 'en',
  mode: process.env.FAKER_MODE || (process.env.FAKER_SEED ? 'deterministic' : 'secure'),
  seed: process.env.FAKER_SEED || undefined,
  tenant: null,

  safety: {
    allowSensitive: envBool('FAKER_ALLOW_SENSITIVE', false),
    syntheticMarkers: process.env.FAKER_SYNTHETIC_MARKERS !== 'false',
  },

  cache: {
    maxItems: envInt('FAKER_CACHE_MAX_ITEMS', 1_000),
    maxBytes: envInt('FAKER_CACHE_MAX_BYTES', 16 * 1024 * 1024),
    ttlMs: envInt('FAKER_CACHE_TTL_MS', 0),
  },

  memo: {
    prefix: process.env.FAKER_MEMO_PREFIX || 'rawnode:faker:memo:',
  },

  unique: {
    driver: process.env.FAKER_UNIQUE_DRIVER || 'memory',
    binding: process.env.FAKER_UNIQUE_BINDING || undefined,
    prefix: process.env.FAKER_UNIQUE_PREFIX || 'rawnode:faker:unique:',
    ttlMs: envInt('FAKER_UNIQUE_TTL_MS', 24 * 60 * 60 * 1_000),
    maxRetries: envInt('FAKER_UNIQUE_MAX_RETRIES', 100),
    maxItemsPerScope: envInt('FAKER_UNIQUE_MAX_ITEMS', 1_000_000),
  },

  events: {
    maxListeners: envInt('FAKER_MAX_LISTENERS', 100),
    historyLimit: envInt('FAKER_EVENT_HISTORY', 100),
    maxHistoryEvents: envInt('FAKER_EVENT_NAMES', 256),
    maxHistoryBytes: envInt('FAKER_EVENT_HISTORY_BYTES', 4 * 1024 * 1024),
    maxPayloadBytes: envInt('FAKER_EVENT_PAYLOAD_BYTES', 64 * 1024),
    historyAllow: ['faker:**'],
    historyDeny: ['faker:value:**'],
  },

  metrics: {
    enabled: process.env.FAKER_METRICS !== 'false',
    prefix: process.env.FAKER_METRICS_PREFIX || 'rawnode_faker',
    slowMs: envInt('FAKER_SLOW_MS', 25),
  },

  stream: {
    highWaterMark: envInt('FAKER_STREAM_HIGH_WATER_MARK', 16),
    budgetMs: envInt('FAKER_STREAM_BUDGET_MS', 4),
    maxPerSlice: envInt('FAKER_STREAM_MAX_PER_SLICE', 1_000),
  },
};
