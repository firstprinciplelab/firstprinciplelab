'use strict';

// src/ws/core/handshake.js

import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

import { WS_MAGIC_STRING, WS_VERSION } from './constants.js';
import { negotiatePerMessageDeflate } from './compressor.js';

/**
 * RawNode WebSocket Handshake Core
 * ---------------------------------------------------------------------------
 * Production-grade RFC6455 upgrade handler.
 *
 * Goals:
 * - zero external dependencies
 * - strict WebSocket key validation
 * - strict token-based Upgrade / Connection checks
 * - bounded header / protocol / extension parsing
 * - enterprise origin policy support
 * - optional sync rate-limiter hook
 * - optional subprotocol negotiation
 * - safe permessage-deflate negotiation bridge
 * - observable accept/reject lifecycle hooks
 * - backward-compatible return contract: string|null
 */

export const WS_HANDSHAKE_ERROR = Object.freeze({
  SOCKET_NOT_WRITABLE: 'WS_HANDSHAKE_SOCKET_NOT_WRITABLE',
  HEADER_TOO_LARGE: 'WS_HANDSHAKE_HEADER_TOO_LARGE',
  HEAD_TOO_LARGE: 'WS_HANDSHAKE_HEAD_TOO_LARGE',

  METHOD_NOT_ALLOWED: 'WS_HANDSHAKE_METHOD_NOT_ALLOWED',
  BAD_UPGRADE: 'WS_HANDSHAKE_BAD_UPGRADE',
  BAD_CONNECTION: 'WS_HANDSHAKE_BAD_CONNECTION',
  BAD_KEY: 'WS_HANDSHAKE_BAD_KEY',
  BAD_VERSION: 'WS_HANDSHAKE_BAD_VERSION',

  BAD_ORIGIN: 'WS_HANDSHAKE_BAD_ORIGIN',
  BAD_PROTOCOL: 'WS_HANDSHAKE_BAD_PROTOCOL',
  BAD_EXTENSION: 'WS_HANDSHAKE_BAD_EXTENSION',

  RATE_LIMITED: 'WS_HANDSHAKE_RATE_LIMITED',
  INTERNAL_ERROR: 'WS_HANDSHAKE_INTERNAL_ERROR'
});

export const DEFAULT_HANDSHAKE_LIMITS = Object.freeze({
  maxHeaderBytes: 16 * 1024,
  maxKeyHeaderBytes: 256,
  maxProtocolHeaderBytes: 4 * 1024,
  maxExtensionHeaderBytes: 8 * 1024,
  maxInitialHeadBytes: 64 * 1024,

  maxProtocols: 64,
  maxProtocolBytes: 128,
  maxOriginBytes: 2048
});

const HTTP_REASON = Object.freeze({
  400: 'Bad Request',
  403: 'Forbidden',
  413: 'Payload Too Large',
  426: 'Upgrade Required',
  429: 'Too Many Requests',
  500: 'Internal Server Error'
});

/**
 * A Sec-WebSocket-Key is exactly 16 random bytes encoded as base64.
 * 16 bytes => 24 base64 characters with "==" padding.
 */
const SEC_WS_KEY_RE = /^[A-Za-z0-9+/]{22}==$/;

/**
 * RFC-ish HTTP token.
 * Used for Connection tokens and Sec-WebSocket-Protocol values.
 */
const HTTP_TOKEN_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

const FORBIDDEN_ACCEPT_HEADER_NAMES = new Set([
  'connection',
  'upgrade',
  'sec-websocket-accept',
  'sec-websocket-extensions',
  'sec-websocket-protocol'
]);

export class WebSocketHandshakeError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'WebSocketHandshakeError';
    this.code = options.code || WS_HANDSHAKE_ERROR.INTERNAL_ERROR;
    this.statusCode = options.statusCode || 400;
    this.details = options.details || null;
  }
}

/**
 * Handles the HTTP Upgrade with security checks.
 *
 * Backward-compatible contract:
 * - returns negotiated extension header string on success
 * - returns null on failure
 *
 * Metadata is attached to:
 * - req.rawnodeWebSocket
 * - socket.__rawnodeWsHandshake
 *
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:net').Socket} socket
 * @param {Buffer} head
 * @param {Object} options
 * @returns {string|null}
 */
