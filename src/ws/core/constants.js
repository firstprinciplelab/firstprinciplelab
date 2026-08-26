'use strict';

// src/ws/core/constants.js

/**
 * RawNode WebSocket Core Constants
 * ---------------------------------------------------------------------------
 * Central RFC6455 / RawNode WS contract file.
 *
 * Compatibility guarantee:
 * These existing exports MUST remain stable because current RawNode core files
 * import them directly:
 *
 * - WS_MAGIC_STRING
 * - WS_VERSION
 * - OPCODES
 * - STATE
 * - MAX_PAYLOAD
 *
 * New exports are additive and safe.
 */

// -----------------------------------------------------------------------------
// RFC 6455 handshake
// -----------------------------------------------------------------------------

/**
 * RFC6455 Sec-WebSocket-Key accept magic value.
 */
export const WS_MAGIC_STRING = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/**
 * Strict RFC6455 websocket version.
 */
export const WS_VERSION = '13';

/**
 * Protocol labels used in HTTP Upgrade headers.
 */
export const WS_PROTOCOL = Object.freeze({
  NAME: 'websocket',
  SCHEME: 'ws',
  SECURE_SCHEME: 'wss',
  VERSION: WS_VERSION,
  MAGIC_STRING: WS_MAGIC_STRING
});

/**
 * HTTP headers used during handshake.
 */
export const WS_HEADERS = Object.freeze({
  UPGRADE: 'upgrade',
  CONNECTION: 'connection',
  SEC_WEBSOCKET_KEY: 'sec-websocket-key',
  SEC_WEBSOCKET_ACCEPT: 'sec-websocket-accept',
  SEC_WEBSOCKET_VERSION: 'sec-websocket-version',
  SEC_WEBSOCKET_PROTOCOL: 'sec-websocket-protocol',
  SEC_WEBSOCKET_EXTENSIONS: 'sec-websocket-extensions',
  ORIGIN: 'origin',
  HOST: 'host',
  X_FORWARDED_FOR: 'x-forwarded-for',
  X_FORWARDED_PROTO: 'x-forwarded-proto'
});

export const HTTP_STATUS = Object.freeze({
  SWITCHING_PROTOCOLS: 101,
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  PAYLOAD_TOO_LARGE: 413,
  UPGRADE_REQUIRED: 426,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500
});

export const HTTP_REASON = Object.freeze({
  101: 'Switching Protocols',
  400: 'Bad Request',
  403: 'Forbidden',
  413: 'Payload Too Large',
  426: 'Upgrade Required',
  429: 'Too Many Requests',
  500: 'Internal Server Error'
});

// -----------------------------------------------------------------------------
// RFC 6455 opcodes
// -----------------------------------------------------------------------------

/**
 * Standard WebSocket opcodes.
 *
 * Keep object name stable: connection.js and receiver.js rely on OPCODES.TEXT,
 * OPCODES.BINARY, etc.
 */
export const OPCODES = Object.freeze({
  CONTINUATION: 0x0,
  TEXT: 0x1,
  BINARY: 0x2,
  CLOSE: 0x8,
  PING: 0x9,
  PONG: 0xA
});

export const OPCODE_NAMES = Object.freeze({
  [OPCODES.CONTINUATION]: 'CONTINUATION',
  [OPCODES.TEXT]: 'TEXT',
  [OPCODES.BINARY]: 'BINARY',
  [OPCODES.CLOSE]: 'CLOSE',
  [OPCODES.PING]: 'PING',
  [OPCODES.PONG]: 'PONG'
});

export const DATA_OPCODES = Object.freeze(new Set([
  OPCODES.TEXT,
  OPCODES.BINARY
]));

export const CONTROL_OPCODES = Object.freeze(new Set([
  OPCODES.CLOSE,
  OPCODES.PING,
  OPCODES.PONG
]));

export const VALID_OPCODES = Object.freeze(new Set([
  OPCODES.CONTINUATION,
  OPCODES.TEXT,
  OPCODES.BINARY,
  OPCODES.CLOSE,
  OPCODES.PING,
  OPCODES.PONG
]));

/**
 * Reserved opcode ranges.
 */
