
'use strict';

// src/ws/skins/events/protocol.js

import { Buffer } from 'node:buffer';

/**
 * RawNode Event Protocol
 * ---------------------------------------------------------------------------
 * Enterprise-grade codec for RawNode's Socket.IO-like event skin.
 *
 * Canonical wire format stays backward-compatible:
 *
 *   Event without ACK:
 *     [event, data]
 *
 *   Event requesting ACK:
 *     [event, data, ackId]
 *
 *   ACK response:
 *     ["__ack__", data, ackId]
 *
 * This file is intentionally zero-dependency and pure:
 * - no socket I/O
 * - no EventEmitter dependency
 * - no framework dependency
 * - no external npm packages
 *
 * It is safe to use from:
 * - EventSocket
 * - Namespace broadcast
 * - RoomManager / Redis adapters
 * - WebRTC signaling
 * - future clients
 */

export const EVENT_PROTOCOL_VERSION = 2;

export const ACK_EVENT = '__ack__';

export const WIRE_FORMAT = Object.freeze({
  EVENT: '[event, data]',
  EVENT_WITH_ACK: '[event, data, ackId]',
  ACK: '["__ack__", data, ackId]'
});

export const PACKET_KIND = Object.freeze({
  EVENT: 'event',
  ACK: 'ack',
  INVALID: 'invalid',
  CLUSTER_BROADCAST: 'cluster:broadcast'
});

export const PROTOCOL_ERROR = Object.freeze({
  BAD_INPUT: 'BAD_INPUT',
  BAD_JSON: 'BAD_JSON',
  BAD_PACKET: 'BAD_PACKET',
  BAD_PACKET_SHAPE: 'BAD_PACKET_SHAPE',
  PACKET_TOO_LARGE: 'PACKET_TOO_LARGE',
  EVENT_REQUIRED: 'EVENT_REQUIRED',
  EVENT_NAME_TOO_LARGE: 'EVENT_NAME_TOO_LARGE',
  EVENT_NAME_CONTROL_CHAR: 'EVENT_NAME_CONTROL_CHAR',
  EVENT_NAME_RESERVED: 'EVENT_NAME_RESERVED',
  EVENT_NAME_FORBIDDEN: 'EVENT_NAME_FORBIDDEN',
  ACK_ID_REQUIRED: 'ACK_ID_REQUIRED',
  ACK_ID_INVALID: 'ACK_ID_INVALID',
  ACK_ID_TOO_LARGE: 'ACK_ID_TOO_LARGE',
  ENCODE_FAILED: 'ENCODE_FAILED',
  DECODE_FAILED: 'DECODE_FAILED',
  CLUSTER_PACKET_INVALID: 'CLUSTER_PACKET_INVALID'
});

export const PROTOCOL_CLOSE_CODE = Object.freeze({
  NORMAL: 1000,
  PROTOCOL_ERROR: 1002,
  UNSUPPORTED_DATA: 1003,
  POLICY_VIOLATION: 1008,
  MESSAGE_TOO_BIG: 1009,
  INTERNAL_ERROR: 1011,
  TRY_AGAIN_LATER: 1013
});

export const DEFAULT_PROTOCOL_LIMITS = Object.freeze({
  maxPacketBytes: 10 * 1024 * 1024,
  maxEventNameBytes: 256,
  maxAckIdBytes: 64,
  maxClusterPacketBytes: 2 * 1024 * 1024
});

export const DEFAULT_PROTOCOL_OPTIONS = Object.freeze({
  ...DEFAULT_PROTOCOL_LIMITS,

  /**
   * Keep legacy behavior by default:
   * protocol.js validates shape, but does not block reserved events unless
   * the caller explicitly passes allowReservedEvents:false.
   *
   * EventSocket / RealtimeIO remain the best place to enforce app-vs-system
   * permissions because they know the direction and caller context.
   */
  allowReservedEvents: true,
  reservedEvents: [ACK_EVENT],

  /**
   * Trim event names before validation.
   * This makes accidental whitespace harmless while still preserving
   * clean event names.
   */
  trimEventNames: true,

  /**
   * Protect EventEmitter/userland objects from prototype-ish event names.
   */
  denyPrototypeEventNames: true,

  /**
   * Reject ASCII control chars in event names.
   */
  denyControlChars: true,

  /**
   * Current canonical ACK format is:
   *   ["__ack__", payload, ackId]
   *
   * Some older drafts used:
   *   ["__ack__", ackId, payload]
   *
   * Auto-compat remains enabled so older clients do not break immediately.
   */
  allowLegacyAckSecond: true,

  /**
   * Strict packet shape:
   *   [event, data]
   *   [event, data, ackId]
   *
   * Extra array fields are rejected unless this is set true.
   */
  allowExtraFields: false,

  /**
   * JSON.stringify behavior:
   * - bigint:"string" turns BigInt into string
   * - bigint:"error" rejects BigInt payloads
   */
  bigint: 'string',

  /**
   * circular:"error" rejects actual ancestor cycles.
   * circular:"string" replaces actual ancestor cycles with "[Circular]".
   * Repeated non-cyclic references remain valid and are serialized normally.
   */
  circular: 'error'
});