export function handleUpgrade(req, socket, head, options = {}) {
  const opts = normalizeHandshakeOptions(options);
  const startedAt = Date.now();

  const meta = {
    accepted: false,
    at: startedAt,
    method: String(req?.method || ''),
    url: String(req?.url || ''),
    path: safePathname(req?.url),
    remoteAddress: remoteAddress(req, socket),
    origin: '',
    protocol: '',
    extensions: '',
    durationMs: 0
  };

  try {
    if (!isSocketUsable(socket)) {
      safeDestroy(socket);
      emitHandshake(opts, 'reject', {
        ...meta,
        code: WS_HANDSHAKE_ERROR.SOCKET_NOT_WRITABLE,
        statusCode: 400,
        reason: 'Socket is not readable/writable'
      });
      return null;
    }

    const headers = req?.headers || Object.create(null);
    const headerBytes = measureHeaderBytes(headers);

    if (headerBytes > opts.limits.maxHeaderBytes) {
      return rejectHandshake(socket, opts, meta, 413, WS_HANDSHAKE_ERROR.HEADER_TOO_LARGE, {
        'X-RawNode-WS-Error': WS_HANDSHAKE_ERROR.HEADER_TOO_LARGE
      });
    }

    if (head && head.length > opts.limits.maxInitialHeadBytes) {
      return rejectHandshake(socket, opts, meta, 413, WS_HANDSHAKE_ERROR.HEAD_TOO_LARGE, {
        'X-RawNode-WS-Error': WS_HANDSHAKE_ERROR.HEAD_TOO_LARGE
      });
    }

    if (String(req?.method || '').toUpperCase() !== 'GET') {
      return rejectHandshake(socket, opts, meta, 400, WS_HANDSHAKE_ERROR.METHOD_NOT_ALLOWED);
    }

    const upgrade = header(headers, 'upgrade');
    if (!hasHeaderToken(upgrade, 'websocket')) {
      return rejectHandshake(socket, opts, meta, 400, WS_HANDSHAKE_ERROR.BAD_UPGRADE);
    }

    const connection = header(headers, 'connection');
    if (!hasHeaderToken(connection, 'upgrade')) {
      return rejectHandshake(socket, opts, meta, 400, WS_HANDSHAKE_ERROR.BAD_CONNECTION);
    }

    const key = normalizeWebSocketKey(header(headers, 'sec-websocket-key'), opts);
    if (!key) {
      return rejectHandshake(socket, opts, meta, 400, WS_HANDSHAKE_ERROR.BAD_KEY);
    }

    const version = header(headers, 'sec-websocket-version').trim();
    if (version !== WS_VERSION) {
      return rejectHandshake(
        socket,
        opts,
        meta,
        426,
        WS_HANDSHAKE_ERROR.BAD_VERSION,
        { 'Sec-WebSocket-Version': WS_VERSION }
      );
    }

    const origin = header(headers, 'origin').trim();
    meta.origin = origin;

    if (!isOriginAllowed(origin, req, socket, opts)) {
      return rejectHandshake(socket, opts, meta, 403, WS_HANDSHAKE_ERROR.BAD_ORIGIN);
    }

    if (!isRateLimitAllowed(req, socket, meta, opts)) {
      return rejectHandshake(socket, opts, meta, 429, WS_HANDSHAKE_ERROR.RATE_LIMITED);
    }

    const requestedProtocols = parseProtocolList(
      header(headers, 'sec-websocket-protocol'),
      opts
    );

    const selectedProtocol = selectSubprotocol(requestedProtocols, req, socket, opts);
    if (selectedProtocol) meta.protocol = selectedProtocol;

    const negotiatedExtensions = negotiateExtensions(headers, opts);
    if (negotiatedExtensions) meta.extensions = negotiatedExtensions;

    const acceptKey = generateAcceptKey(key);

    const responseHeaders = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey}`
    ];

    if (selectedProtocol) {
      responseHeaders.push(`Sec-WebSocket-Protocol: ${selectedProtocol}`);
    }

    if (negotiatedExtensions) {
      responseHeaders.push(`Sec-WebSocket-Extensions: ${negotiatedExtensions}`);
    }

    appendAcceptedHeaders(responseHeaders, resolveAcceptedHeaders(opts, req, meta));

    responseHeaders.push('\r\n');

    socket.write(responseHeaders.join('\r\n'));

    meta.accepted = true;
    meta.durationMs = Date.now() - startedAt;

    attachHandshakeMeta(req, socket, meta);
    emitHandshake(opts, 'accept', meta);

    return negotiatedExtensions;
  } catch (error) {
    emitHandshake(opts, 'error', {
      ...meta,
      error,
      message: error?.message || String(error),
      code: error?.code || WS_HANDSHAKE_ERROR.INTERNAL_ERROR,
      statusCode: error?.statusCode || 500
    });

    return rejectHandshake(
      socket,
      opts,
      meta,
      error?.statusCode || 500,
      error?.code || WS_HANDSHAKE_ERROR.INTERNAL_ERROR
    );
  }
}

/**
 * Compute RFC6455 Sec-WebSocket-Accept.
 *
 * @param {string} clientKey
 * @returns {string}
 */
export function generateAcceptKey(clientKey) {
  return createHash('sha1')
    .update(String(clientKey) + WS_MAGIC_STRING)
    .digest('base64');
}

/**
 * Low-level abort helper.
 * Kept exported for tests and advanced integrations.
 *
 * @param {import('node:net').Socket} socket
 * @param {number} code
 * @param {string} message
 * @param {Object} extraHeaders
 * @param {Object} options
 */
export function abortHandshake(socket, code, message, extraHeaders = {}, options = {}) {
  const statusCode = Number.isFinite(Number(code)) ? Math.trunc(Number(code)) : 400;
  const reason = safeReasonPhrase(message || HTTP_REASON[statusCode] || 'Bad Request');

  const body = options.errorBody === false
    ? ''
    : `${statusCode} ${reason}\n`;

  const headers = [
    `HTTP/1.1 ${statusCode} ${reason}`,
    'Connection: close',
    'Cache-Control: no-store',
    'X-Content-Type-Options: nosniff',
    'Content-Type: text/plain; charset=utf-8',
    `Content-Length: ${Buffer.byteLength(body)}`
  ];

  appendAbortHeaders(headers, extraHeaders);

  headers.push('\r\n');

  const response = headers.join('\r\n') + body;

  try {
    if (!socket || socket.destroyed) return;

    socket.end(response, () => {
      safeDestroy(socket);
    });
  } catch {
    safeDestroy(socket);
  }
}

/**
 * Read metadata attached by handleUpgrade().
 *
 * @param {object} target req or socket
 * @returns {object|null}
 */
export function getHandshakeMeta(target) {
  return target?.rawnodeWebSocket || target?.__rawnodeWsHandshake || null;
}

// -----------------------------------------------------------------------------
// Normalization
// -----------------------------------------------------------------------------

function normalizeHandshakeOptions(options = {}) {
  const raw = options && typeof options === 'object'
    ? options
    : Object.create(null);

  const configuredLimits =
    raw.limits && typeof raw.limits === 'object'
      ? raw.limits
      : Object.create(null);

  const limits = {
    ...DEFAULT_HANDSHAKE_LIMITS,
    ...configuredLimits
  };

  for (const key of Object.keys(DEFAULT_HANDSHAKE_LIMITS)) {
    limits[key] = toPositiveInt(limits[key], DEFAULT_HANDSHAKE_LIMITS[key]);
  }

  return {
    ...raw,
    limits,

    allowedOrigins:
      raw.allowedOrigins ??
      raw.origins ??
      raw.origin?.allowed ??
      raw.origin?.allow ??
      null,

    deniedOrigins:
      raw.deniedOrigins ??
      raw.denyOrigins ??
      raw.origin?.denied ??
      raw.origin?.deny ??
      null,

    allowMissingOrigin:
      raw.allowMissingOrigin ??
      raw.origin?.allowMissing ??
      false,

    sameOriginOnly:
      raw.sameOriginOnly ??
      raw.origin?.sameOriginOnly ??
      false,

    trustProxy:
      raw.trustProxy ??
      false
  };
}

function toPositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.trunc(n);
}

// -----------------------------------------------------------------------------
// Header helpers
// -----------------------------------------------------------------------------

function header(headers, name) {
  if (!headers) return '';

  const lower = String(name || '').toLowerCase();
  const value = headers[lower] ?? headers[name];

  if (Array.isArray(value)) return value.join(',');
  if (value == null) return '';

  return String(value);
}

function hasHeaderToken(value, token) {
  const expected = String(token || '').toLowerCase();

  return String(value || '')
    .split(',')
    .some((part) => part.trim().toLowerCase() === expected);
}

function measureHeaderBytes(headers) {
  if (!headers || typeof headers !== 'object') return 0;

  let bytes = 0;

  for (const [name, value] of Object.entries(headers)) {
    bytes += Buffer.byteLength(String(name));

    if (Array.isArray(value)) {
      for (const item of value) {
        bytes += Buffer.byteLength(String(item));
      }
    } else if (value != null) {
      bytes += Buffer.byteLength(String(value));
    }
  }

  return bytes;
}

function normalizeWebSocketKey(value, opts) {
  const key = String(value || '').trim();

  if (!key) return null;
  if (Buffer.byteLength(key) > opts.limits.maxKeyHeaderBytes) return null;
  if (key.includes(',')) return null;
  if (!SEC_WS_KEY_RE.test(key)) return null;

  let decoded;
  try {
    decoded = Buffer.from(key, 'base64');
  } catch {
    return null;
  }

  if (decoded.length !== 16) return null;

  return key;
}

function parseProtocolList(value, opts) {
  const raw = String(value || '').trim();
  if (!raw) return [];

  if (Buffer.byteLength(raw) > opts.limits.maxProtocolHeaderBytes) {
    throw new WebSocketHandshakeError('Sec-WebSocket-Protocol header is too large', {
      code: WS_HANDSHAKE_ERROR.BAD_PROTOCOL,
      statusCode: 400
    });
  }

  const out = [];
  const seen = new Set();
  const parts = raw.split(',');

  for (const part of parts) {
    const protocol = part.trim();

    if (!protocol) {
      throw new WebSocketHandshakeError('Invalid empty WebSocket subprotocol token', {
        code: WS_HANDSHAKE_ERROR.BAD_PROTOCOL,
        statusCode: 400
      });
    }

    if (Buffer.byteLength(protocol) > opts.limits.maxProtocolBytes) {
      throw new WebSocketHandshakeError('WebSocket subprotocol token is too large', {
        code: WS_HANDSHAKE_ERROR.BAD_PROTOCOL,
        statusCode: 400
      });
    }

    if (!HTTP_TOKEN_RE.test(protocol)) {
      throw new WebSocketHandshakeError('Invalid WebSocket subprotocol token', {
        code: WS_HANDSHAKE_ERROR.BAD_PROTOCOL,
        statusCode: 400
      });
    }

    if (!seen.has(protocol)) {
      seen.add(protocol);
      out.push(protocol);
    }

    if (out.length > opts.limits.maxProtocols) {
      throw new WebSocketHandshakeError('Too many WebSocket subprotocols requested', {
        code: WS_HANDSHAKE_ERROR.BAD_PROTOCOL,
        statusCode: 400
      });
    }
  }

  return out;
}

// -----------------------------------------------------------------------------
// Origin policy
// -----------------------------------------------------------------------------

function isOriginAllowed(origin, req, socket, opts) {
  const allowed = opts.allowedOrigins;
  const denied = opts.deniedOrigins;

  if (!origin) {
    if (allowed == null && !opts.sameOriginOnly) return true;
    return opts.allowMissingOrigin === true;
  }

  if (Buffer.byteLength(origin) > opts.limits.maxOriginBytes) {
    return false;
  }

  if (origin.includes(',')) return false;

  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  if (matchesOriginRule(denied, normalized, req, socket, opts)) {
    return false;
  }

  if (opts.sameOriginOnly && !isSameOrigin(normalized, req, socket, opts)) {
    return false;
  }

  if (allowed == null) return true;

  return matchesOriginRule(allowed, normalized, req, socket, opts);
}

function normalizeOrigin(origin) {
  const raw = String(origin || '').trim();

  if (!raw) return '';
  if (raw === 'null') return 'null';

  try {
    const url = new URL(raw);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return '';
    }

    return url.origin;
  } catch {
    return '';
  }
}

function matchesOriginRule(rules, origin, req, socket, opts) {
  if (rules == null) return false;

  if (typeof rules === 'function') {
    try {
      return rules(origin, req, socket, opts) === true;
    } catch {
      return false;
    }
  }

  if (rules === true || rules === '*') return true;

  const list = normalizeRuleList(rules);

  for (const rule of list) {
    if (rule === true || rule === '*') return true;

    if (rule instanceof RegExp) {
      if (rule.test(origin)) return true;
      continue;
    }

    if (rule instanceof URL) {
      if (rule.origin === origin) return true;
      continue;
    }

    const value = String(rule || '').trim();
    if (!value) continue;

    if (value === '*') return true;

    if (value.includes('*')) {
      if (wildcardOriginMatch(value, origin)) return true;
      continue;
    }

    const normalized = normalizeOrigin(value);
    if ((normalized || value) === origin) return true;
  }

  return false;
}

function normalizeRuleList(rules) {
  if (Array.isArray(rules)) return rules;
  if (rules instanceof Set) return Array.from(rules);

  if (typeof rules === 'string') {
    return rules
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
  }

  return [rules];
}

function wildcardOriginMatch(pattern, origin) {
  const escaped = String(pattern)
    .trim()
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');

  return new RegExp(`^${escaped}$`, 'i').test(origin);
}

function isSameOrigin(origin, req, socket, opts) {
  const host = header(req?.headers, 'host').trim();
  if (!host) return false;

  const proto = effectiveProto(req, socket, opts);

  try {
    return new URL(`${proto}://${host}`).origin === origin;
  } catch {
    return false;
  }
}

