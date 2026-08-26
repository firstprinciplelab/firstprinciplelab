'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';
import { setImmediate as yieldImmediate } from 'node:timers/promises';
import { SecurityEvent } from '../contracts/SecurityEvent.js';
import { fingerprint, stableStringify } from '../support/safe.js';

const DEFAULT_PATTERNS = Object.freeze([
  'auth:**', 'access:**', 'jwt:**', 'session:**', 'http:**', 'ws:**', 'websocket:**', 'tcp:**', 'udp:**', 'unified:**',
  'live:**', 'sdspa:**', 'editor:**', 'payment:**', 'phone:**', 'mail:**', 'config:**', 'dotenv:**', 'fs:**', 'cache:**',
]);

const DEFAULT_EXCLUDES = Object.freeze([
  'http:request:received',
  'http:request:dispatching',
  'http:response:sent',
  'http:response:finished',
  'http:response:closed',
  'http:request:completed',
  'cache:hit',
  'cache:miss',
  'cache:get',
  'cache:set',
  '**:heartbeat',
  '**:heartbeat:**',
  '**:health',
  '**:health:**',
  '**:metrics',
  '**:metrics:**',
  '**:debug',
  '**:debug:**',
  '**:tick',
  '**:tick:**',
]);

const SECURITY_SIGNAL = /(?:auth(?:entication)?|login|logout|credential|password|mfa|permission|policy|access|unauthori[sz]ed|forbidden|denied|reject(?:ed|ion)?|invalid|fail(?:ed|ure)?|error|revok(?:ed|e|ation)|block(?:ed|ing)?|attack|breach|tamper|compromis(?:ed|e)|suspicious|violation|rate[._:-]?limit|csrf|cors|origin|host[._:-]?policy|trusted[._:-]?proxy|replay|abuse|quarantin(?:e|ed)|incident|intrusion|malicious|expired|signature|decrypt|encrypt|key[._:-]?rotation)/i;
const ROUTINE_SIGNAL = /(?:request[._:-]?(?:received|dispatching|completed)|response[._:-]?(?:sent|finished|closed)|cache[._:-]?(?:hit|miss|get|set)|heartbeat|health|metrics|debug|tick)/i;
const SECRET_KEY = /(?:^|[_.$-])(authorization|cookie|set-cookie|password|passwd|secret|token|credential|api[_-]?key|private[_-]?key|client[_-]?secret)(?:$|[_.$-])/i;
const RUNTIME_REFERENCE_KEY = /^(?:app|application|container|server|router|socket|connection|stream|request|req|response|res|raw|client|emitter|dispatcher|manager)$/i;
const ALLOWED_HEADERS = new Set([
  'host', 'origin', 'referer', 'user-agent', 'content-type', 'content-length',
  'x-request-id', 'x-correlation-id', 'x-forwarded-for', 'x-forwarded-proto',
  'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest',
]);
const SEVERITY_WEIGHT = Object.freeze({ info: 0, low: 1, warning: 2, medium: 3, high: 4, critical: 5 });
const OVERFLOWS = new Set(['drop-new', 'drop-oldest']);