const FORBIDDEN_EVENT_NAMES = new Set([
  '__proto__',
  'prototype',
  'constructor'
]);

function now() {
  return Date.now();
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isObject(value) {
  return value !== null && typeof value === 'object';
}

function isPlainObject(value) {
  return value !== null &&
    typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function toSet(value) {
  if (value instanceof Set) return value;
  if (Array.isArray(value)) return new Set(value.map(String));
  if (value == null) return new Set();
  return new Set([String(value)]);
}

function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  return Buffer.byteLength(String(value));
}

function toPositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.trunc(n);
}

function normalizeOptions(options = {}) {
  const out = {
    ...DEFAULT_PROTOCOL_OPTIONS,
    ...(options || {})
  };

  out.maxPacketBytes = toPositiveInt(out.maxPacketBytes, DEFAULT_PROTOCOL_LIMITS.maxPacketBytes);
  out.maxEventNameBytes = toPositiveInt(out.maxEventNameBytes, DEFAULT_PROTOCOL_LIMITS.maxEventNameBytes);
  out.maxAckIdBytes = toPositiveInt(out.maxAckIdBytes, DEFAULT_PROTOCOL_LIMITS.maxAckIdBytes);
  out.maxClusterPacketBytes = toPositiveInt(out.maxClusterPacketBytes, DEFAULT_PROTOCOL_LIMITS.maxClusterPacketBytes);

  out.reservedEvents = toSet(out.reservedEvents);

  return out;
}

function createFailure(error, extra = {}) {
  return {
    ok: false,
    kind: PACKET_KIND.INVALID,
    error,
    ...extra
  };
}

function createSuccess(packet, extra = {}) {
  return {
    ok: true,
    kind: packet.kind,
    packet,
    ...extra
  };
}

function closeCodeForError(code) {
  switch (code) {
    case PROTOCOL_ERROR.PACKET_TOO_LARGE:
      return PROTOCOL_CLOSE_CODE.MESSAGE_TOO_BIG;

    case PROTOCOL_ERROR.EVENT_NAME_RESERVED:
    case PROTOCOL_ERROR.EVENT_NAME_FORBIDDEN:
      return PROTOCOL_CLOSE_CODE.POLICY_VIOLATION;

    case PROTOCOL_ERROR.BAD_INPUT:
    case PROTOCOL_ERROR.BAD_JSON:
    case PROTOCOL_ERROR.BAD_PACKET:
    case PROTOCOL_ERROR.BAD_PACKET_SHAPE:
    case PROTOCOL_ERROR.EVENT_REQUIRED:
    case PROTOCOL_ERROR.EVENT_NAME_TOO_LARGE:
    case PROTOCOL_ERROR.EVENT_NAME_CONTROL_CHAR:
    case PROTOCOL_ERROR.ACK_ID_REQUIRED:
    case PROTOCOL_ERROR.ACK_ID_INVALID:
    case PROTOCOL_ERROR.ACK_ID_TOO_LARGE:
    case PROTOCOL_ERROR.CLUSTER_PACKET_INVALID:
      return PROTOCOL_CLOSE_CODE.PROTOCOL_ERROR;

    default:
      return PROTOCOL_CLOSE_CODE.INTERNAL_ERROR;
  }
}

export class ProtocolError extends Error {
  constructor(code, message, details = null) {
    super(message || code || 'Protocol error');

    this.name = 'ProtocolError';
    this.code = code || PROTOCOL_ERROR.DECODE_FAILED;
    this.details = details;
    this.closeCode = closeCodeForError(this.code);
    this.at = now();
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      details: this.details,
      closeCode: this.closeCode,
      at: this.at
    };
  }
}

