'use strict';

// src/ws/ice/stun.js

import { EventEmitter } from 'node:events';
import { createSocket } from 'node:dgram';
import { randomBytes } from 'node:crypto';

/**
 * RawNode STUN Server
 * ---------------------------------------------------------------------------
 * Enterprise-grade RFC5389 Binding server for RawNode WebRTC / ICE flows.
 *
 * Compatibility preserved:
 * - new StunServer(options)
 * - stun.attach(rawNodeUdpServerOrDgramSocket)
 * - stun.detach(udp?)
 * - SocketIOSkin.attachStun(udpServerOrSocket)
 *
 * Production upgrades:
 * - IPv4 + IPv6 XOR-MAPPED-ADDRESS
 * - RFC5389 header/attribute parsing
 * - Binding Success + Binding Error responses
 * - optional FINGERPRINT generation + request validation
 * - unknown comprehension-required attribute handling
 * - packet-size limits
 * - per-IP fixed-window rate limiting
 * - multi-transport attach/detach
 * - owned dgram listen()
 * - close()
 * - snapshots/metrics/events
 * - logger/events/hooks
 * - optional allowRequest authorization hook
 *
 * Important:
 * This is STUN, not TURN relay. TURN should live in its own module because it
 * allocates relays, permissions, channels, credentials, quotas, and bandwidth
 * accounting. This file intentionally keeps STUN fast, small, and safe.
 */

export const STUN_VERSION = '2.0.0';

export const STUN_HEADER_LEN = 20;
export const STUN_MAGIC_COOKIE = 0x2112A442;
export const STUN_FINGERPRINT_XOR = 0x5354554e;

export const STUN_TYPE = Object.freeze({
  BINDING_REQUEST: 0x0001,
  BINDING_INDICATION: 0x0011,
  BINDING_SUCCESS_RESPONSE: 0x0101,
  BINDING_ERROR_RESPONSE: 0x0111
});

export const STUN_ATTR = Object.freeze({
  MAPPED_ADDRESS: 0x0001,
  USERNAME: 0x0006,
  MESSAGE_INTEGRITY: 0x0008,
  ERROR_CODE: 0x0009,
  UNKNOWN_ATTRIBUTES: 0x000a,
  REALM: 0x0014,
  NONCE: 0x0015,
  XOR_MAPPED_ADDRESS: 0x0020,

  PRIORITY: 0x0024,
  USE_CANDIDATE: 0x0025,
  ICE_CONTROLLED: 0x8029,
  ICE_CONTROLLING: 0x802a,

  SOFTWARE: 0x8022,
  ALTERNATE_SERVER: 0x8023,
  FINGERPRINT: 0x8028,
  RESPONSE_ORIGIN: 0x802b,
  OTHER_ADDRESS: 0x802c
});

export const STUN_ERROR = Object.freeze({
  TRY_ALTERNATE: 300,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  UNKNOWN_ATTRIBUTE: 420,
  STALE_NONCE: 438,
  SERVER_ERROR: 500
});

export const STUN_ERROR_REASON = Object.freeze({
  300: 'Try Alternate',
  400: 'Bad Request',
  401: 'Unauthorized',
  420: 'Unknown Attribute',
  438: 'Stale Nonce',
  500: 'Server Error'
});

const KNOWN_ATTRS = new Set(Object.values(STUN_ATTR));

const DEFAULT_OPTIONS = Object.freeze({
  software: 'RawNode STUN',
  strict: true,

  fingerprint: true,
  validateFingerprint: true,

  mappedAddress: false,

  maxPacketBytes: 2048,

  rateLimit: {
    enabled: true,
    windowMs: 1000,
    maxPerWindow: 240,
    maxKeys: 8192
  },

  allowPrivateAddresses: true,

  logger: null,
  metrics: null,
  events: null,
  hooks: null,

  debug: false
});

function now() {
  return Date.now();
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toPositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.trunc(n);
}