export class SecurityEventBridge {
  constructor(options = {}) {
    this.events = options.events || null;
    this.audit = options.audit || null;
    this.risk = options.risk || null;
    this.threat = options.threat || null;
    this.metrics = options.metrics || null;
    this.enabled = options.enabled !== false;
    this.patterns = freezeStrings(options.patterns, DEFAULT_PATTERNS);
    this.include = freezeStrings(options.include, []);
    this.exclude = freezeStrings(options.exclude, DEFAULT_EXCLUDES);
    this.includeRoutine = options.includeRoutine === true;
    this.minSeverity = normalizeSeverity(options.minSeverity || 'medium');
    this.application = options.application || process.env.APP_NAME || 'RawNode';
    this.environment = options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development';
    this.fingerprintKey = options.fingerprintKey || null;
    this.includeIdentityIds = options.includeIdentityIds === true;
    this.queueMaxItems = boundedInteger(options.queueMaxItems, 2_048, 1, 1_000_000);
    this.batchSize = boundedInteger(options.batchSize, 64, 1, 10_000);
    this.maxArgs = boundedInteger(options.maxArgs, 8, 1, 64);
    this.maxPayloadDepth = boundedInteger(options.maxPayloadDepth, 5, 1, 32);
    this.maxPayloadKeys = boundedInteger(options.maxPayloadKeys, 96, 1, 4_096);
    this.maxArrayItems = boundedInteger(options.maxArrayItems, 32, 1, 4_096);
    this.maxStringBytes = boundedInteger(options.maxStringBytes, 1_024, 16, 1_048_576);
    this.maxPayloadBytes = boundedInteger(options.maxPayloadBytes, 32 * 1024, 1_024, 16 * 1024 * 1024);
    this.overflow = OVERFLOWS.has(options.overflow) ? options.overflow : 'drop-new';
    this.drainOnClose = options.drainOnClose !== false;
    this.unsubscribers = [];
    this.queue = [];
    this.started = false;
    this.closing = false;
    this.closed = false;
    this._scheduled = false;
    this._draining = null;
    this._scope = new AsyncLocalStorage();
    this._globCache = new Map();
    this.stats = {
      received: 0,
      queued: 0,
      normalized: 0,
      emitted: 0,
      ignored: 0,
      dropped: 0,
      errors: 0,
      highWater: 0,
    };
  }

  start() {
    if (this.started || this.closed || !this.enabled || !this.events) return this;
    this.started = true;
    this.closing = false;

    if (typeof this.events.subscribePattern === 'function') {
      for (const pattern of this.patterns) {
        const handler = (...args) => { this.enqueue(pattern, args); };
        const handle = this.events.subscribePattern(pattern, handler, { owner: this });
        this.unsubscribers.push(toUnsubscriber(handle, () => this.events.offPattern?.(pattern, handler)));
      }
    } else if (typeof this.events.onPattern === 'function') {
      for (const pattern of this.patterns) {
        const handler = (...args) => { this.enqueue(pattern, args); };
        const handle = this.events.onPattern(pattern, handler);
        this.unsubscribers.push(toUnsubscriber(handle, () => this.events.offPattern?.(pattern, handler)));
      }
    } else if (typeof this.events.subscribeAny === 'function') {
      const handler = (name, ...args) => { this.enqueue(name, args); };
      const handle = this.events.subscribeAny(handler, { owner: this });
      this.unsubscribers.push(toUnsubscriber(handle, () => this.events.offAny?.(handler)));
    } else if (typeof this.events.onAny === 'function') {
      const handler = (name, ...args) => { this.enqueue(name, args); };
      const handle = this.events.onAny(handler);
      this.unsubscribers.push(toUnsubscriber(handle, () => this.events.offAny?.(handler)));
    } else if (typeof this.events.on === 'function') {
      for (const name of flattenEventNames()) {
        const handler = (...args) => { this.enqueue(name, args); };
        this.events.on(name, handler);
        this.unsubscribers.push(() => this.events.off?.(name, handler) || this.events.removeListener?.(name, handler));
      }
    }
    return this;
  }

  /**
   * Capture an event synchronously, reduce runtime objects to a bounded value,
   * and enqueue only the safe snapshot. Request/response/socket graphs are never
   * retained beyond the current event-dispatch call.
   */
  enqueue(name, args = []) {
    this.stats.received++;
    if (!this.enabled || this.closed || this.closing || this._scope.getStore() === this) {
      this.stats.ignored++;
      return false;
    }

    const captured = this.capture(name, args);
    if (!captured) return false;

    if (this.queue.length >= this.queueMaxItems) {
      if (this.overflow === 'drop-oldest') this.queue.shift();
      else {
        this.stats.dropped++;
        this.metrics?.inc?.('event_bridge_dropped_total', { reason: 'queue-full' });
        return false;
      }
      this.stats.dropped++;
    }

    this.queue.push(captured);
    this.stats.queued++;
    this.stats.highWater = Math.max(this.stats.highWater, this.queue.length);
    this._schedule();
    return true;
  }