function protocolError(code, message, details = null) {
  return new ProtocolError(code, message, details);
}

function normalizeEventName(event, options) {
  if (typeof event !== 'string') {
    return createFailure(protocolError(
      PROTOCOL_ERROR.EVENT_REQUIRED,
      'Event name must be a string.',
      { receivedType: typeof event }
    ));
  }

  const name = options.trimEventNames ? event.trim() : event;

  if (!name) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.EVENT_REQUIRED,
      'Event name must be a non-empty string.'
    ));
  }

  const bytes = Buffer.byteLength(name);

  if (bytes > options.maxEventNameBytes) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.EVENT_NAME_TOO_LARGE,
      `Event name exceeds ${options.maxEventNameBytes} bytes.`,
      { event: name, bytes, max: options.maxEventNameBytes }
    ));
  }

  if (options.denyControlChars && /[\u0000-\u001F\u007F]/.test(name)) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.EVENT_NAME_CONTROL_CHAR,
      'Event name contains a control character.',
      { event: name }
    ));
  }

  if (options.denyPrototypeEventNames && FORBIDDEN_EVENT_NAMES.has(name)) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.EVENT_NAME_FORBIDDEN,
      `Event name "${name}" is not allowed.`,
      { event: name }
    ));
  }

  if (
    options.allowReservedEvents === false &&
    options.reservedEvents.has(name)
  ) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.EVENT_NAME_RESERVED,
      `Event "${name}" is reserved.`,
      { event: name }
    ));
  }

  return {
    ok: true,
    event: name,
    bytes
  };
}

export function isValidAckId(value, options = {}) {
  const opts = normalizeOptions(options);

  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0;
  }

  if (typeof value === 'string') {
    return value.length > 0 && Buffer.byteLength(value) <= opts.maxAckIdBytes;
  }

  return false;
}

function validateAckId(value, options) {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      return createFailure(protocolError(
        PROTOCOL_ERROR.ACK_ID_INVALID,
        'ACK id must be a non-negative safe integer or non-empty string.',
        { ackId: value }
      ));
    }

    return { ok: true, ackId: value };
  }

  if (typeof value === 'string') {
    if (!value) {
      return createFailure(protocolError(
        PROTOCOL_ERROR.ACK_ID_INVALID,
        'ACK id string cannot be empty.'
      ));
    }

    const bytes = Buffer.byteLength(value);

    if (bytes > options.maxAckIdBytes) {
      return createFailure(protocolError(
        PROTOCOL_ERROR.ACK_ID_TOO_LARGE,
        `ACK id exceeds ${options.maxAckIdBytes} bytes.`,
        { ackId: value, bytes, max: options.maxAckIdBytes }
      ));
    }

    return { ok: true, ackId: value };
  }

  return createFailure(protocolError(
    PROTOCOL_ERROR.ACK_ID_INVALID,
    'ACK id must be a non-negative safe integer or non-empty string.',
    { ackId: value, receivedType: typeof value }
  ));
}

function safeStringify(value, options) {
  // JSON permits the same object to appear at multiple independent paths.
  // Only an object that points back to one of its current ancestors is cyclic.
  // Track the active traversal chain rather than every object ever visited.
  const ancestors = [];
  const ancestorSet = new WeakSet();

  try {
    const text = JSON.stringify(value, function rawNodeJsonReplacer(_key, item) {
      // JSON.stringify invokes the replacer with the containing object as `this`.
      // When traversal moves to a sibling/cousin, remove completed branches from
      // the active chain so shared (non-cyclic) references remain valid.
      while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this) {
        ancestorSet.delete(ancestors.pop());
      }

      if (typeof item === 'bigint') {
        if (options.bigint === 'string') return item.toString();

        throw protocolError(
          PROTOCOL_ERROR.ENCODE_FAILED,
          'BigInt cannot be encoded as JSON unless bigint:"string" is enabled.'
        );
      }

      if (isObject(item)) {
        if (ancestorSet.has(item)) {
          if (options.circular === 'string') return '[Circular]';

          throw protocolError(
            PROTOCOL_ERROR.ENCODE_FAILED,
            'Circular references cannot be encoded as JSON.'
          );
        }

        ancestors.push(item);
        ancestorSet.add(item);
      }

      return item;
    });

    if (typeof text !== 'string') {
      return createFailure(protocolError(
        PROTOCOL_ERROR.ENCODE_FAILED,
        'Payload did not encode to a JSON string.'
      ));
    }

    return {
      ok: true,
      text,
      bytes: Buffer.byteLength(text)
    };
  } catch (error) {
    return createFailure(
      error instanceof ProtocolError
        ? error
        : protocolError(PROTOCOL_ERROR.ENCODE_FAILED, error?.message || 'JSON encoding failed.')
    );
  }
}

