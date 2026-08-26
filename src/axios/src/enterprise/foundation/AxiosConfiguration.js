'use strict';

import { HttpConfigurationError } from '../errors/index.js';
import { deepFreeze, deepMerge, isPlainObject, structuredCloneSafe, safeInteger } from '../support/object.js';
import { parseDurationMs } from '../support/duration.js';
import { profileDefaults } from './profiles.js';

const PROFILES = new Set(['compat', 'enterprise', 'production', 'strict']);
const RESPONSE_TYPES = new Set(['auto', 'json', 'text', 'buffer', 'arraybuffer', 'stream', 'ndjson', 'sse']);
const OVERFLOW = new Set(['reject', 'drop-oldest', 'drop-newest']);

export class AxiosConfiguration {
  constructor(input = {}) {
    if (!isPlainObject(input)) throw new HttpConfigurationError('Axios configuration must be a plain object.');
    const profile = String(input.profile || 'compat').toLowerCase();
    if (!PROFILES.has(profile)) throw new HttpConfigurationError(`Unsupported Axios profile '${profile}'.`, { code: 'AXIOS_PROFILE_INVALID', details: { supported: [...PROFILES] } });
    const merged = deepMerge(profileDefaults(profile), input, { profile });
    this.value = deepFreeze(normalize(merged));
  }

  get(path, fallback = undefined) {
    let cursor = this.value;
    for (const part of String(path || '').split('.').filter(Boolean)) {
      if (cursor == null) return fallback;
      cursor = cursor[part];
    }
    return cursor === undefined ? fallback : cursor;
  }

  with(overrides = {}) { return new AxiosConfiguration(deepMerge(this.value, overrides)); }
  toJSON() { return redactConfiguration(structuredCloneSafe(this.value)); }
  snapshot() { return this.toJSON(); }
}

