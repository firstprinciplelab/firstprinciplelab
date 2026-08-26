'use strict';

import { DEFAULT_EDITOR_LIMITS, finiteInt } from '../core/Limits.js';
import { EditorValidationError } from '../core/EditorError.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const PROFILES = new Set(['compat', 'production', 'collaborative', 'readonly', 'testing']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function clone(value, seen = new WeakMap()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return seen.get(value);
  if (Array.isArray(value)) {
    const out = [];
    seen.set(value, out);
    for (const item of value) out.push(clone(item, seen));
    return out;
  }
  if (!isPlainObject(value)) return value;
  const out = Object.create(null);
  seen.set(value, out);
  for (const [key, item] of Object.entries(value)) {
    if (!BLOCKED_KEYS.has(key)) out[key] = clone(item, seen);
  }
  return out;
}

export function deepMerge(...sources) {
  const out = Object.create(null);
  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (BLOCKED_KEYS.has(key)) continue;
      if (isPlainObject(value) && isPlainObject(out[key])) out[key] = deepMerge(out[key], value);
      else if (isPlainObject(value)) out[key] = deepMerge(value);
      else out[key] = clone(value);
    }
  }
  return out;
}

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

const BASE = Object.freeze({
  enabled: true,
  profile: 'compat',
  collection: 'editor_documents',
  operationsCollection: 'editor_operations',
  revisionsCollection: 'editor_revisions',
  outboxCollection: 'editor_outbox',
  database: undefined,

  routes: {
    enabled: true,
    prefix: '/api/editor',
    v2: true,
    autoCreateOnRead: true,
    renderMissingAsEmpty: true,
    minimalMutationResponses: false,
  },

  autosave: {
    enabled: true,
    debounceMs: 450,
    maxPendingOperations: 1_000,
    maxPendingBytes: 2 * 1024 * 1024,
  },

  protocol: {
    defaultVersion: 1,
    supportedVersions: [1, 2],
  },

  persistence: {
    atomic: true,
    transactionRetries: 2,
    allowTransactionFallback: true,
    recentOperationIds: 128,
    operationLeaseMs: 30_000,
    strictLegacySave: false,
  },

  cache: {
    enabled: true,
    prefix: 'editor:doc:',
    ttl: 0,
    negativeTtl: 5_000,
    failOpen: true,
  },

  realtime: {
    enabled: true,
    // Empty keeps the compatibility shared endpoint. Set '/editor' to attach
    // only to the dedicated RawNode WebSocket namespace when clients use it.
    namespace: '',
    roomPrefix: 'editor:',
    presence: true,
    joinCreatesDocument: true,
    cursorThrottleMs: 50,
    heartbeatMs: 25_000,
    replayLimit: 500,
    maxPacketBytes: DEFAULT_EDITOR_LIMITS.maxRealtimePacketBytes,
    maxQueueBytes: DEFAULT_EDITOR_LIMITS.maxRealtimeQueueBytes,
    maxQueueItems: DEFAULT_EDITOR_LIMITS.maxRealtimeQueueItems,
    overflow: 'drop-oldest',
    requireMembershipForMutations: true,
    allowGlobalBroadcastFallback: false,
  },

  security: {
    requireAuthentication: false,
    defaultAuthorization: 'allow',
    allowRawHtml: false,
    allowedLinkProtocols: ['http:', 'https:', 'mailto:', 'tel:'],
    allowedImageProtocols: ['http:', 'https:'],
    allowRelativeUrls: true,
    allowFragments: true,
    allowDataImages: false,
    blockedKeys: Array.from(BLOCKED_KEYS),
    tenancy: {
      enabled: false,
      required: false,
      header: 'x-tenant-id',
      workspaceHeader: 'x-workspace-id',
    },
    rateLimit: {
      enabled: false,
      max: 600,
      windowMs: 60_000,
    },
    limits: DEFAULT_EDITOR_LIMITS,
  },

  schema: {
    version: 1,
    unknownBlockPolicy: 'preserve',
    duplicateRegistration: 'reject',
    freezeAfterBoot: true,
  },

  rendering: {
    codeTheme: 'vs-modern',
    codeLineNumbers: true,
    cacheBlocks: true,
    maxCachedBlocks: 5_000,
    streamHighWaterMark: 16,
    maxOutputBytes: 10 * 1024 * 1024,
  },

  revisions: {
    enabled: true,
    snapshotEvery: 25,
    maxPageSize: DEFAULT_EDITOR_LIMITS.maxHistoryPageSize,
    retentionDays: 365,
    integrityChain: true,
  },

  outbox: {
    enabled: true,
    worker: false,
    pollIntervalMs: 1_000,
    dispatchImmediate: true,
    maxAttempts: 10,
    batchSize: 100,
  },

  observability: {
    enabled: true,
    metricsPrefix: 'rawnode_editor',
    historyLimit: 512,
    slowOperationMs: 100,
    audit: true,
    health: true,
  },

  client: {
    status: true,
    undoLimit: 100,
    offlineQueue: true,
    offlineQueueItems: 1_000,
    offlineQueueBytes: 2 * 1024 * 1024,
    virtualizeAfterBlocks: 1_000,
  },
});