function normalizeRawInput(raw, options) {
  if (Array.isArray(raw)) {
    return {
      ok: true,
      source: 'array',
      value: raw,
      raw: null,
      bytes: 0
    };
  }

  if (typeof raw === 'string') {
    const bytes = Buffer.byteLength(raw);

    if (bytes > options.maxPacketBytes) {
      return createFailure(protocolError(
        PROTOCOL_ERROR.PACKET_TOO_LARGE,
        `Inbound packet exceeds ${options.maxPacketBytes} bytes.`,
        { bytes, max: options.maxPacketBytes }
      ));
    }

    return {
      ok: true,
      source: 'string',
      value: raw,
      raw,
      bytes
    };
  }

  if (Buffer.isBuffer(raw)) {
    const bytes = raw.length;

    if (bytes > options.maxPacketBytes) {
      return createFailure(protocolError(
        PROTOCOL_ERROR.PACKET_TOO_LARGE,
        `Inbound packet exceeds ${options.maxPacketBytes} bytes.`,
        { bytes, max: options.maxPacketBytes }
      ));
    }

    const text = raw.toString('utf8');

    return {
      ok: true,
      source: 'buffer',
      value: text,
      raw: text,
      bytes
    };
  }

  if (raw instanceof ArrayBuffer) {
    const bytes = raw.byteLength;

    if (bytes > options.maxPacketBytes) {
      return createFailure(protocolError(
        PROTOCOL_ERROR.PACKET_TOO_LARGE,
        `Inbound packet exceeds ${options.maxPacketBytes} bytes.`,
        { bytes, max: options.maxPacketBytes }
      ));
    }

    const text = Buffer.from(raw).toString('utf8');

    return {
      ok: true,
      source: 'arraybuffer',
      value: text,
      raw: text,
      bytes
    };
  }

  if (ArrayBuffer.isView(raw)) {
    const bytes = raw.byteLength;

    if (bytes > options.maxPacketBytes) {
      return createFailure(protocolError(
        PROTOCOL_ERROR.PACKET_TOO_LARGE,
        `Inbound packet exceeds ${options.maxPacketBytes} bytes.`,
        { bytes, max: options.maxPacketBytes }
      ));
    }

    const text = Buffer
      .from(raw.buffer, raw.byteOffset, raw.byteLength)
      .toString('utf8');

    return {
      ok: true,
      source: 'typedarray',
      value: text,
      raw: text,
      bytes
    };
  }

  return createFailure(protocolError(
    PROTOCOL_ERROR.BAD_INPUT,
    'Protocol input must be a JSON string, Buffer, ArrayBuffer, TypedArray, or parsed array.',
    { receivedType: typeof raw }
  ));
}