function normalizeOptions(options = {}) {
  const raw = isPlainObject(options) ? options : Object.create(null);

  const rateRaw = raw.rateLimit === false
    ? { enabled: false }
    : isPlainObject(raw.rateLimit)
      ? raw.rateLimit
      : DEFAULT_OPTIONS.rateLimit;

  return {
    ...DEFAULT_OPTIONS,
    ...raw,

    software: String(raw.software || DEFAULT_OPTIONS.software),
    strict: raw.strict !== false,

    fingerprint: raw.fingerprint !== false,
    validateFingerprint: raw.validateFingerprint !== false,

    mappedAddress: raw.mappedAddress === true,

    maxPacketBytes: toPositiveInt(raw.maxPacketBytes, DEFAULT_OPTIONS.maxPacketBytes),

    rateLimit: {
      enabled: rateRaw.enabled !== false,
      windowMs: toPositiveInt(rateRaw.windowMs, DEFAULT_OPTIONS.rateLimit.windowMs),
      maxPerWindow: toPositiveInt(rateRaw.maxPerWindow, DEFAULT_OPTIONS.rateLimit.maxPerWindow),
      maxKeys: toPositiveInt(rateRaw.maxKeys, DEFAULT_OPTIONS.rateLimit.maxKeys)
    },

    allowPrivateAddresses: raw.allowPrivateAddresses !== false,

    hooks: isPlainObject(raw.hooks) ? raw.hooks : null,
    debug: raw.debug === true
  };
}

function padLength(length) {
  return (4 - (length % 4)) % 4;
}

function padTo4(buf) {
  const pad = padLength(buf.length);
  if (pad === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(pad)]);
}

function buildAttr(type, value) {
  const body = Buffer.isBuffer(value) ? value : Buffer.from(value || '');
  const header = Buffer.allocUnsafe(4);

  header.writeUInt16BE(type & 0xffff, 0);
  header.writeUInt16BE(body.length, 2);

  return Buffer.concat([header, padTo4(body)]);
}

function buildStringAttr(type, value, maxBytes = 512) {
  if (value === null || value === undefined || value === false) return null;

  let buf = Buffer.from(String(value), 'utf8');

  if (buf.length > maxBytes) {
    buf = buf.subarray(0, maxBytes);
  }

  return buildAttr(type, buf);
}

function isComprehensionRequiredAttr(type) {
  return type >= 0x0000 && type <= 0x7fff;
}

function isStunType(buf) {
  return Buffer.isBuffer(buf) &&
    buf.length >= 2 &&
    (buf[0] & 0xc0) === 0x00;
}

export function isStunMessage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < STUN_HEADER_LEN) return false;
  if ((buf[0] & 0xc0) !== 0x00) return false;
  return buf.readUInt32BE(4) === STUN_MAGIC_COOKIE;
}

export function getStunType(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 2
    ? buf.readUInt16BE(0)
    : 0;
}

function isBindingRequest(type) {
  return type === STUN_TYPE.BINDING_REQUEST;
}

function isBindingIndication(type) {
  return type === STUN_TYPE.BINDING_INDICATION;
}

function buildHeader(type, bodyLength, transactionId) {
  const header = Buffer.allocUnsafe(STUN_HEADER_LEN);

  header.writeUInt16BE(type & 0xffff, 0);
  header.writeUInt16BE(bodyLength & 0xffff, 2);
  header.writeUInt32BE(STUN_MAGIC_COOKIE, 4);

  const tid = Buffer.isBuffer(transactionId) && transactionId.length === 12
    ? transactionId
    : randomBytes(12);

  tid.copy(header, 8);

  return header;
}

function normalizeAddress(address) {
  let value = String(address || '').trim();

  if (value.startsWith('[') && value.endsWith(']')) {
    value = value.slice(1, -1);
  }

  const zoneIndex = value.indexOf('%');
  if (zoneIndex !== -1) value = value.slice(0, zoneIndex);

  return value;
}

function parseIPv4(address) {
  let value = normalizeAddress(address);

  if (value.startsWith('::ffff:')) {
    value = value.slice('::ffff:'.length);
  }

  const parts = value.split('.');
  if (parts.length !== 4) return null;

  const out = Buffer.allocUnsafe(4);

  for (let i = 0; i < 4; i++) {
    if (!/^\d+$/.test(parts[i])) return null;

    const n = Number(parts[i]);

    if (!Number.isInteger(n) || n < 0 || n > 255) return null;

    out[i] = n;
  }

  return out;
}