function effectiveProto(req, socket, opts) {
  if (opts.trustProxy) {
    const forwarded = header(req?.headers, 'x-forwarded-proto')
      .split(',')[0]
      .trim()
      .toLowerCase();

    if (forwarded === 'https' || forwarded === 'http') return forwarded;
  }

  return socket?.encrypted ? 'https' : 'http';
}

// -----------------------------------------------------------------------------
// Subprotocols
// -----------------------------------------------------------------------------

function selectSubprotocol(requested, req, socket, opts) {
  if (!requested.length) return '';

  const selector = opts.selectProtocol || opts.protocolSelector;

  if (typeof selector === 'function') {
    const selected = selector(requested.slice(), req, socket);

    if (selected == null || selected === false || selected === '') return '';

    const protocol = String(selected);

    if (!requested.includes(protocol) || !HTTP_TOKEN_RE.test(protocol)) {
      throw new WebSocketHandshakeError('Server selected an invalid WebSocket subprotocol', {
        code: WS_HANDSHAKE_ERROR.BAD_PROTOCOL,
        statusCode: 400
      });
    }

    return protocol;
  }

  const allowed =
    opts.protocols ??
    opts.allowedProtocols ??
    opts.subprotocols ??
    null;

  if (allowed === true) return requested[0];
  if (allowed == null) return '';

  const allowedSet = new Set(normalizeRuleList(allowed).map(String));

  for (const protocol of requested) {
    if (allowedSet.has(protocol)) return protocol;
  }

  return '';
}