function normalizeParsedPacket(parsed, options, meta = {}) {
  if (!Array.isArray(parsed)) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.BAD_PACKET,
      'Protocol packet must be a JSON array.',
      { packet: parsed }
    ));
  }

  if (parsed.length < 2) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.BAD_PACKET_SHAPE,
      'Protocol packet must contain at least [event, data].',
      { length: parsed.length }
    ));
  }

  if (!options.allowExtraFields && parsed.length > 3) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.BAD_PACKET_SHAPE,
      'Protocol packet cannot contain more than 3 fields.',
      { length: parsed.length }
    ));
  }

  const eventResult = normalizeEventName(parsed[0], options);
  if (!eventResult.ok) return eventResult;

  const event = eventResult.event;
  let data = parsed[1];
  let ackId = parsed.length >= 3 ? parsed[2] : null;
  let legacyAckSecond = false;

  /**
   * Backward compatibility:
   * Older draft ACKs were ["__ack__", ackId, payload].
   * Canonical ACKs are ["__ack__", payload, ackId].
   */
  if (
    event === ACK_EVENT &&
    options.allowLegacyAckSecond &&
    !isValidAckId(ackId, options) &&
    isValidAckId(data, options)
  ) {
    legacyAckSecond = true;
    ackId = data;
    data = parsed.length >= 3 ? parsed[2] : null;
  }

  if (event === ACK_EVENT) {
    const ackResult = validateAckId(ackId, options);
    if (!ackResult.ok) {
      return createFailure(protocolError(
        PROTOCOL_ERROR.ACK_ID_REQUIRED,
        'ACK packet requires a valid ackId.',
        { ackId }
      ));
    }

    ackId = ackResult.ackId;
  } else if (ackId !== null && ackId !== undefined) {
    const ackResult = validateAckId(ackId, options);
    if (!ackResult.ok) return ackResult;
    ackId = ackResult.ackId;
  }

  const hasAck = ackId !== null && ackId !== undefined;

  const packet = {
    version: EVENT_PROTOCOL_VERSION,
    kind: event === ACK_EVENT ? PACKET_KIND.ACK : PACKET_KIND.EVENT,

    event,
    data,
    ackId,
    hasAck,

    isAck: event === ACK_EVENT,
    legacyAckSecond,

    bytes: meta.bytes || 0,
    source: meta.source || null,
    raw: meta.raw || null,

    parsed,
    receivedAt: now()
  };

  return createSuccess(packet);
}

function encodePacketArray(packet, options) {
  const encoded = safeStringify(packet, options);
  if (!encoded.ok) return encoded;

  if (encoded.bytes > options.maxPacketBytes) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.PACKET_TOO_LARGE,
      `Outbound packet exceeds ${options.maxPacketBytes} bytes.`,
      { bytes: encoded.bytes, max: options.maxPacketBytes }
    ));
  }

  return {
    ok: true,
    payload: encoded.text,
    bytes: encoded.bytes,
    packet
  };
}

export function tryPack(event, data, ackId = null, options = {}) {
  const opts = normalizeOptions(options);

  const eventResult = normalizeEventName(event, opts);
  if (!eventResult.ok) return eventResult;

  if (ackId !== null && ackId !== undefined) {
    const ackResult = validateAckId(ackId, opts);
    if (!ackResult.ok) return ackResult;
  }

  const packet = ackId === null || ackId === undefined
    ? [eventResult.event, data]
    : [eventResult.event, data, ackId];

  return encodePacketArray(packet, opts);
}

/**
 * Backward-compatible packet encoder.
 *
 * Existing behavior:
 *   pack('chat', data)       -> JSON string [event, data]
 *   pack('chat', data, 123)  -> JSON string [event, data, ackId]
 *
 * New behavior:
 *   validates event name, ACK id, circular payloads, BigInt handling,
 *   and packet byte limits before returning.
 */
export function pack(event, data, ackId = null, options = {}) {
  const result = tryPack(event, data, ackId, options);

  if (!result.ok) throw result.error;

  return result.payload;
}

export function tryPackAck(ackId, data, options = {}) {
  return tryPack(ACK_EVENT, data, ackId, {
    ...options,
    allowReservedEvents: true
  });
}

export function packAck(ackId, data, options = {}) {
  const result = tryPackAck(ackId, data, options);

  if (!result.ok) throw result.error;

  return result.payload;
}

export function ackOk(data = null) {
  return {
    ok: true,
    data,
    at: now()
  };
}

export function ackError(code = 'ACK_ERROR', message = 'ACK error', details = null) {
  return {
    ok: false,
    code,
    message,
    details,
    at: now()
  };
}

export function decode(raw, options = {}) {
  const opts = normalizeOptions(options);
  const input = normalizeRawInput(raw, opts);

  if (!input.ok) return input;

  let parsed;

  if (input.source === 'array') {
    parsed = input.value;
  } else {
    try {
      parsed = JSON.parse(input.value);
    } catch (error) {
      return createFailure(protocolError(
        PROTOCOL_ERROR.BAD_JSON,
        'Protocol packet must be valid JSON.',
        {
          message: error?.message || String(error),
          bytes: input.bytes
        }
      ));
    }
  }

  return normalizeParsedPacket(parsed, opts, {
    source: input.source,
    raw: input.raw,
    bytes: input.bytes
  });
}

export function decodeStrict(raw, options = {}) {
  const result = decode(raw, options);

  if (!result.ok) throw result.error;

  return result.packet;
}

/**
 * Backward-compatible packet decoder.
 *
 * Existing behavior is preserved:
 *   - returns { event, data, ackId }
 *   - returns null on invalid packets
 */