  capture(name, args = []) {
    const inferred = inferEvent(name, args);
    const actualName = String(inferred.name || '').trim();
    if (!actualName || this._ignoreName(actualName)) {
      this.stats.ignored++;
      return null;
    }

    const quickPayload = firstPayload(inferred.args);
    const severity = inferSeverity(actualName, quickPayload);
    const explicitlyIncluded = this._matchesAny(actualName, this.include);
    if (!explicitlyIncluded && !this.includeRoutine && !isSecuritySignal(actualName, severity)) {
      this.stats.ignored++;
      return null;
    }
    if (!explicitlyIncluded && severityBelow(severity, this.minSeverity)) {
      this.stats.ignored++;
      return null;
    }

    const payload = summarizePayload(inferred.args, {
      fingerprintKey: this.fingerprintKey,
      maxArgs: this.maxArgs,
      maxDepth: this.maxPayloadDepth,
      maxKeys: this.maxPayloadKeys,
      maxArrayItems: this.maxArrayItems,
      maxStringBytes: this.maxStringBytes,
    });
    const payloadBytes = Buffer.byteLength(stableStringify(payload));
    const evidence = payloadBytes <= this.maxPayloadBytes
      ? payload
      : {
          kind: 'truncated-security-event-evidence',
          originalBytes: payloadBytes,
          maxBytes: this.maxPayloadBytes,
          summary: summarizeOversizedPayload(payload),
        };

    return Object.freeze({
      actualName,
      normalizedName: normalizeName(actualName),
      category: category(actualName),
      severity,
      payload: evidence,
    });
  }

  async receive(name, args = []) {
    this.stats.received++;
    if (!this.enabled || this.closed || this._scope.getStore() === this) {
      this.stats.ignored++;
      return false;
    }
    const captured = this.capture(name, args);
    if (!captured) return false;
    return await this._process(captured);
  }

  async _process(captured) {
    if (!captured || this._scope.getStore() === this) return false;
    return await this._scope.run(this, async () => {
      try {
        const payload = captured.payload || {};
        const event = new SecurityEvent({
          name: captured.normalizedName,
          category: captured.category,
          action: captured.actualName,
          outcome: inferOutcome(captured.actualName, payload),
          severity: captured.severity,
          source: { module: captured.category },
          application: { name: this.application, environment: this.environment },
          tenant: identity(payload?.tenant || payload?.tenantId, 'tenant', this.fingerprintKey, this.includeIdentityIds),
          actor: identity(payload?.actor || payload?.user || payload?.userId, 'actor', this.fingerprintKey, this.includeIdentityIds),
          subject: identity(payload?.subject || payload?.user || payload?.userId, 'subject', this.fingerprintKey, this.includeIdentityIds),
          network: payload?.network || null,
          trace: {
            requestId: payload?.requestId || payload?.trace?.requestId || payload?.request?.requestId || null,
            correlationId: payload?.correlationId || payload?.trace?.correlationId || payload?.request?.correlationId || null,
          },
          evidence: payload,
        });
        this.stats.normalized++;
        this.metrics?.inc?.('events_ingested_total', { module: event.source.module, severity: event.severity });
        await this.audit?.record?.(event);
        this.risk?.ingest?.(event);
        await this.threat?.ingest?.(event);
        this.stats.emitted++;
        return event;
      } catch (error) {
        this.stats.errors++;
        this.metrics?.inc?.('event_bridge_errors_total', { code: error?.code || 'unknown' });
        throw error;
      }
    });
  }

  _schedule() {
    if (this._scheduled || this._draining || this.closed || !this.queue.length) return;
    this._scheduled = true;
    setImmediate(() => {
      this._scheduled = false;
      void this._drain().catch(() => {});
    }).unref?.();
  }

  async _drain() {
    if (this._draining) return await this._draining;
    this._draining = (async () => {
      while (this.queue.length && !this.closed) {
        const batch = this.queue.splice(0, this.batchSize);
        for (const captured of batch) {
          try { await this._process(captured); }
          catch { /* Counted in _process. Event dispatch must remain isolated. */ }
        }
        if (this.queue.length) await yieldImmediate();
      }
    })().finally(() => {
      this._draining = null;
      if (this.queue.length && !this.closed) this._schedule();
    });
    return await this._draining;
  }