const PROFILE_OVERRIDES = Object.freeze({
  compat: {},
  production: {
    outbox: { worker: true },
    routes: { autoCreateOnRead: false, renderMissingAsEmpty: false },
    persistence: { strictLegacySave: true },
    realtime: { joinCreatesDocument: false },
    security: {
      requireAuthentication: true,
      defaultAuthorization: 'deny',
      tenancy: { required: false },
    },
  },
  collaborative: {
    realtime: { enabled: true, presence: true, replayLimit: 1_000 },
    client: { offlineQueue: true, undoLimit: 200 },
  },
  readonly: {
    routes: { autoCreateOnRead: false },
    realtime: { joinCreatesDocument: false },
  },
  testing: {
    routes: { autoCreateOnRead: true },
    cache: { enabled: false },
    outbox: { dispatchImmediate: true },
    observability: { historyLimit: 64 },
  },
});

function normalize(config) {
  config.profile = String(config.profile || 'compat').toLowerCase();
  if (!PROFILES.has(config.profile)) {
    throw new EditorValidationError(`Unknown editor profile "${config.profile}".`, {
      code: 'EDITOR_CONFIG_PROFILE_INVALID',
      details: { supported: Array.from(PROFILES) },
    });
  }

  const limits = config.security.limits;
  for (const [key, fallback] of Object.entries(DEFAULT_EDITOR_LIMITS)) {
    limits[key] = finiteInt(limits[key], fallback, { min: 0, max: Number.MAX_SAFE_INTEGER });
  }

  config.autosave.debounceMs = finiteInt(config.autosave.debounceMs, 450, { min: 0, max: 60_000 });
  config.persistence.transactionRetries = finiteInt(config.persistence.transactionRetries, 2, { min: 0, max: 20 });
  config.persistence.recentOperationIds = finiteInt(config.persistence.recentOperationIds, 128, { min: 8, max: 2_048 });
  config.persistence.operationLeaseMs = finiteInt(config.persistence.operationLeaseMs, 30_000, { min: 1_000, max: 24 * 60 * 60 * 1_000 });
  config.revisions.snapshotEvery = finiteInt(config.revisions.snapshotEvery, 25, { min: 0, max: 1_000_000 });
  config.revisions.maxPageSize = finiteInt(config.revisions.maxPageSize, limits.maxHistoryPageSize, { min: 1, max: 10_000 });
  config.realtime.replayLimit = finiteInt(config.realtime.replayLimit, 500, { min: 0, max: limits.maxReplayOperations });
  config.schema.version = finiteInt(config.schema.version, 1, { min: 1, max: 1_000_000 });

  config.routes.prefix = `/${String(config.routes.prefix || '/api/editor').replace(/^\/+|\/+$/g, '')}`;
  const realtimeNamespace = String(config.realtime.namespace || '').trim();
  config.realtime.namespace = realtimeNamespace && realtimeNamespace !== '/'
    ? `/${realtimeNamespace.replace(/^\/+|\/+$/g, '')}`
    : '';
  config.realtime.roomPrefix = String(config.realtime.roomPrefix || 'editor:');
  config.cache.prefix = String(config.cache.prefix || 'editor:doc:');

  config.protocol.supportedVersions = Array.from(new Set(
    (Array.isArray(config.protocol.supportedVersions) ? config.protocol.supportedVersions : [1, 2])
      .map((value) => finiteInt(value, 1, { min: 1, max: 100 }))
  )).sort((a, b) => a - b);

  if (!config.protocol.supportedVersions.includes(config.protocol.defaultVersion)) {
    config.protocol.defaultVersion = config.protocol.supportedVersions[0] || 1;
  }

  return config;
}

export function createEditorConfig(input = {}, options = {}) {
  const requestedProfile = String(input?.profile || options.profile || BASE.profile).toLowerCase();
  const profile = PROFILES.has(requestedProfile) ? requestedProfile : requestedProfile;
  const config = normalize(deepMerge(BASE, PROFILE_OVERRIDES[profile] || {}, input, { profile }));
  return options.freeze === false ? config : deepFreeze(config);
}

export function validateEditorConfig(input = {}, options = {}) {
  const errors = [];
  const warnings = [];
  let config = null;

  try {
    config = createEditorConfig(input, { ...options, freeze: false });
  } catch (error) {
    errors.push({ code: error.code || 'EDITOR_CONFIG_INVALID', message: error.message, details: error.details || null });
    return { ok: false, errors, warnings, config: null };
  }

  if (config.profile === 'production' && config.security.defaultAuthorization === 'allow') {
    warnings.push({ code: 'EDITOR_PRODUCTION_DEFAULT_ALLOW', message: 'Production profile should normally use deny-by-default authorization.' });
  }
  if (config.security.tenancy.required && !config.security.tenancy.enabled) {
    errors.push({ code: 'EDITOR_TENANCY_CONTRADICTION', message: 'Tenancy cannot be required while tenancy is disabled.' });
  }
  if (config.revisions.enabled && config.revisions.snapshotEvery === 0) {
    warnings.push({ code: 'EDITOR_REVISIONS_NO_SNAPSHOTS', message: 'Revision history is enabled but periodic snapshots are disabled.' });
  }
  if (config.realtime.enabled && config.realtime.maxPacketBytes > config.security.limits.maxDocumentBytes) {
    warnings.push({ code: 'EDITOR_REALTIME_PACKET_LARGE', message: 'Realtime packet limit is larger than the document limit.' });
  }

  return { ok: errors.length === 0, errors, warnings, config: deepFreeze(config) };
}

export function editorConfigDefaults() {
  return clone(BASE);
}

export { PROFILES as EDITOR_CONFIG_PROFILES };