export function unpack(raw, options = {}) {
  const result = decode(raw, options);

  if (!result.ok) return null;

  return {
    event: result.packet.event,
    data: result.packet.data,
    ackId: result.packet.ackId
  };
}

/**
 * Backward-compatible helper for older call sites that only want event/data.
 */
export function unpacked(raw, options = {}) {
  const result = decode(raw, options);

  if (!result.ok) return null;

  return {
    event: result.packet.event,
    data: result.packet.data
  };
}

export function isProtocolPacket(raw, options = {}) {
  return decode(raw, options).ok === true;
}

export function isAckPacket(raw, options = {}) {
  const result = decode(raw, options);
  return result.ok === true && result.packet.isAck === true;
}

export function assertEventName(event, options = {}) {
  const result = normalizeEventName(event, normalizeOptions(options));

  if (!result.ok) throw result.error;

  return result.event;
}

export function assertAckId(ackId, options = {}) {
  const result = validateAckId(ackId, normalizeOptions(options));

  if (!result.ok) throw result.error;

  return result.ackId;
}

/**
 * Compact observability object.
 * Safe to emit into logs/metrics without large payload retention.
 */
export function packetSummary(packetOrResult) {
  const packet = packetOrResult?.packet || packetOrResult;

  if (!packet || typeof packet !== 'object') {
    return {
      ok: false,
      kind: PACKET_KIND.INVALID
    };
  }

  return {
    ok: true,
    version: packet.version || EVENT_PROTOCOL_VERSION,
    kind: packet.kind || (packet.event === ACK_EVENT ? PACKET_KIND.ACK : PACKET_KIND.EVENT),
    event: packet.event || null,
    hasAck: !!packet.hasAck,
    ackId: packet.ackId ?? null,
    bytes: packet.bytes || 0,
    source: packet.source || null,
    receivedAt: packet.receivedAt || null
  };
}

/**
 * Cluster broadcast packet helpers
 * ---------------------------------------------------------------------------
 * These are not the socket wire format. They are for Redis/cluster adapters
 * that need to relay an already-packed event string across nodes.
 *
 * Expected object:
 * {
 *   senderServer: string,
 *   nsp: string,
 *   room: string,
 *   data: string
 * }
 */
export function tryPackClusterBroadcast(input, options = {}) {
  const opts = normalizeOptions(options);

  if (!isPlainObject(input)) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.CLUSTER_PACKET_INVALID,
      'Cluster broadcast packet must be an object.'
    ));
  }

  const senderServer = String(input.senderServer || '').trim();
  const nsp = String(input.nsp || '/').trim() || '/';
  const room = String(input.room || '').trim();
  const data = input.data;

  if (!senderServer || !room || typeof data !== 'string') {
    return createFailure(protocolError(
      PROTOCOL_ERROR.CLUSTER_PACKET_INVALID,
      'Cluster broadcast packet requires senderServer, room, and packed string data.',
      {
        hasSenderServer: !!senderServer,
        hasRoom: !!room,
        dataType: typeof data
      }
    ));
  }

  const packet = {
    v: 1,
    t: PACKET_KIND.CLUSTER_BROADCAST,
    senderServer,
    nsp,
    room,
    data,
    at: now()
  };

  const encoded = safeStringify(packet, opts);
  if (!encoded.ok) return encoded;

  if (encoded.bytes > opts.maxClusterPacketBytes) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.PACKET_TOO_LARGE,
      `Cluster broadcast packet exceeds ${opts.maxClusterPacketBytes} bytes.`,
      {
        bytes: encoded.bytes,
        max: opts.maxClusterPacketBytes
      }
    ));
  }

  return {
    ok: true,
    payload: encoded.text,
    bytes: encoded.bytes,
    packet
  };
}

export function packClusterBroadcast(input, options = {}) {
  const result = tryPackClusterBroadcast(input, options);

  if (!result.ok) throw result.error;

  return result.payload;
}