export const RESERVED_OPCODES = Object.freeze(new Set([
  0x3, 0x4, 0x5, 0x6, 0x7,
  0xB, 0xC, 0xD, 0xE, 0xF
]));

// -----------------------------------------------------------------------------
// Frame bit flags
// -----------------------------------------------------------------------------

export const FRAME_BITS = Object.freeze({
  FIN: 0x80,
  RSV1: 0x40,
  RSV2: 0x20,
  RSV3: 0x10,
  OPCODE: 0x0F,
  MASK: 0x80,
  PAYLOAD_LENGTH: 0x7F
});

export const FRAME_LENGTH = Object.freeze({
  /**
   * Payload len directly encoded in second byte.
   */
  SMALL_MAX: 125,

  /**
   * 16-bit extended payload marker.
   */
  EXT_16: 126,

  /**
   * 64-bit extended payload marker.
   */
  EXT_64: 127,

  /**
   * Control frames must be <= 125 bytes.
   */
  CONTROL_MAX: 125,

  /**
   * UInt16 max.
   */
  UINT16_MAX: 0xFFFF,

  /**
   * RFC6455 payload length is 63-bit signed safe domain.
   * JS cannot safely represent every 63-bit value, so runtime should compare
   * BigInt lengths against MAX_PAYLOAD_BIGINT before Number() conversion.
   */
  UINT63_MAX: 0x7FFFFFFFFFFFFFFFn
});

// -----------------------------------------------------------------------------
// Parser states
// -----------------------------------------------------------------------------

/**
 * Internal parsing states.
 *
 * Keep object name stable: receiver.js relies on STATE.READ_HEADER, etc.
 */
export const STATE = Object.freeze({
  READ_HEADER: 1,
  READ_EXT_LENGTH: 2,
  READ_MASK: 3,
  READ_PAYLOAD: 4
});

export const STATE_NAMES = Object.freeze({
  [STATE.READ_HEADER]: 'READ_HEADER',
  [STATE.READ_EXT_LENGTH]: 'READ_EXT_LENGTH',
  [STATE.READ_MASK]: 'READ_MASK',
  [STATE.READ_PAYLOAD]: 'READ_PAYLOAD'
});

// -----------------------------------------------------------------------------
// Limits
// -----------------------------------------------------------------------------

/**
 * Existing security limit.
 *
 * Keep export name stable: receiver.js and connection.js import MAX_PAYLOAD.
 */
export const MAX_PAYLOAD = 10 * 1024 * 1024; // 10MB

export const MAX_PAYLOAD_BIGINT = BigInt(MAX_PAYLOAD);

export const WS_LIMITS = Object.freeze({
  /**
   * Maximum application message payload.
   */
  MAX_PAYLOAD,

  /**
   * Control frame max payload length from RFC6455.
   */
  MAX_CONTROL_PAYLOAD: FRAME_LENGTH.CONTROL_MAX,

  /**
   * Conservative default max handshake header bytes.
   */
  MAX_HANDSHAKE_HEADER_BYTES: 16 * 1024,

  /**
   * Maximum Sec-WebSocket-Key raw header length.
   */
  MAX_KEY_HEADER_BYTES: 256,

  /**
   * Base64 Sec-WebSocket-Key expected decoded byte length.
   */
  WEBSOCKET_KEY_BYTES: 16,

  /**
   * Maximum accepted close reason bytes.
   */
  MAX_CLOSE_REASON_BYTES: 123,

  /**
   * Max extension header size before rejecting as abusive.
   */
  MAX_EXTENSION_HEADER_BYTES: 8 * 1024,

  /**
   * Max subprotocol list header size.
   */
  MAX_PROTOCOL_HEADER_BYTES: 4 * 1024,

  /**
   * Default outgoing raw frame chunk size.
   */
  WRITE_CHUNK_SIZE: 16 * 1024,

  /**
   * Default outgoing queue safety cap.
   */
  OUTGOING_QUEUE_MAX_BYTES: 4 * 1024 * 1024,

  /**
   * Default incoming receiver buffer safety cap.
   * This is intentionally a bit above MAX_PAYLOAD because frames have headers.
   */
  RECEIVER_BUFFER_MAX_BYTES: MAX_PAYLOAD + 128
});