  _ignoreName(name) {
    const normalized = String(name);
    if (normalized === 'security.event' || normalized.startsWith('security.audit') || normalized.startsWith('security:')) return true;
    if (this._matchesAny(normalized, this.exclude)) return true;
    return !this.includeRoutine && ROUTINE_SIGNAL.test(normalized) && !this._matchesAny(normalized, this.include);
  }

  _matchesAny(name, patterns) {
    for (const pattern of patterns || []) {
      let expression = this._globCache.get(pattern);
      if (!expression) {
        expression = globToRegExp(pattern);
        this._globCache.set(pattern, expression);
      }
      if (expression.test(name)) return true;
    }
    return false;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      started: this.started,
      closing: this.closing,
      patterns: [...this.patterns],
      include: [...this.include],
      exclude: [...this.exclude],
      minSeverity: this.minSeverity,
      queueItems: this.queue.length,
      queueMaxItems: this.queueMaxItems,
      stats: { ...this.stats },
    };
  }

  async close(options = {}) {
    if (this.closed) return;
    this.closing = true;
    for (const off of this.unsubscribers.splice(0)) {
      try { await off?.(); } catch {}
    }
    this.started = false;
    if ((options.drain ?? this.drainOnClose) === true) await this._drain();
    else {
      this.stats.dropped += this.queue.length;
      this.queue.length = 0;
    }
    this.closed = true;
    this.closing = false;
  }
}

function inferEvent(name, args) {
  if (!String(name).includes('*')) return { name: String(name), args };
  const first = args[0];
  if (typeof first === 'string') return { name: first, args: args.slice(1) };
  if (first?.name || first?.event) return { name: first.name || first.event, args: args.length > 1 ? args.slice(1) : [first] };
  return { name: String(name), args };
}

function firstPayload(args) {
  if (!Array.isArray(args) || !args.length) return null;
  if (args.length === 1) return args[0];
  return args.find((value) => value && typeof value === 'object') || args[0];
}

function summarizePayload(args, limits) {
  const state = { seen: new WeakSet(), keys: 0 };
  if (!Array.isArray(args) || !args.length) return {};
  if (args.length === 1) return summarizeValue(args[0], limits, state, 0, 'payload');
  return {
    args: args.slice(0, limits.maxArgs).map((value, index) => summarizeValue(value, limits, state, 0, `arg${index}`)),
    ...(args.length > limits.maxArgs ? { truncatedArgs: args.length - limits.maxArgs } : {}),
  };
}

function summarizeValue(value, limits, state, depth, key) {
  if (SECRET_KEY.test(String(key))) return '[redacted]';
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string') return truncate(value, limits.maxStringBytes);
  if (typeof value === 'function') return `[function:${value.name || 'anonymous'}]`;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return summarizeError(value, limits);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return { kind: 'bytes', bytes: value.byteLength };
  if (typeof value !== 'object') return truncate(String(value), limits.maxStringBytes);
  if (state.seen.has(value)) return '[circular]';
  state.seen.add(value);
  if (isRequestLike(value)) return summarizeRequest(value, limits);
  if (isResponseLike(value)) return summarizeResponse(value);
  if (isSocketLike(value)) return summarizeSocket(value, limits.fingerprintKey);
  if (value instanceof Map) return { kind: 'map', size: value.size };
  if (value instanceof Set) return { kind: 'set', size: value.size };
  if (depth >= limits.maxDepth) return `[${constructorName(value)}:max-depth]`;
  if (Array.isArray(value)) {
    const rows = value.slice(0, limits.maxArrayItems).map((child, index) => summarizeValue(child, limits, state, depth + 1, String(index)));
    if (value.length > limits.maxArrayItems) rows.push(`[${value.length - limits.maxArrayItems} more items]`);
    return rows;
  }

  const output = {};
  const allKeys = safeKeys(value);
  const keys = allKeys.slice(0, limits.maxKeys);
  for (const childKey of keys) {
    if (++state.keys > limits.maxKeys * Math.max(1, limits.maxDepth)) {
      output.__truncated__ = true;
      break;
    }
    if (SECRET_KEY.test(childKey)) {
      output[childKey] = '[redacted]';
      continue;
    }
    const child = safeOwnValue(value, childKey);
    if (RUNTIME_REFERENCE_KEY.test(childKey)) {
      output[childKey] = child === ACCESSOR
        ? '[accessor]'
        : runtimeReference(child, childKey, limits);
      continue;
    }
    if (child === ACCESSOR) {
      output[childKey] = '[accessor]';
      continue;
    }
    output[childKey] = summarizeValue(child, limits, state, depth + 1, childKey);
  }
  if (allKeys.length > keys.length) output.__truncatedKeys__ = allKeys.length - keys.length;
  if (!isPlainObject(value)) output.__type__ = constructorName(value);
  return output;
}