function parseIPv6(address) {
  let value = normalizeAddress(address).toLowerCase();

  if (!value || value.includes(':::')) return null;

  if (value.includes('.')) {
    const lastColon = value.lastIndexOf(':');
    if (lastColon === -1) return null;

    const ipv4 = parseIPv4(value.slice(lastColon + 1));
    if (!ipv4) return null;

    const hi = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const lo = ((ipv4[2] << 8) | ipv4[3]).toString(16);

    value = `${value.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const chunks = value.split('::');
  if (chunks.length > 2) return null;

  const left = chunks[0]
    ? chunks[0].split(':').filter((part) => part.length > 0)
    : [];

  const right = chunks.length === 2 && chunks[1]
    ? chunks[1].split(':').filter((part) => part.length > 0)
    : [];

  if (chunks.length === 1 && left.length !== 8) return null;

  const missing = chunks.length === 2 ? 8 - left.length - right.length : 0;
  if (missing < 0) return null;

  const groups = [
    ...left,
    ...new Array(missing).fill('0'),
    ...right
  ];

  if (groups.length !== 8) return null;

  const out = Buffer.allocUnsafe(16);

  for (let i = 0; i < groups.length; i++) {
    const part = groups[i];

    if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;

    const n = parseInt(part, 16);
    if (!Number.isInteger(n) || n < 0 || n > 0xffff) return null;

    out.writeUInt16BE(n, i * 2);
  }

  return out;
}

function isPrivateOrLoopback(address) {
  const ipv4 = parseIPv4(address);

  if (ipv4) {
    return ipv4[0] === 10 ||
      ipv4[0] === 127 ||
      (ipv4[0] === 172 && ipv4[1] >= 16 && ipv4[1] <= 31) ||
      (ipv4[0] === 192 && ipv4[1] === 168) ||
      (ipv4[0] === 169 && ipv4[1] === 254);
  }

  const normalized = normalizeAddress(address).toLowerCase();

  return normalized === '::1' ||
    normalized === '::' ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe80:');
}

function buildMappedAddressAttr(rinfo) {
  const ipv4 = parseIPv4(rinfo?.address);

  if (ipv4) {
    const value = Buffer.allocUnsafe(8);
    value[0] = 0x00;
    value[1] = 0x01;
    value.writeUInt16BE(rinfo.port & 0xffff, 2);
    ipv4.copy(value, 4);
    return buildAttr(STUN_ATTR.MAPPED_ADDRESS, value);
  }

  const ipv6 = parseIPv6(rinfo?.address);
  if (!ipv6) return null;

  const value = Buffer.allocUnsafe(20);
  value[0] = 0x00;
  value[1] = 0x02;
  value.writeUInt16BE(rinfo.port & 0xffff, 2);
  ipv6.copy(value, 4);

  return buildAttr(STUN_ATTR.MAPPED_ADDRESS, value);
}

function buildXorMappedAddressAttr(rinfo, transactionId) {
  const tid = Buffer.isBuffer(transactionId) && transactionId.length === 12
    ? transactionId
    : Buffer.alloc(12);

  const port = Number(rinfo?.port || 0);
  if (!Number.isInteger(port) || port < 0 || port > 65535) return null;

  const ipv4 = parseIPv4(rinfo?.address);

  if (ipv4) {
    const cookie = Buffer.allocUnsafe(4);
    cookie.writeUInt32BE(STUN_MAGIC_COOKIE, 0);

    const value = Buffer.allocUnsafe(8);

    value[0] = 0x00;
    value[1] = 0x01;
    value.writeUInt16BE((port ^ (STUN_MAGIC_COOKIE >>> 16)) & 0xffff, 2);

    for (let i = 0; i < 4; i++) {
      value[4 + i] = ipv4[i] ^ cookie[i];
    }

    return buildAttr(STUN_ATTR.XOR_MAPPED_ADDRESS, value);
  }

  const ipv6 = parseIPv6(rinfo?.address);
  if (!ipv6) return null;

  const mask = Buffer.allocUnsafe(16);
  mask.writeUInt32BE(STUN_MAGIC_COOKIE, 0);
  tid.copy(mask, 4);

  const value = Buffer.allocUnsafe(20);

  value[0] = 0x00;
  value[1] = 0x02;
  value.writeUInt16BE((port ^ (STUN_MAGIC_COOKIE >>> 16)) & 0xffff, 2);

  for (let i = 0; i < 16; i++) {
    value[4 + i] = ipv6[i] ^ mask[i];
  }

  return buildAttr(STUN_ATTR.XOR_MAPPED_ADDRESS, value);
}

function buildErrorCodeAttr(code, reason = null) {
  const status = Number.isFinite(Number(code)) ? Math.trunc(Number(code)) : STUN_ERROR.SERVER_ERROR;
  const safeStatus = status >= 300 && status <= 699 ? status : STUN_ERROR.SERVER_ERROR;
  const phrase = Buffer.from(String(reason || STUN_ERROR_REASON[safeStatus] || 'STUN Error'), 'utf8');

  const value = Buffer.allocUnsafe(4 + phrase.length);

  value[0] = 0x00;
  value[1] = 0x00;
  value[2] = Math.floor(safeStatus / 100) & 0x07;
  value[3] = safeStatus % 100;

  phrase.copy(value, 4);

  return buildAttr(STUN_ATTR.ERROR_CODE, value);
}

function buildUnknownAttributesAttr(types) {
  const list = Array.from(new Set(types || []))
    .filter((type) => Number.isInteger(type) && type >= 0 && type <= 0xffff);

  if (!list.length) return null;

  const rawLength = list.length * 2;
  const value = Buffer.allocUnsafe(rawLength);

  for (let i = 0; i < list.length; i++) {
    value.writeUInt16BE(list[i], i * 2);
  }

  return buildAttr(STUN_ATTR.UNKNOWN_ATTRIBUTES, value);
}

function buildStunMessage(type, transactionId, attrs = [], options = {}) {
  const list = attrs.filter(Buffer.isBuffer);
  const body = list.length ? Buffer.concat(list) : Buffer.alloc(0);

  const needsFingerprint = options.fingerprint === true;
  const bodyLength = body.length + (needsFingerprint ? 8 : 0);

  let message = Buffer.concat([
    buildHeader(type, bodyLength, transactionId),
    body
  ]);

  if (needsFingerprint) {
    const value = Buffer.allocUnsafe(4);
    value.writeUInt32BE((crc32(message) ^ STUN_FINGERPRINT_XOR) >>> 0, 0);

    message = Buffer.concat([
      message,
      buildAttr(STUN_ATTR.FINGERPRINT, value)
    ]);
  }

  return message;
}

function buildBindingSuccessResponse(parsed, rinfo, options = {}) {
  const attrs = [];

  const xma = buildXorMappedAddressAttr(rinfo, parsed.transactionId);
  if (xma) attrs.push(xma);

  if (options.mappedAddress === true) {
    const mapped = buildMappedAddressAttr(rinfo);
    if (mapped) attrs.push(mapped);
  }

  const software = buildStringAttr(STUN_ATTR.SOFTWARE, options.software || 'RawNode STUN', 128);
  if (software) attrs.push(software);

  return buildStunMessage(
    STUN_TYPE.BINDING_SUCCESS_RESPONSE,
    parsed.transactionId,
    attrs,
    { fingerprint: options.fingerprint !== false }
  );
}

function buildBindingErrorResponse(parsed, code, reason, options = {}, unknownAttrs = null) {
  const attrs = [
    buildErrorCodeAttr(code, reason)
  ];

  const unknown = buildUnknownAttributesAttr(unknownAttrs);
  if (unknown) attrs.push(unknown);

  const software = buildStringAttr(STUN_ATTR.SOFTWARE, options.software || 'RawNode STUN', 128);
  if (software) attrs.push(software);

  return buildStunMessage(
    STUN_TYPE.BINDING_ERROR_RESPONSE,
    parsed?.transactionId || randomBytes(12),
    attrs,
    { fingerprint: options.fingerprint !== false }
  );
}

function parseTextAttr(parsed, type) {
  const attr = parsed.attrMap.get(type)?.[0];
  if (!attr) return null;

  try {
    return attr.value.toString('utf8');
  } catch {
    return null;
  }
}

export function parseStunMessage(buf, options = {}) {
  const strict = options.strict !== false;

  if (!Buffer.isBuffer(buf)) {
    throw new TypeError('[StunServer] STUN packet must be a Buffer.');
  }

  if (buf.length < STUN_HEADER_LEN) {
    const error = new Error('[StunServer] STUN packet is shorter than the header.');
    error.code = 'STUN_PACKET_TOO_SHORT';
    throw error;
  }

  if ((buf[0] & 0xc0) !== 0x00) {
    const error = new Error('[StunServer] Invalid STUN type bits.');
    error.code = 'STUN_INVALID_TYPE_BITS';
    throw error;
  }

  const type = buf.readUInt16BE(0);
  const length = buf.readUInt16BE(2);
  const cookie = buf.readUInt32BE(4);

  if (cookie !== STUN_MAGIC_COOKIE) {
    const error = new Error('[StunServer] Invalid STUN magic cookie.');
    error.code = 'STUN_INVALID_COOKIE';
    throw error;
  }

  if ((length % 4) !== 0) {
    const error = new Error('[StunServer] STUN message length must be 32-bit aligned.');
    error.code = 'STUN_BAD_LENGTH_ALIGNMENT';
    throw error;
  }

  const total = STUN_HEADER_LEN + length;

  if (buf.length < total || (strict && buf.length !== total)) {
    const error = new Error('[StunServer] STUN message length mismatch.');
    error.code = 'STUN_LENGTH_MISMATCH';
    error.expected = total;
    error.actual = buf.length;
    throw error;
  }

  const packet = buf.subarray(0, total);
  const transactionId = Buffer.from(packet.subarray(8, 20));

  const attrs = [];
  const attrMap = new Map();
  const unknownRequiredAttrs = [];

  let fingerprint = null;
  let messageIntegrity = null;

  let offset = STUN_HEADER_LEN;

  while (offset < total) {
    if (offset + 4 > total) {
      const error = new Error('[StunServer] Truncated STUN attribute header.');
      error.code = 'STUN_TRUNCATED_ATTRIBUTE_HEADER';
      throw error;
    }

    const attrType = packet.readUInt16BE(offset);
    const attrLength = packet.readUInt16BE(offset + 2);
    const valueOffset = offset + 4;
    const valueEnd = valueOffset + attrLength;
    const nextOffset = valueEnd + padLength(attrLength);

    if (valueEnd > total || nextOffset > total) {
      const error = new Error('[StunServer] Truncated STUN attribute value.');
      error.code = 'STUN_TRUNCATED_ATTRIBUTE_VALUE';
      error.attribute = attrType;
      throw error;
    }

    const attr = {
      type: attrType,
      length: attrLength,
      offset,
      valueOffset,
      valueEnd,
      nextOffset,
      value: packet.subarray(valueOffset, valueEnd)
    };

    attrs.push(attr);

    let bucket = attrMap.get(attrType);
    if (!bucket) {
      bucket = [];
      attrMap.set(attrType, bucket);
    }
    bucket.push(attr);

    if (attrType === STUN_ATTR.FINGERPRINT && attrLength === 4) {
      fingerprint = attr;
    } else if (attrType === STUN_ATTR.MESSAGE_INTEGRITY && attrLength === 20) {
      messageIntegrity = attr;
    }

    if (isComprehensionRequiredAttr(attrType) && !KNOWN_ATTRS.has(attrType)) {
      unknownRequiredAttrs.push(attrType);
    }

    offset = nextOffset;
  }

  const parsed = {
    type,
    length,
    total,
    cookie,
    transactionId,
    attrs,
    attrMap,
    unknownRequiredAttrs,
    fingerprint,
    messageIntegrity,
    username: null,
    realm: null,
    nonce: null,
    raw: packet
  };

  parsed.username = parseTextAttr(parsed, STUN_ATTR.USERNAME);
  parsed.realm = parseTextAttr(parsed, STUN_ATTR.REALM);
  parsed.nonce = parseTextAttr(parsed, STUN_ATTR.NONCE);

  return parsed;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);

  for (let n = 0; n < 256; n++) {
    let c = n;

    for (let k = 0; k < 8; k++) {
      c = (c & 1)
        ? (0xedb88320 ^ (c >>> 1))
        : (c >>> 1);
    }

    table[n] = c >>> 0;
  }

  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;

  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function validateFingerprint(parsed) {
  if (!parsed?.fingerprint) return true;

  const attr = parsed.fingerprint;

  if (attr.length !== 4 || attr.value.length !== 4) return false;

  const expected = attr.value.readUInt32BE(0);

  const copy = Buffer.from(parsed.raw.subarray(0, attr.offset));
  copy.writeUInt16BE((attr.offset + 8 - STUN_HEADER_LEN) & 0xffff, 2);

  const actual = (crc32(copy) ^ STUN_FINGERPRINT_XOR) >>> 0;

  return actual === expected;
}

class FixedWindowRateLimiter {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.windowMs = toPositiveInt(options.windowMs, 1000);
    this.maxPerWindow = toPositiveInt(options.maxPerWindow, 240);
    this.maxKeys = toPositiveInt(options.maxKeys, 8192);
    this.map = new Map();
    this.sweepEvery = 512;
    this.counter = 0;
  }

  take(key, timestamp = now()) {
    if (!this.enabled || !key) return true;

    let entry = this.map.get(key);

    if (!entry || timestamp >= entry.resetAt) {
      entry = {
        count: 0,
        resetAt: timestamp + this.windowMs
      };
      this.map.set(key, entry);
    }

    entry.count++;

    if ((++this.counter % this.sweepEvery) === 0) {
      this.sweep(timestamp);
    }

    return entry.count <= this.maxPerWindow;
  }

  sweep(timestamp = now()) {
    for (const [key, entry] of this.map) {
      if (timestamp >= entry.resetAt) {
        this.map.delete(key);
      }

      if (this.map.size <= this.maxKeys) break;
    }

    while (this.map.size > this.maxKeys) {
      const first = this.map.keys().next().value;
      this.map.delete(first);
    }
  }

  snapshot() {
    return {
      enabled: this.enabled,
      keys: this.map.size,
      windowMs: this.windowMs,
      maxPerWindow: this.maxPerWindow,
      maxKeys: this.maxKeys
    };
  }

  clear() {
    this.map.clear();
  }
}

function describeTransport(udp) {
  if (!udp) return 'unknown';
  if (udp.socket && typeof udp.socket.send === 'function') return 'rawnode-udp';
  if (typeof udp.send === 'function') return 'dgram';
  return udp.constructor?.name || 'udp';
}

function transportAddress(rinfo) {
  return String(rinfo?.address || 'unknown');
}

function normalizeRinfo(rinfo) {
  return {
    address: rinfo?.address || null,
    port: rinfo?.port || 0,
    family: rinfo?.family || null,
    size: rinfo?.size || null
  };
}

function safeMetric(metrics, name, value = 1, tags = {}) {
  if (!metrics) return;

  try {
    if (typeof metrics === 'function') {
      metrics(name, value, tags);
      return;
    }

    if (typeof metrics.increment === 'function') {
      metrics.increment(name, value, tags);
      return;
    }

    if (typeof metrics.observe === 'function') {
      metrics.observe(name, value, tags);
    }
  } catch {
    // metrics must never break packet handling
  }
}

export class StunServer extends EventEmitter {
  constructor(options = {}) {
    super();

    this.options = normalizeOptions(options);

    this.createdAt = now();
    this.closedAt = 0;
    this.closed = false;

    this._transports = new Map();
    this._ownedSocket = null;
    this._rateLimiter = new FixedWindowRateLimiter(this.options.rateLimit);

    /**
     * Backward-compatible field. Old code checked this boolean.
     */
    this._bound = false;

    this.stats = {
      packets: 0,
      requests: 0,
      indications: 0,
      responses: 0,
      errors: 0,
      ignored: 0,
      malformed: 0,
      unsupported: 0,
      unknownAttributes: 0,
      fingerprintFailures: 0,
      rateLimited: 0,
      rejected: 0,

      ipv4: 0,
      ipv6: 0,

      bytesIn: 0,
      bytesOut: 0,

      lastPacketAt: 0,
      lastResponseAt: 0,
      lastErrorAt: 0
    };
  }

  get attached() {
    return this._transports.size > 0;
  }

  get transportCount() {
    return this._transports.size;
  }

  attach(udp) {
    if (!udp) return this;

    if (this._transports.has(udp)) {
      return this;
    }

    let eventName = null;
    let listenerTarget = null;
    let send = null;

    if (typeof udp.on === 'function' && udp.socket && typeof udp.socket.send === 'function') {
      eventName = 'raw';
      listenerTarget = udp;
      send = (buf, rinfo, done) => udp.socket.send(buf, rinfo.port, rinfo.address, done);
    } else if (typeof udp.on === 'function' && typeof udp.send === 'function') {
      eventName = 'message';
      listenerTarget = udp;
      send = (buf, rinfo, done) => udp.send(buf, rinfo.port, rinfo.address, done);
    } else {
      throw new Error('StunServer.attach(): unsupported UDP transport');
    }

    const handler = (msg, rinfo) => this._onMessage(msg, rinfo, udp);

    listenerTarget.on(eventName, handler);

    this._transports.set(udp, {
      udp,
      type: describeTransport(udp),
      eventName,
      listenerTarget,
      handler,
      send,
      attachedAt: now()
    });

    this._bound = this._transports.size > 0;

    this._emitLifecycle('attach', {
      type: describeTransport(udp),
      transports: this._transports.size
    });

    return this;
  }

  detach(udp = null) {
    if (!udp) {
      for (const transport of Array.from(this._transports.keys())) {
        this.detach(transport);
      }

      return this;
    }

    const rec = this._transports.get(udp);
    if (!rec) return this;

    try {
      if (typeof rec.listenerTarget.off === 'function') {
        rec.listenerTarget.off(rec.eventName, rec.handler);
      } else if (typeof rec.listenerTarget.removeListener === 'function') {
        rec.listenerTarget.removeListener(rec.eventName, rec.handler);
      }
    } catch {
      // detach should be idempotent and safe
    }

    this._transports.delete(udp);
    this._bound = this._transports.size > 0;

    this._emitLifecycle('detach', {
      type: rec.type,
      transports: this._transports.size
    });

    return this;
  }

  listen(port = 3478, host = '0.0.0.0', options = {}) {
    if (this._ownedSocket) return this;

    const type = options.type || (String(host).includes(':') ? 'udp6' : 'udp4');
    const socket = createSocket({
      type,
      reuseAddr: options.reuseAddr !== false
    });

    this._ownedSocket = socket;

    socket.on('error', (error) => {
      this._handleError(error, {
        phase: 'listen',
        host,
        port
      });
    });

    socket.on('listening', () => {
      this._emitLifecycle('listening', {
        address: socket.address?.() || null
      });
    });

    this.attach(socket);
    socket.bind(port, host);

    return this;
  }

  close() {
    this.closed = true;
    this.closedAt = now();

    this.detach();

    if (this._ownedSocket) {
      try {
        this._ownedSocket.close();
      } catch {
        // ignore
      }

      this._ownedSocket = null;
    }

    this._rateLimiter.clear();

    this._emitLifecycle('close', {
      at: this.closedAt
    });

    return this;
  }

  snapshot() {
    return {
      version: STUN_VERSION,
      createdAt: this.createdAt,
      closedAt: this.closedAt,
      uptimeMs: (this.closedAt || now()) - this.createdAt,
      closed: this.closed,
      attached: this.attached,
      transports: Array.from(this._transports.values()).map((rec) => ({
        type: rec.type,
        eventName: rec.eventName,
        attachedAt: rec.attachedAt
      })),
      options: {
        software: this.options.software,
        strict: this.options.strict,
        fingerprint: this.options.fingerprint,
        validateFingerprint: this.options.validateFingerprint,
        maxPacketBytes: this.options.maxPacketBytes,
        mappedAddress: this.options.mappedAddress,
        allowPrivateAddresses: this.options.allowPrivateAddresses
      },
      rateLimit: this._rateLimiter.snapshot(),
      stats: { ...this.stats }
    };
  }

  metrics() {
    return this.snapshot();
  }

  resetStats() {
    for (const key of Object.keys(this.stats)) {
      this.stats[key] = 0;
    }

    return this;
  }

  _onMessage(msg, rinfo, transport) {
    const started = now();

    this.stats.packets++;
    this.stats.lastPacketAt = started;

    if (Buffer.isBuffer(msg)) {
      this.stats.bytesIn += msg.length;
    }

    try {
      if (this.closed) {
        this.stats.ignored++;
        return;
      }

      if (!Buffer.isBuffer(msg)) {
        this.stats.ignored++;
        return;
      }

      if (msg.length > this.options.maxPacketBytes) {
        this.stats.ignored++;
        this.stats.rejected++;
        this._metric('rawnode.stun.packet.too_large', 1, {
          address: transportAddress(rinfo)
        });
        return;
      }

      if (!isStunType(msg) || !isStunMessage(msg)) {
        this.stats.ignored++;
        return;
      }

      const ip = transportAddress(rinfo);

      if (
        this.options.allowPrivateAddresses === false &&
        isPrivateOrLoopback(ip)
      ) {
        this.stats.rejected++;
        this._emitSafe('reject', {
          reason: 'private-address',
          rinfo: normalizeRinfo(rinfo)
        });
        return;
      }

      if (!this._rateLimiter.take(ip, started)) {
        this.stats.rateLimited++;
        this.stats.rejected++;

        this._metric('rawnode.stun.rate_limited', 1, {
          address: ip
        });

        this._emitSafe('rateLimit', {
          rinfo: normalizeRinfo(rinfo),
          at: started
        });

        return;
      }

      let parsed;

      try {
        parsed = parseStunMessage(msg, {
          strict: this.options.strict
        });
      } catch (error) {
        this.stats.malformed++;
        this._handleError(error, {
          phase: 'parse',
          rinfo: normalizeRinfo(rinfo)
        });
        return;
      }

      if (
        this.options.validateFingerprint !== false &&
        parsed.fingerprint &&
        !validateFingerprint(parsed)
      ) {
        this.stats.fingerprintFailures++;
        this.stats.rejected++;

        this._metric('rawnode.stun.fingerprint.invalid', 1, {
          address: ip
        });

        return;
      }

      if (parsed.unknownRequiredAttrs.length > 0) {
        this.stats.unknownAttributes++;

        const response = buildBindingErrorResponse(
          parsed,
          STUN_ERROR.UNKNOWN_ATTRIBUTE,
          STUN_ERROR_REASON[STUN_ERROR.UNKNOWN_ATTRIBUTE],
          this.options,
          parsed.unknownRequiredAttrs
        );

        this._send(response, rinfo, transport);
        return;
      }

      if (isBindingIndication(parsed.type)) {
        this.stats.indications++;
        this._emitSafe('indication', {
          rinfo: normalizeRinfo(rinfo),
          parsed
        });
        return;
      }

      if (!isBindingRequest(parsed.type)) {
        this.stats.unsupported++;
        return;
      }

      const allowed = this._allowRequest(parsed, rinfo, transport);

      if (allowed !== true) {
        this.stats.rejected++;

        if (allowed && typeof allowed === 'object' && allowed.errorResponse === true) {
          const response = buildBindingErrorResponse(
            parsed,
            allowed.code || STUN_ERROR.UNAUTHORIZED,
            allowed.reason || STUN_ERROR_REASON[allowed.code || STUN_ERROR.UNAUTHORIZED],
            this.options
          );

          this._send(response, rinfo, transport);
        }

        return;
      }

      this.stats.requests++;

      const family = String(rinfo?.family || '').toLowerCase();

      if (parseIPv4(rinfo?.address)) this.stats.ipv4++;
      else if (family.includes('6') || parseIPv6(rinfo?.address)) this.stats.ipv6++;

      const response = buildBindingSuccessResponse(parsed, rinfo, this.options);

      this._send(response, rinfo, transport);

      this._emitSafe('request', {
        type: parsed.type,
        transactionId: parsed.transactionId.toString('hex'),
        rinfo: normalizeRinfo(rinfo),
        bytes: msg.length,
        latencyMs: now() - started
      });
    } catch (error) {
      this._handleError(error, {
        phase: 'message',
        rinfo: normalizeRinfo(rinfo)
      });
    }
  }

  _allowRequest(parsed, rinfo, transport) {
    const hook = this.options.allowRequest || this.options.authorize || this.options.hooks?.allowRequest;

    if (typeof hook !== 'function') return true;

    try {
      const result = hook({
        server: this,
        parsed,
        rinfo: normalizeRinfo(rinfo),
        transport
      });

      if (result === false) {
        return {
          errorResponse: false
        };
      }

      if (result && typeof result === 'object') {
        return result.ok === false
          ? {
              errorResponse: result.errorResponse !== false,
              code: result.code || STUN_ERROR.UNAUTHORIZED,
              reason: result.reason || result.message
            }
          : true;
      }

      return true;
    } catch (error) {
      this._handleError(error, {
        phase: 'allowRequest',
        rinfo: normalizeRinfo(rinfo)
      });

      return {
        errorResponse: true,
        code: STUN_ERROR.SERVER_ERROR,
        reason: STUN_ERROR_REASON[STUN_ERROR.SERVER_ERROR]
      };
    }
  }

  _send(buf, rinfo, transport) {
    const rec = this._transports.get(transport);

    if (!rec || !Buffer.isBuffer(buf)) {
      this.stats.errors++;
      return false;
    }

    try {
      rec.send(buf, rinfo, (error) => {
        if (error) {
          this._handleError(error, {
            phase: 'send',
            rinfo: normalizeRinfo(rinfo)
          });
        }
      });

      this.stats.responses++;
      this.stats.bytesOut += buf.length;
      this.stats.lastResponseAt = now();

      this._metric('rawnode.stun.response', 1, {
        transport: rec.type
      });

      this._emitSafe('response', {
        rinfo: normalizeRinfo(rinfo),
        bytes: buf.length,
        transport: rec.type,
        at: this.stats.lastResponseAt
      });

      return true;
    } catch (error) {
      this._handleError(error, {
        phase: 'send',
        rinfo: normalizeRinfo(rinfo)
      });

      return false;
    }
  }

  _metric(name, value = 1, tags = {}) {
    safeMetric(this.options.metrics, name, value, tags);
  }

  _emitLifecycle(event, payload) {
    this._emitSafe(event, {
      server: this,
      ...(payload || {}),
      at: now()
    });

    try {
      const external = this.options.events;
      if (external && typeof external.emit === 'function') {
        external.emit(`stun:${event}`, payload);
      }
    } catch {
      // ignore external event bridge failures
    }

    try {
      const hook = this.options.hooks?.[event] || this.options[`on${event}`];
      if (typeof hook === 'function') hook(payload, this);
    } catch {
      // lifecycle hooks must not break server
    }
  }

  _emitSafe(event, payload) {
    try {
      super.emit(event, payload);
    } catch {
      // EventEmitter "error" can throw if no listener; never break UDP path.
    }
  }

  _handleError(error, meta = null) {
    this.stats.errors++;
    this.stats.lastErrorAt = now();

    this._metric('rawnode.stun.error', 1, {
      phase: String(meta?.phase || 'unknown')
    });

    try {
      if (this.options.debug && this.options.logger) {
        this.options.logger.error?.('[RawNode:STUN]', error, meta);
      }
    } catch {
      // ignore logging failures
    }

    this._emitSafe('error', {
      error,
      message: error?.message || String(error),
      meta,
      at: this.stats.lastErrorAt
    });

    try {
      const hook = this.options.hooks?.error || this.options.onError;
      if (typeof hook === 'function') hook(error, meta, this);
    } catch {
      // ignore hook failures
    }
  }
}

export function createStunServer(options = {}) {
  return new StunServer(options);
}

export default StunServer;