function normalize(value) {
  const output = deepMerge(value);
  output.baseURL = output.baseURL ? String(output.baseURL) : null;
  output.responseType = String(output.responseType || 'auto').toLowerCase();
  if (!RESPONSE_TYPES.has(output.responseType)) throw new HttpConfigurationError(`Unsupported responseType '${output.responseType}'.`);
  output.throwHttpErrors = output.throwHttpErrors === true;
  output.decompress = output.decompress !== false;

  output.timeout = {
    queueMs: duration(output.timeout?.queueMs, 5_000),
    connectMs: duration(output.timeout?.connectMs, 10_000),
    headersMs: duration(output.timeout?.headersMs, 30_000),
    bodyIdleMs: duration(output.timeout?.bodyIdleMs, 30_000),
    totalMs: duration(output.timeout?.totalMs, 60_000),
  };

  output.limits = {
    maxResponseBytes: positive(output.limits?.maxResponseBytes, 16 * 1024 * 1024),
    maxDecompressedBytes: positive(output.limits?.maxDecompressedBytes, 64 * 1024 * 1024),
    maxCompressionRatio: positive(output.limits?.maxCompressionRatio, 100),
    maxRequestBytes: positive(output.limits?.maxRequestBytes, 64 * 1024 * 1024),
    maxHeaderBytes: positive(output.limits?.maxHeaderBytes, 64 * 1024),
    maxHeaders: positive(output.limits?.maxHeaders, 256),
    maxUrlBytes: positive(output.limits?.maxUrlBytes, 16 * 1024),
    maxQueryParameters: positive(output.limits?.maxQueryParameters, 2_048),
    maxRedirects: safeInteger(output.limits?.maxRedirects, 10, 0, 100),
  };

  output.transport = {
    ...output.transport,
    default: output.transport?.default === 'http2' ? 'http2' : 'http1',
    keepAlive: output.transport?.keepAlive !== false,
    keepAliveMsecs: positive(output.transport?.keepAliveMsecs, 1_000),
    maxSockets: positive(output.transport?.maxSockets, 256),
    maxFreeSockets: positive(output.transport?.maxFreeSockets, 64),
    maxTotalSockets: positive(output.transport?.maxTotalSockets, 1_024),
    scheduling: output.transport?.scheduling === 'fifo' ? 'fifo' : 'lifo',
    socketTimeoutMs: duration(output.transport?.socketTimeoutMs, 0),
    http2: {
      enabled: output.transport?.http2?.enabled === true,
      maxSessionsPerOrigin: positive(output.transport?.http2?.maxSessionsPerOrigin, 1),
      idleTimeoutMs: duration(output.transport?.http2?.idleTimeoutMs, 30_000),
    },
    tls: {
      ...(output.transport?.tls || {}),
      rejectUnauthorized: output.transport?.tls?.rejectUnauthorized !== false,
      minVersion: output.transport?.tls?.minVersion || 'TLSv1.2',
    },
  };

  output.scheduler = {
    maxConcurrent: positive(output.scheduler?.maxConcurrent, 512),
    maxConcurrentPerOrigin: positive(output.scheduler?.maxConcurrentPerOrigin, 128),
    maxQueued: positive(output.scheduler?.maxQueued, 10_000),
    maxQueuedBytes: positive(output.scheduler?.maxQueuedBytes, 128 * 1024 * 1024),
    queueTimeoutMs: duration(output.scheduler?.queueTimeoutMs, output.timeout.queueMs),
    overflow: OVERFLOW.has(output.scheduler?.overflow) ? output.scheduler.overflow : 'reject',
  };

  output.retry = normalizeRetry(output.retry);
  output.redirects = {
    enabled: output.redirects?.enabled !== false,
    max: safeInteger(output.redirects?.max, output.limits.maxRedirects, 0, 100),
    preservePost301302: output.redirects?.preservePost301302 === true,
    allowProtocolDowngrade: output.redirects?.allowProtocolDowngrade === true,
    stripSensitiveHeadersOnCrossOrigin: output.redirects?.stripSensitiveHeadersOnCrossOrigin !== false,
  };
  output.circuitBreaker = {
    enabled: output.circuitBreaker?.enabled === true,
    minimumRequests: positive(output.circuitBreaker?.minimumRequests, 10),
    windowSize: positive(output.circuitBreaker?.windowSize, 50),
    failureRate: ratio(output.circuitBreaker?.failureRate, 0.5),
    slowRequestMs: duration(output.circuitBreaker?.slowRequestMs, 5_000),
    slowRate: ratio(output.circuitBreaker?.slowRate, 0.8),
    openMs: duration(output.circuitBreaker?.openMs, 30_000),
    halfOpenMax: positive(output.circuitBreaker?.halfOpenMax, 2),
  };
  output.cache = {
    enabled: output.cache?.enabled === true,
    defaultTtlMs: duration(output.cache?.defaultTtlMs, 0),
    staleIfErrorMs: duration(output.cache?.staleIfErrorMs, 0),
    staleWhileRevalidateMs: duration(output.cache?.staleWhileRevalidateMs, 0),
    maxEntries: positive(output.cache?.maxEntries, 1_000),
    maxBytes: positive(output.cache?.maxBytes, 64 * 1024 * 1024),
    maxEntryBytes: positive(output.cache?.maxEntryBytes, 4 * 1024 * 1024),
    coalesce: output.cache?.coalesce !== false,
    cacheAuthenticated: output.cache?.cacheAuthenticated === true,
    cacheSetCookie: output.cache?.cacheSetCookie === true,
    methods: normalizeUpperList(output.cache?.methods, ['GET', 'HEAD']),
  };
  output.security = {
    ...output.security,
    mode: String(output.security?.mode || output.profile),
    allowedProtocols: normalizeList(output.security?.allowedProtocols, ['http:', 'https:']).map((value) => value.endsWith(':') ? value : `${value}:`),
    allowedHosts: normalizeList(output.security?.allowedHosts, []),
    deniedHosts: normalizeList(output.security?.deniedHosts, []),
    allowedPorts: normalizeList(output.security?.allowedPorts, []).map(Number).filter(Number.isInteger),
    deniedPorts: normalizeList(output.security?.deniedPorts, []).map(Number).filter(Number.isInteger),
    allowPrivateNetworks: output.security?.allowPrivateNetworks === true,
    allowLoopback: output.security?.allowLoopback === true,
    allowLinkLocal: output.security?.allowLinkLocal === true,
    allowCredentialsInUrl: output.security?.allowCredentialsInUrl === true,
    validateDns: output.security?.validateDns !== false,
    pinResolvedAddress: output.security?.pinResolvedAddress !== false,
    blockDnsRebinding: output.security?.blockDnsRebinding !== false,
    redactQuery: normalizeList(output.security?.redactQuery, []),
  };
  output.observability = {
    enabled: output.observability?.enabled !== false,
    prefix: String(output.observability?.prefix || 'rawnode_axios'),
    historyLimit: positive(output.observability?.historyLimit, 256),
    slowMs: duration(output.observability?.slowMs, 1_000),
    diagnosticsChannel: output.observability?.diagnosticsChannel !== false,
    emitEvents: output.observability?.emitEvents !== false,
    redact: output.observability?.redact !== false,
  };
  output.workers = {
    json: {
      enabled: output.workers?.json?.enabled === true,
      thresholdBytes: positive(output.workers?.json?.thresholdBytes, 256 * 1024),
      size: positive(output.workers?.json?.size, 1),
      maxQueued: positive(output.workers?.json?.maxQueued, 128),
      maxQueuedBytes: positive(output.workers?.json?.maxQueuedBytes, 64 * 1024 * 1024),
      timeoutMs: duration(output.workers?.json?.timeoutMs, 30_000),
      closeTimeoutMs: duration(output.workers?.json?.closeTimeoutMs, 5_000),
      overflow: ['sync', 'reject'].includes(output.workers?.json?.overflow) ? output.workers.json.overflow : 'sync',
      respawn: output.workers?.json?.respawn !== false,
    },
  };
  output.compatibility = { ...output.compatibility };
  output.headers = { ...(output.headers || {}) };
  output.clients = isPlainObject(output.clients) ? output.clients : {};
  return output;
}