const ACCESSOR = Symbol('accessor');
function safeKeys(value) {
  try { return Object.keys(value); }
  catch { return []; }
}
function safeOwnValue(value, key) {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return ACCESSOR;
    return descriptor ? descriptor.value : value[key];
  } catch { return '[unavailable]'; }
}

function isPlainObject(value) {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function constructorName(value) { return value?.constructor?.name || 'Object'; }
function isRequestLike(value) { return typeof value?.method === 'string' && (typeof value?.url === 'string' || typeof value?.originalUrl === 'string') && value?.headers && typeof value.headers === 'object'; }
function isResponseLike(value) { return Number.isFinite(Number(value?.statusCode)) && (typeof value?.setHeader === 'function' || typeof value?.end === 'function'); }
function isSocketLike(value) { return (typeof value?.write === 'function' || typeof value?.destroy === 'function') && (value?.remoteAddress || value?._peername || value?.localAddress); }

function summarizeRequest(req, limits) {
  const headers = summarizeHeaders(req.headers, limits);
  const remoteAddress = req.ip || req.remoteAddress || req.socket?.remoteAddress || req.connection?.remoteAddress || null;
  return {
    kind: 'http-request',
    method: truncate(req.method || 'GET', 32),
    path: truncate(req.originalUrl || req.url || req.path || '/', limits.maxStringBytes),
    route: truncate(req.route?.name || req.routeName || req.matchedRoute?.name || '', 256) || null,
    requestId: truncate(req.requestId || req.id || headers['x-request-id'] || '', 256) || null,
    correlationId: truncate(req.correlationId || headers['x-correlation-id'] || '', 256) || null,
    headers,
    network: remoteAddress
      ? { ipFingerprint: fingerprint(remoteAddress, { key: limits.fingerprintKey, domain: 'rawnode:security:event:http-ip:v1' }) }
      : null,
  };
}
function summarizeHeaders(headers, limits) {
  const output = {};
  for (const [rawName, rawValue] of Object.entries(headers || {})) {
    const name = String(rawName).toLowerCase();
    if (!ALLOWED_HEADERS.has(name)) continue;
    output[name] = truncate(Array.isArray(rawValue) ? rawValue.join(',') : String(rawValue ?? ''), limits.maxStringBytes);
  }
  return output;
}
function summarizeResponse(res) {
  return {
    kind: 'http-response',
    statusCode: Number(res.statusCode) || null,
    headersSent: res.headersSent === true,
    finished: res.finished === true || res.writableEnded === true,
  };
}
function summarizeSocket(socket, key) {
  const remoteAddress = socket.remoteAddress || socket._peername?.address || null;
  return {
    kind: 'socket',
    remoteFingerprint: remoteAddress ? fingerprint(remoteAddress, { key, domain: 'rawnode:security:event:socket-ip:v1' }) : null,
    remotePort: Number(socket.remotePort || socket._peername?.port) || null,
    encrypted: socket.encrypted === true,
    destroyed: socket.destroyed === true,
  };
}
function summarizeError(error, limits) {
  return {
    kind: 'error',
    name: truncate(error.name || 'Error', 128),
    code: truncate(error.code || '', 128) || null,
    message: truncate(error.message || String(error), limits.maxStringBytes),
    status: Number(error.status || error.statusCode) || null,
    retryable: error.retryable === true,
  };
}
function runtimeReference(value, key, limits) {
  if (value == null) return null;
  if (key === 'req' || key === 'request') return isRequestLike(value) ? summarizeRequest(value, limits) : '[request-reference]';
  if (key === 'res' || key === 'response') return isResponseLike(value) ? summarizeResponse(value) : '[response-reference]';
  if (key === 'socket' || key === 'connection') return isSocketLike(value) ? summarizeSocket(value, limits?.fingerprintKey) : '[socket-reference]';
  return `[${constructorName(value)}-reference]`;
}
function summarizeOversizedPayload(payload) {
  if (!payload || typeof payload !== 'object') return { type: typeof payload };
  return {
    kind: payload.kind || payload.__type__ || 'object',
    keys: Object.keys(payload).slice(0, 32),
    request: payload.request?.kind === 'http-request' ? payload.request : undefined,
    error: payload.error?.kind === 'error' ? payload.error : undefined,
  };
}

function normalizeName(name) { return String(name).replace(/:/g, '.'); }
function category(name) { return String(name).split(/[.:]/)[0] || 'security'; }
function inferOutcome(name, payload) {
  const value = String(name).toLowerCase();
  if (/failed|denied|rejected|invalid|error|revoked|blocked|expired|tamper/.test(value)) return 'failure';
  if (/allowed|success|verified|authenticated|granted|resolved/.test(value)) return 'success';
  return payload?.outcome || 'observed';
}
function inferSeverity(name, payload) {
  const supplied = payload && typeof payload === 'object'
    ? safeOwnValue(payload, 'severity')
    : null;
  if (supplied !== ACCESSOR && supplied) return normalizeSeverity(supplied);
  const value = String(name).toLowerCase();
  if (/compromised|tamper|attack|breach|intrusion|malicious/.test(value)) return 'critical';
  if (/denied|revoked|forbidden|unauthori[sz]ed|invalid|rejected|blocked|signature|decrypt/.test(value)) return 'high';
  if (/failed|failure|timeout|rate.?limit|expired|error/.test(value)) return 'medium';
  return 'info';
}
function isSecuritySignal(name, severity) { return SEVERITY_WEIGHT[severity] >= SEVERITY_WEIGHT.high || SECURITY_SIGNAL.test(String(name)); }
function normalizeSeverity(value) {
  const normalized = String(value || 'info').toLowerCase();
  return Object.prototype.hasOwnProperty.call(SEVERITY_WEIGHT, normalized) ? normalized : 'info';
}
function severityBelow(value, minimum) { return (SEVERITY_WEIGHT[normalizeSeverity(value)] || 0) < (SEVERITY_WEIGHT[normalizeSeverity(minimum)] || 0); }
function identity(value, domain, key, includeIds) {
  if (!value) return null;
  const source = typeof value === 'object' ? value : { id: value };
  const id = source.id || source._id || source.userId || source.tenantId || null;
  const output = {
    type: source.type || domain || null,
    fingerprint: source.fingerprint || fingerprint(id, { key, domain: `rawnode:security:event:${domain}:v1` }),
  };
  if (includeIds && id != null) output.id = String(id);
  return output;
}
function flattenEventNames() { return ['auth.login.failed', 'auth.login.succeeded', 'access.denied', 'jwt.revoked', 'session.revoked', 'http.rate_limit.exceeded', 'websocket.origin.rejected', 'tcp.peer.rejected', 'udp.replay.rejected']; }
function freezeStrings(value, fallback) { return Object.freeze((Array.isArray(value) ? value : fallback).map((entry) => String(entry).trim()).filter(Boolean)); }
function boundedInteger(value, fallback, minimum, maximum) { const number = Number(value); return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : fallback; }
function truncate(value, maxBytes) {
  const text = String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
  if (Buffer.byteLength(text) <= maxBytes) return text;
  return `${Buffer.from(text).subarray(0, maxBytes).toString('utf8')}…[truncated]`;
}
function toUnsubscriber(handle, fallback) {
  if (typeof handle === 'function') return handle;
  for (const method of ['unsubscribe', 'dispose', 'close', 'off']) {
    if (typeof handle?.[method] === 'function') return () => handle[method]();
  }
  return fallback;
}
function globToRegExp(pattern) {
  const source = String(pattern || '')
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^.:]*')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${source}$`, 'i');
}

export { DEFAULT_PATTERNS as SECURITY_EVENT_PATTERNS, DEFAULT_EXCLUDES as SECURITY_EVENT_EXCLUDES };
export default SecurityEventBridge;