// -----------------------------------------------------------------------------
// Default runtime options
// -----------------------------------------------------------------------------

export const WS_DEFAULTS = Object.freeze({
  HEARTBEAT_INTERVAL_MS: 30_000,
  HEARTBEAT_PAYLOAD: 'hrtbt',

  /**
   * Avoid compressing tiny realtime messages by default.
   */
  COMPRESS_THRESHOLD_BYTES: 1024,

  /**
   * Close timeout after close frame is written.
   */
  CLOSE_GRACE_MS: 1_000,

  /**
   * Handshake timeout if future router/server implements timer.
   */
  HANDSHAKE_TIMEOUT_MS: 10_000,

  /**
   * Idle connection timeout if future runtime enables idle eviction.
   */
  IDLE_TIMEOUT_MS: 0,

  /**
   * Default compression negotiation.
   */
  COMPRESS: false
});

// -----------------------------------------------------------------------------
// Extensions / compression
// -----------------------------------------------------------------------------

export const WS_EXTENSIONS = Object.freeze({
  PERMESSAGE_DEFLATE: 'permessage-deflate',

  /**
   * RFC7692 parameters.
   */
  CLIENT_NO_CONTEXT_TAKEOVER: 'client_no_context_takeover',
  SERVER_NO_CONTEXT_TAKEOVER: 'server_no_context_takeover',
  CLIENT_MAX_WINDOW_BITS: 'client_max_window_bits',
  SERVER_MAX_WINDOW_BITS: 'server_max_window_bits'
});

export const WS_EXTENSION_DEFAULTS = Object.freeze({
  enabled: false,
  thresholdBytes: WS_DEFAULTS.COMPRESS_THRESHOLD_BYTES,
  serverNoContextTakeover: true,
  clientNoContextTakeover: true
});

// -----------------------------------------------------------------------------
// Close codes
// -----------------------------------------------------------------------------

export const CLOSE_CODES = Object.freeze({
  NORMAL: 1000,
  GOING_AWAY: 1001,
  PROTOCOL_ERROR: 1002,
  UNSUPPORTED_DATA: 1003,

  /**
   * 1004 is reserved.
   */
  RESERVED_1004: 1004,

  /**
   * 1005 and 1006 are pseudo-codes and must not be sent on the wire.
   */
  NO_STATUS_RECEIVED: 1005,
  ABNORMAL_CLOSURE: 1006,

  INVALID_FRAME_PAYLOAD_DATA: 1007,
  POLICY_VIOLATION: 1008,
  MESSAGE_TOO_BIG: 1009,
  MANDATORY_EXTENSION: 1010,
  INTERNAL_ERROR: 1011,
  SERVICE_RESTART: 1012,
  TRY_AGAIN_LATER: 1013,
  BAD_GATEWAY: 1014,

  /**
   * 1015 is pseudo-code for TLS failure and must not be sent on the wire.
   */
  TLS_HANDSHAKE: 1015
});

export const CLOSE_REASON = Object.freeze({
  [CLOSE_CODES.NORMAL]: 'Normal Closure',
  [CLOSE_CODES.GOING_AWAY]: 'Going Away',
  [CLOSE_CODES.PROTOCOL_ERROR]: 'Protocol Error',
  [CLOSE_CODES.UNSUPPORTED_DATA]: 'Unsupported Data',
  [CLOSE_CODES.NO_STATUS_RECEIVED]: 'No Status Received',
  [CLOSE_CODES.ABNORMAL_CLOSURE]: 'Abnormal Closure',
  [CLOSE_CODES.INVALID_FRAME_PAYLOAD_DATA]: 'Invalid Frame Payload Data',
  [CLOSE_CODES.POLICY_VIOLATION]: 'Policy Violation',
  [CLOSE_CODES.MESSAGE_TOO_BIG]: 'Message Too Big',
  [CLOSE_CODES.MANDATORY_EXTENSION]: 'Mandatory Extension',
  [CLOSE_CODES.INTERNAL_ERROR]: 'Internal Error',
  [CLOSE_CODES.SERVICE_RESTART]: 'Service Restart',
  [CLOSE_CODES.TRY_AGAIN_LATER]: 'Try Again Later',
  [CLOSE_CODES.BAD_GATEWAY]: 'Bad Gateway',
  [CLOSE_CODES.TLS_HANDSHAKE]: 'TLS Handshake Failure'
});