// -----------------------------------------------------------------------------
// Extension negotiation
// -----------------------------------------------------------------------------

function negotiateExtensions(headers, opts) {
  if (!opts.compress) return '';

  const requested = header(headers, 'sec-websocket-extensions').trim();
  if (!requested) return '';

  if (Buffer.byteLength(requested) > opts.limits.maxExtensionHeaderBytes) {
    throw new WebSocketHandshakeError('Sec-WebSocket-Extensions header is too large', {
      code: WS_HANDSHAKE_ERROR.BAD_EXTENSION,
      statusCode: 400
    });
  }

  const compressionOptions = {
    maxPayload: opts.maxPayload,
    ...(opts.compression || opts.perMessageDeflate || {})
  };

  const negotiation = negotiatePerMessageDeflate(requested, compressionOptions);

  if (!negotiation) return '';

  if (negotiation.error) {
    throw new WebSocketHandshakeError('Invalid permessage-deflate negotiation', {
      code: WS_HANDSHAKE_ERROR.BAD_EXTENSION,
      statusCode: 400,
      details: negotiation.error
    });
  }

  if (!negotiation.accepted) return '';

  return String(negotiation.header || negotiation.extension || '').trim();
}

// -----------------------------------------------------------------------------
// Rate limiting / observability / metadata
// -----------------------------------------------------------------------------