function normalizeRetry(input = {}) {
  return {
    enabled: input.enabled !== false,
    maxAttempts: safeInteger(input.maxAttempts, 3, 1, 100),
    baseDelayMs: duration(input.baseDelayMs, 100),
    maxDelayMs: duration(input.maxDelayMs, 5_000),
    jitter: ['none', 'full', 'equal'].includes(input.jitter) ? input.jitter : 'full',
    honorRetryAfter: input.honorRetryAfter !== false,
    methods: normalizeUpperList(input.methods, ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']),
    statuses: normalizeNumberList(input.statuses, [408, 425, 429, 500, 502, 503, 504]),
    codes: normalizeList(input.codes, []),
    retryNonIdempotentWithKey: input.retryNonIdempotentWithKey !== false,
    budget: {
      enabled: input.budget?.enabled !== false,
      ratio: ratio(input.budget?.ratio, 0.2),
      minRetries: positive(input.budget?.minRetries, 10),
      windowMs: duration(input.budget?.windowMs, 10_000),
    },
  };
}

function duration(value, fallback) { return parseDurationMs(value, fallback); }
function positive(value, fallback) { const number = Number(value); return Number.isSafeInteger(number) && number > 0 ? number : fallback; }
function ratio(value, fallback) { const number = Number(value); return Number.isFinite(number) && number >= 0 && number <= 1 ? number : fallback; }
function normalizeList(value, fallback = []) { if (value == null) return fallback.slice(); return (Array.isArray(value) ? value : String(value).split(',')).map((item) => String(item).trim()).filter(Boolean); }
function normalizeUpperList(value, fallback) { return normalizeList(value, fallback).map((item) => item.toUpperCase()); }
function normalizeNumberList(value, fallback) { return (Array.isArray(value) ? value : fallback).map(Number).filter(Number.isFinite); }

function redactConfiguration(value) {
  const sensitive = /(?:authorization|password|secret|token|api[-_]?key|private[-_]?key|client[-_]?secret|certificate|passphrase)/i;
  const visit = (input) => {
    if (Array.isArray(input)) return input.map(visit);
    if (!input || typeof input !== 'object') return input;
    const output = {};
    for (const [key, child] of Object.entries(input)) output[key] = sensitive.test(key) && child ? '[redacted]' : visit(child);
    return output;
  };
  return visit(value);
}