export const CLOSE_CODE_TYPE = Object.freeze({
  /**
   * Codes that must not be sent in a close frame.
   */
  UNSENDABLE: Object.freeze(new Set([
    CLOSE_CODES.NO_STATUS_RECEIVED,
    CLOSE_CODES.ABNORMAL_CLOSURE,
    CLOSE_CODES.TLS_HANDSHAKE
  ])),

  /**
   * Reserved by spec / future use.
   */
  RESERVED: Object.freeze(new Set([
    CLOSE_CODES.RESERVED_1004
  ])),

  /**
   * Valid application custom range.
   */
  APPLICATION_MIN: 3000,
  APPLICATION_MAX: 4999
});

// -----------------------------------------------------------------------------
// Error codes
// -----------------------------------------------------------------------------

export const WS_ERROR = Object.freeze({
  BAD_REQUEST: 'WS_BAD_REQUEST',
  BAD_METHOD: 'WS_BAD_METHOD',
  BAD_UPGRADE: 'WS_BAD_UPGRADE',
  BAD_CONNECTION_HEADER: 'WS_BAD_CONNECTION_HEADER',
  MISSING_KEY: 'WS_MISSING_KEY',
  BAD_KEY: 'WS_BAD_KEY',
  BAD_VERSION: 'WS_BAD_VERSION',
  BAD_ORIGIN: 'WS_BAD_ORIGIN',
  BAD_PROTOCOL: 'WS_BAD_PROTOCOL',
  BAD_EXTENSION: 'WS_BAD_EXTENSION',
  PAYLOAD_TOO_LARGE: 'WS_PAYLOAD_TOO_LARGE',
  FRAME_TOO_LARGE: 'WS_FRAME_TOO_LARGE',
  CONTROL_FRAME_TOO_LARGE: 'WS_CONTROL_FRAME_TOO_LARGE',
  CONTROL_FRAME_FRAGMENTED: 'WS_CONTROL_FRAME_FRAGMENTED',
  UNMASKED_CLIENT_FRAME: 'WS_UNMASKED_CLIENT_FRAME',
  MASKED_SERVER_FRAME: 'WS_MASKED_SERVER_FRAME',
  INVALID_OPCODE: 'WS_INVALID_OPCODE',
  INVALID_RSV: 'WS_INVALID_RSV',
  INVALID_CLOSE_CODE: 'WS_INVALID_CLOSE_CODE',
  INVALID_UTF8: 'WS_INVALID_UTF8',
  COMPRESSION_NOT_NEGOTIATED: 'WS_COMPRESSION_NOT_NEGOTIATED',
  BACKPRESSURE_OVERFLOW: 'WS_BACKPRESSURE_OVERFLOW',
  SOCKET_CLOSED: 'WS_SOCKET_CLOSED',
  INTERNAL_ERROR: 'WS_INTERNAL_ERROR'
});

// -----------------------------------------------------------------------------
// Utility helpers
// -----------------------------------------------------------------------------

export function opcodeName(opcode) {
  return OPCODE_NAMES[opcode] || `UNKNOWN_${opcode}`;
}

export function stateName(state) {
  return STATE_NAMES[state] || `UNKNOWN_${state}`;
}

export function isValidOpcode(opcode) {
  return VALID_OPCODES.has(opcode);
}

export function isDataOpcode(opcode) {
  return DATA_OPCODES.has(opcode);
}

export function isControlOpcode(opcode) {
  return CONTROL_OPCODES.has(opcode);
}

export function isReservedOpcode(opcode) {
  return RESERVED_OPCODES.has(opcode);
}

export function isFinalFrame(byte0) {
  return (byte0 & FRAME_BITS.FIN) === FRAME_BITS.FIN;
}

export function hasRsv1(byte0) {
  return (byte0 & FRAME_BITS.RSV1) === FRAME_BITS.RSV1;
}