function isRateLimitAllowed(req, socket, meta, opts) {
  const limiter =
    opts.handshakeLimiter ||
    opts.rateLimiter ||
    opts.limiter ||
    null;

  if (!limiter) return true;

  try {
    if (typeof limiter === 'function') {
      return limiter(req, socket, meta) !== false;
    }

    if (typeof limiter.allow === 'function') {
      const result = limiter.allow(req, socket, meta);
      if (typeof result === 'boolean') return result;
      if (result && typeof result === 'object' && result.allowed === false) return false;
      return true;
    }

    if (typeof limiter.check === 'function') {
      const result = limiter.check(req, socket, meta);
      if (typeof result === 'boolean') return result;
      if (result && typeof result === 'object' && result.allowed === false) return false;
      return true;
    }
  } catch {
    return false;
  }

  return true;
}

function attachHandshakeMeta(req, socket, meta) {
  const frozen = Object.freeze({ ...meta });

  try {
    req.rawnodeWebSocket = frozen;
  } catch {}

  try {
    Object.defineProperty(socket, '__rawnodeWsHandshake', {
      value: frozen,
      configurable: true
    });
  } catch {
    try {
      socket.__rawnodeWsHandshake = frozen;
    } catch {}
  }
}

function emitHandshake(opts, event, payload) {
  try {
    if (typeof opts.onHandshake === 'function') {
      opts.onHandshake(event, payload);
    }
  } catch {}

  try {
    const hook = opts.hooks?.handshake || opts.hooks?.wsHandshake;
    if (typeof hook === 'function') {
      hook(event, payload);
    }
  } catch {}

  try {
    if (event === 'accept') {
      opts.logger?.debug?.('[RawNode WS] handshake accepted', payload);
    } else if (event === 'reject') {
      opts.logger?.warn?.('[RawNode WS] handshake rejected', payload);
    } else {
      opts.logger?.error?.('[RawNode WS] handshake error', payload);
    }
  } catch {}

  try {
    const metrics = opts.metrics;
    if (metrics && typeof metrics.increment === 'function') {
      metrics.increment(`ws.handshake.${event}`, 1, {
        code: payload?.code,
        statusCode: payload?.statusCode
      });
    }
  } catch {}
}