export function unpackClusterBroadcast(raw, options = {}) {
  const opts = normalizeOptions(options);
  const input = normalizeRawInput(raw, {
    ...opts,
    maxPacketBytes: opts.maxClusterPacketBytes
  });

  if (!input.ok) return input;

  let parsed;

  try {
    parsed = input.source === 'array' ? input.value : JSON.parse(input.value);
  } catch (error) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.BAD_JSON,
      'Cluster broadcast packet must be valid JSON.',
      { message: error?.message || String(error) }
    ));
  }

  if (!isPlainObject(parsed) || parsed.t !== PACKET_KIND.CLUSTER_BROADCAST) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.CLUSTER_PACKET_INVALID,
      'Cluster broadcast packet has invalid type.'
    ));
  }

  if (
    typeof parsed.senderServer !== 'string' ||
    typeof parsed.nsp !== 'string' ||
    typeof parsed.room !== 'string' ||
    typeof parsed.data !== 'string'
  ) {
    return createFailure(protocolError(
      PROTOCOL_ERROR.CLUSTER_PACKET_INVALID,
      'Cluster broadcast packet has invalid field types.'
    ));
  }

  return createSuccess({
    version: parsed.v || 1,
    kind: PACKET_KIND.CLUSTER_BROADCAST,
    senderServer: parsed.senderServer,
    nsp: parsed.nsp,
    room: parsed.room,
    data: parsed.data,
    bytes: input.bytes,
    raw: input.raw,
    receivedAt: now()
  });
}

/**
 * Factory for dependency-injection / per-namespace protocol options.
 *
 * Example:
 *   const protocol = createEventProtocol({
 *     maxPacketBytes: 1024 * 1024,
 *     allowReservedEvents: false,
 *     reservedEvents: ['__ack__', 'rtc:join']
 *   });
 *
 *   const payload = protocol.pack('chat:message', { text: 'hi' });
 *   const packet = protocol.decodeStrict(payload);
 */
export function createEventProtocol(defaultOptions = {}) {
  const base = normalizeOptions(defaultOptions);

  const merge = (options = {}) => ({
    ...base,
    ...(options || {}),
    reservedEvents: options.reservedEvents
      ? toSet(options.reservedEvents)
      : base.reservedEvents
  });

  return Object.freeze({
    version: EVENT_PROTOCOL_VERSION,
    ACK_EVENT,
    WIRE_FORMAT,
    PACKET_KIND,
    PROTOCOL_ERROR,
    PROTOCOL_CLOSE_CODE,

    pack: (event, data, ackId = null, options = {}) => pack(event, data, ackId, merge(options)),
    tryPack: (event, data, ackId = null, options = {}) => tryPack(event, data, ackId, merge(options)),

    packAck: (ackId, data, options = {}) => packAck(ackId, data, merge(options)),
    tryPackAck: (ackId, data, options = {}) => tryPackAck(ackId, data, merge(options)),

    decode: (raw, options = {}) => decode(raw, merge(options)),
    decodeStrict: (raw, options = {}) => decodeStrict(raw, merge(options)),
    unpack: (raw, options = {}) => unpack(raw, merge(options)),
    unpacked: (raw, options = {}) => unpacked(raw, merge(options)),

    isProtocolPacket: (raw, options = {}) => isProtocolPacket(raw, merge(options)),
    isAckPacket: (raw, options = {}) => isAckPacket(raw, merge(options)),

    assertEventName: (event, options = {}) => assertEventName(event, merge(options)),
    assertAckId: (ackId, options = {}) => assertAckId(ackId, merge(options)),

    ackOk,
    ackError,
    packetSummary,

    packClusterBroadcast: (input, options = {}) => packClusterBroadcast(input, merge(options)),
    tryPackClusterBroadcast: (input, options = {}) => tryPackClusterBroadcast(input, merge(options)),
    unpackClusterBroadcast: (raw, options = {}) => unpackClusterBroadcast(raw, merge(options))
  });
}

export default Object.freeze({
  version: EVENT_PROTOCOL_VERSION,
  ACK_EVENT,
  WIRE_FORMAT,
  PACKET_KIND,
  PROTOCOL_ERROR,
  PROTOCOL_CLOSE_CODE,
  DEFAULT_PROTOCOL_LIMITS,
  DEFAULT_PROTOCOL_OPTIONS,

  ProtocolError,

  pack,
  tryPack,
  packAck,
  tryPackAck,

  decode,
  decodeStrict,
  unpack,
  unpacked,

  isProtocolPacket,
  isAckPacket,

  assertEventName,
  assertAckId,

  ackOk,
  ackError,
  packetSummary,

  packClusterBroadcast,
  tryPackClusterBroadcast,
  unpackClusterBroadcast,

  createEventProtocol
});