export function hasRsv2(byte0) {
  return (byte0 & FRAME_BITS.RSV2) === FRAME_BITS.RSV2;
}

export function hasRsv3(byte0) {
  return (byte0 & FRAME_BITS.RSV3) === FRAME_BITS.RSV3;
}

export function frameOpcode(byte0) {
  return byte0 & FRAME_BITS.OPCODE;
}

export function isMasked(byte1) {
  return (byte1 & FRAME_BITS.MASK) === FRAME_BITS.MASK;
}

export function initialPayloadLength(byte1) {
  return byte1 & FRAME_BITS.PAYLOAD_LENGTH;
}

export function isValidCloseCode(code) {
  const n = Number(code);

  if (!Number.isInteger(n)) return false;
  if (n < CLOSE_CODES.NORMAL || n > CLOSE_CODE_TYPE.APPLICATION_MAX) return false;

  if (CLOSE_CODE_TYPE.UNSENDABLE.has(n)) return false;
  if (CLOSE_CODE_TYPE.RESERVED.has(n)) return false;

  /**
   * 1016-2999 are reserved by WebSocket spec/IANA.
   */
  if (n >= 1016 && n <= 2999) return false;

  return true;
}

export function isApplicationCloseCode(code) {
  const n = Number(code);
  return Number.isInteger(n) &&
    n >= CLOSE_CODE_TYPE.APPLICATION_MIN &&
    n <= CLOSE_CODE_TYPE.APPLICATION_MAX;
}

export function closeReasonForCode(code) {
  return CLOSE_REASON[code] || 'Unknown';
}

export function isPayloadWithinLimit(length, limit = MAX_PAYLOAD) {
  if (typeof length === 'bigint') {
    return length <= BigInt(limit);
  }

  const n = Number(length);
  return Number.isFinite(n) && n >= 0 && n <= limit;
}

export function isControlPayloadLength(length) {
  const n = Number(length);
  return Number.isFinite(n) && n >= 0 && n <= FRAME_LENGTH.CONTROL_MAX;
}

export function shouldUseExtended16(length) {
  return length >= FRAME_LENGTH.EXT_16 && length <= FRAME_LENGTH.UINT16_MAX;
}

export function shouldUseExtended64(length) {
  return length > FRAME_LENGTH.UINT16_MAX;
}

/**
 * Export a compact contract useful for docs/tests.
 */
export function wsCoreContract() {
  return {
    version: WS_VERSION,
    magic: WS_MAGIC_STRING,
    maxPayload: MAX_PAYLOAD,
    opcodes: { ...OPCODES },
    states: { ...STATE },
    closeCodes: { ...CLOSE_CODES },
    limits: { ...WS_LIMITS },
    defaults: { ...WS_DEFAULTS },
    extensions: { ...WS_EXTENSIONS }
  };
}

export default Object.freeze({
  WS_MAGIC_STRING,
  WS_VERSION,
  WS_PROTOCOL,
  WS_HEADERS,

  HTTP_STATUS,
  HTTP_REASON,

  OPCODES,
  OPCODE_NAMES,
  DATA_OPCODES,
  CONTROL_OPCODES,
  VALID_OPCODES,
  RESERVED_OPCODES,

  FRAME_BITS,
  FRAME_LENGTH,

  STATE,
  STATE_NAMES,

  MAX_PAYLOAD,
  MAX_PAYLOAD_BIGINT,
  WS_LIMITS,
  WS_DEFAULTS,

  WS_EXTENSIONS,
  WS_EXTENSION_DEFAULTS,

  CLOSE_CODES,
  CLOSE_REASON,
  CLOSE_CODE_TYPE,

  WS_ERROR,

  opcodeName,
  stateName,
  isValidOpcode,
  isDataOpcode,
  isControlOpcode,
  isReservedOpcode,
  isFinalFrame,
  hasRsv1,
  hasRsv2,
  hasRsv3,
  frameOpcode,
  isMasked,
  initialPayloadLength,
  isValidCloseCode,
  isApplicationCloseCode,
  closeReasonForCode,
  isPayloadWithinLimit,
  isControlPayloadLength,
  shouldUseExtended16,
  shouldUseExtended64,
  wsCoreContract
});