// -----------------------------------------------------------------------------
// Response helpers
// -----------------------------------------------------------------------------

function rejectHandshake(socket, opts, meta, statusCode, errorCode, extraHeaders = {}) {
  const code = Number.isFinite(Number(statusCode)) ? Math.trunc(Number(statusCode)) : 400;
  const reason = HTTP_REASON[code] || 'Bad Request';

  const payload = {
    ...meta,
    accepted: false,
    durationMs: Date.now() - meta.at,
    code: errorCode,
    statusCode: code,
    reason
  };

  emitHandshake(opts, 'reject', payload);

  abortHandshake(
    socket,
    code,
    reason,
    {
      ...extraHeaders,
      'X-RawNode-WS-Error': errorCode
    },
    opts
  );

  return null;
}

function resolveAcceptedHeaders(opts, req, meta) {
  const headers = opts.acceptHeaders ?? opts.headers ?? null;

  if (typeof headers === 'function') {
    try {
      return headers(req, meta) || null;
    } catch {
      return null;
    }
  }

  return headers;
}

function appendAcceptedHeaders(lines, headers) {
  if (!headers || typeof headers !== 'object') return;

  for (const [name, value] of Object.entries(headers)) {
    const normalizedName = String(name || '').trim();

    if (!HTTP_TOKEN_RE.test(normalizedName)) continue;
    if (FORBIDDEN_ACCEPT_HEADER_NAMES.has(normalizedName.toLowerCase())) continue;

    appendHeaderValue(lines, normalizedName, value);
  }
}

function appendAbortHeaders(lines, headers) {
  if (!headers || typeof headers !== 'object') return;

  for (const [name, value] of Object.entries(headers)) {
    const normalizedName = String(name || '').trim();

    if (!HTTP_TOKEN_RE.test(normalizedName)) continue;
    appendHeaderValue(lines, normalizedName, value);
  }
}

function appendHeaderValue(lines, name, value) {
  if (Array.isArray(value)) {
    for (const item of value) appendHeaderValue(lines, name, item);
    return;
  }

  if (value == null || value === false) return;

  const normalizedValue = String(value)
    .replace(/[\r\n]/g, '')
    .trim();

  lines.push(`${name}: ${normalizedValue}`);
}

function safeReasonPhrase(value) {
  const text = String(value || 'Bad Request').replace(/[\r\n]/g, '').trim();
  return text || 'Bad Request';
}

// -----------------------------------------------------------------------------
// Socket / request helpers
// -----------------------------------------------------------------------------

function isSocketUsable(socket) {
  return !!(
    socket &&
    socket.readable !== false &&
    socket.writable !== false &&
    socket.destroyed !== true
  );
}

function safeDestroy(socket) {
  try {
    socket?.destroy?.();
  } catch {}
}

function remoteAddress(req, socket) {
  return (
    req?.socket?.remoteAddress ||
    socket?.remoteAddress ||
    ''
  );
}

function safePathname(reqUrl) {
  try {
    return new URL(String(reqUrl || '/'), 'http://localhost').pathname || '/';
  } catch {
    return '/';
  }
}
