'use strict';

// src/redis/core/encoders.js
import { Buffer } from 'node:buffer';

/**
 * RawNode Redis RESP2 Command Encoder
 *
 * Public compatibility:
 * - encodeCommand(args) returns Buffer.
 *
 * Optimized RawNode path:
 * - encodeCommandParts(args) returns Buffer[] for scatter/gather writes.
 *
 * No third-party dependencies.
 */

const CRLF = Buffer.from('\r\n');
const EMPTY_BUFFER = Buffer.alloc(0);
const TRUE_BUFFER = Buffer.from('true');
const FALSE_BUFFER = Buffer.from('false');
const NULL_BUFFER = Buffer.from('null');
const UNDEFINED_BUFFER = Buffer.from('undefined');

const PUBLISH_PREFIX = Buffer.from('*3\r\n$7\r\nPUBLISH\r\n');

const DEFAULT_OPTIONS = Object.freeze({
  maxArgs: 1_000_000,
  maxPipelineCommands: 1_000_000,
  maxBulkBytes: 512 * 1024 * 1024,
  maxCommandBytes: 1024 * 1024 * 1024,
  stringEncoding: 'utf8',

  // Compatibility/safety policy:
  // - strictTypes:false preserves "String(value)" fallback for unusual values.
  // - allowUndefined:false catches accidental bugs.
  strictTypes: false,
  nullAsEmpty: false,
  allowUndefined: false,

  // Header caches
  maxArrayHeaderCache: 256,
  maxBulkHeaderCache: 1024,
  maxBigBulkHeaderCache: 64 * 1024,
});

const ARRAY_HEADER_CACHE = new Array(DEFAULT_OPTIONS.maxArrayHeaderCache + 1);
for (let i = 0; i <= DEFAULT_OPTIONS.maxArrayHeaderCache; i++) {
  ARRAY_HEADER_CACHE[i] = Buffer.from(`*${i}\r\n`);
}

const BULK_HEADER_CACHE = new Array(DEFAULT_OPTIONS.maxBulkHeaderCache + 1);
for (let i = 0; i <= DEFAULT_OPTIONS.maxBulkHeaderCache; i++) {
  BULK_HEADER_CACHE[i] = Buffer.from(`$${i}\r\n`);
}

// Direct-mapped cache for common payload sizes up to 64 KiB.
// Bounded and allocation-friendly for clustered payload sizes.
const BIG_BULK_HEADER_CACHE_SIZE = 4096;
const BIG_BULK_HEADER_MASK = BIG_BULK_HEADER_CACHE_SIZE - 1;
const BIG_BULK_HEADER_KEYS = new Uint32Array(BIG_BULK_HEADER_CACHE_SIZE);
const BIG_BULK_HEADER_VALS = new Array(BIG_BULK_HEADER_CACHE_SIZE);

// Bounded publish channel packet cache.
// String keys are capped; Buffer keys are weakly held.
const PUBLISH_CHANNEL_CACHE_MAX = 4096;
const PUBLISH_CHANNEL_CACHE = new Map();
let PUBLISH_CHANNEL_BUFFER_CACHE = new WeakMap();

let GLOBAL_METRICS_ENABLED = false;

function createMetrics() {
  return {
    commands: 0,
    pipelineCommands: 0,
    pipelines: 0,
    publishes: 0,
    args: 0,
    bytes: 0,
    zeroCopyArgs: 0,
    copiedArgs: 0,
    headerCacheHits: 0,
    headerCacheMisses: 0,
    errors: 0,
  };
}

let GLOBAL_METRICS = createMetrics();

export class RespEncoderError extends TypeError {
  constructor(message, options = {}) {
    super(message);
    this.name = 'RespEncoderError';
    this.code = options.code || 'RESP_ENCODER_ERROR';
    this.argumentIndex = options.argumentIndex;
    this.command = options.command;
    this.length = options.length;
    this.limit = options.limit;
  }
}

function inc(metrics, key, n = 1) {
  if (metrics) metrics[key] += n;
}

function cloneMetrics(m) {
  return {
    commands: m.commands,
    pipelineCommands: m.pipelineCommands,
    pipelines: m.pipelines,
    publishes: m.publishes,
    args: m.args,
    bytes: m.bytes,
    zeroCopyArgs: m.zeroCopyArgs,
    copiedArgs: m.copiedArgs,
    headerCacheHits: m.headerCacheHits,
    headerCacheMisses: m.headerCacheMisses,
    errors: m.errors,
  };
}

function toPositiveInteger(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function normalizeOptions(options = undefined) {
  if (!options) return DEFAULT_NORMALIZED_OPTIONS;
  if (options._rawnodeRespEncoderNormalized === true) return options;

  return {
    _rawnodeRespEncoderNormalized: true,

    maxArgs: toPositiveInteger(options.maxArgs, DEFAULT_OPTIONS.maxArgs, 1),
    maxPipelineCommands: toPositiveInteger(options.maxPipelineCommands, DEFAULT_OPTIONS.maxPipelineCommands, 1),
    maxBulkBytes: toPositiveInteger(options.maxBulkBytes, DEFAULT_OPTIONS.maxBulkBytes, 0),
    maxCommandBytes: toPositiveInteger(options.maxCommandBytes, DEFAULT_OPTIONS.maxCommandBytes, 1),

    stringEncoding: typeof options.stringEncoding === 'string'
      ? options.stringEncoding
      : DEFAULT_OPTIONS.stringEncoding,

    strictTypes: options.strictTypes === true,
    nullAsEmpty: options.nullAsEmpty === true,
    allowUndefined: options.allowUndefined === true,

    metrics: options.metrics === true,
    _metrics: options._metrics || null,
  };
}

const DEFAULT_NORMALIZED_OPTIONS = {
  _rawnodeRespEncoderNormalized: true,
  maxArgs: DEFAULT_OPTIONS.maxArgs,
  maxPipelineCommands: DEFAULT_OPTIONS.maxPipelineCommands,
  maxBulkBytes: DEFAULT_OPTIONS.maxBulkBytes,
  maxCommandBytes: DEFAULT_OPTIONS.maxCommandBytes,
  stringEncoding: DEFAULT_OPTIONS.stringEncoding,
  strictTypes: DEFAULT_OPTIONS.strictTypes,
  nullAsEmpty: DEFAULT_OPTIONS.nullAsEmpty,
  allowUndefined: DEFAULT_OPTIONS.allowUndefined,
  metrics: false,
  _metrics: null,
};

function metricsFor(options) {
  if (options.metrics && options._metrics) return options._metrics;
  return GLOBAL_METRICS_ENABLED ? GLOBAL_METRICS : null;
}

function error(code, message, meta = {}, metrics = null) {
  inc(metrics, 'errors');
  return new RespEncoderError(message, { code, ...meta });
}

function getCommandName(args) {
  if (!Array.isArray(args) || args.length === 0) return undefined;

  const first = args[0];
  if (typeof first === 'string') return first.toUpperCase();
  if (Buffer.isBuffer(first)) return first.toString('utf8').toUpperCase();
  if (first instanceof Uint8Array) {
    return Buffer.from(first.buffer, first.byteOffset, first.byteLength).toString('utf8').toUpperCase();
  }
  return String(first).toUpperCase();
}

function assertCommandArray(args, options, metrics) {
  if (!Array.isArray(args)) {
    throw error(
      'RESP_ENCODER_ARGS_NOT_ARRAY',
      'Redis command must be an array of arguments',
      {},
      metrics,
    );
  }

  if (args.length === 0) {
    throw error(
      'RESP_ENCODER_EMPTY_COMMAND',
      'Redis command must contain at least one argument',
      {},
      metrics,
    );
  }

  if (args.length > options.maxArgs) {
    throw error(
      'RESP_ENCODER_TOO_MANY_ARGUMENTS',
      `Redis command has too many arguments (${args.length} > ${options.maxArgs})`,
      { length: args.length, limit: options.maxArgs },
      metrics,
    );
  }
}

function assertPipelineArray(commands, options, metrics) {
  if (!Array.isArray(commands)) {
    throw error(
      'RESP_ENCODER_PIPELINE_NOT_ARRAY',
      'Redis pipeline must be an array of command arrays',
      {},
      metrics,
    );
  }

  if (commands.length > options.maxPipelineCommands) {
    throw error(
      'RESP_ENCODER_PIPELINE_TOO_LARGE',
      `Redis pipeline has too many commands (${commands.length} > ${options.maxPipelineCommands})`,
      { length: commands.length, limit: options.maxPipelineCommands },
      metrics,
    );
  }
}

function buildIntegerHeader(prefixByte, number) {
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new RangeError('RESP header number must be a non-negative safe integer');
  }

  let n = number;
  let digits = 1;
  while (n >= 10) {
    n = Math.floor(n / 10);
    digits++;
  }

  const out = Buffer.allocUnsafe(1 + digits + 2);
  out[0] = prefixByte;
  out[out.length - 2] = 13; // '\r'
  out[out.length - 1] = 10; // '\n'

  n = number;
  for (let i = digits; i >= 1; i--) {
    const q = Math.floor(n / 10);
    const r = n - q * 10;
    out[i] = 48 + r;
    n = q;
  }

  return out;
}

function arrayHeader(count, metrics) {
  if (count <= DEFAULT_OPTIONS.maxArrayHeaderCache) {
    inc(metrics, 'headerCacheHits');
    return ARRAY_HEADER_CACHE[count];
  }

  inc(metrics, 'headerCacheMisses');
  return buildIntegerHeader(42, count); // '*'
}

function bulkHeader(length, metrics) {
  if (length <= DEFAULT_OPTIONS.maxBulkHeaderCache) {
    inc(metrics, 'headerCacheHits');
    return BULK_HEADER_CACHE[length];
  }

  if (length <= DEFAULT_OPTIONS.maxBigBulkHeaderCache) {
    const idx = length & BIG_BULK_HEADER_MASK;
    if (BIG_BULK_HEADER_KEYS[idx] === length) {
      const hit = BIG_BULK_HEADER_VALS[idx];
      if (hit) {
        inc(metrics, 'headerCacheHits');
        return hit;
      }
    }

    inc(metrics, 'headerCacheMisses');
    const built = buildIntegerHeader(36, length); // '$'
    BIG_BULK_HEADER_KEYS[idx] = length;
    BIG_BULK_HEADER_VALS[idx] = built;
    return built;
  }

  inc(metrics, 'headerCacheMisses');
  return buildIntegerHeader(36, length); // '$'
}

function assertBulkLength(length, options, index, command, metrics) {
  if (length > options.maxBulkBytes) {
    throw error(
      'RESP_ENCODER_BULK_TOO_LARGE',
      `Redis bulk argument is too large (${length} > ${options.maxBulkBytes})`,
      { argumentIndex: index, command, length, limit: options.maxBulkBytes },
      metrics,
    );
  }
}

function normalizeArrayBufferView(value) {
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
}

function normalizeArgument(value, index, command, options, metrics) {
  if (value === undefined) {
    if (!options.allowUndefined) {
      throw error(
        'RESP_ENCODER_UNDEFINED_ARGUMENT',
        'Redis command argument is undefined',
        { argumentIndex: index, command },
        metrics,
      );
    }

    inc(metrics, 'zeroCopyArgs');
    return UNDEFINED_BUFFER;
  }

  if (value === null) {
    inc(metrics, 'zeroCopyArgs');
    return options.nullAsEmpty ? EMPTY_BUFFER : NULL_BUFFER;
  }

  if (Buffer.isBuffer(value)) {
    assertBulkLength(value.length, options, index, command, metrics);
    inc(metrics, 'zeroCopyArgs');
    return value;
  }

  if (typeof value === 'string') {
    const len = Buffer.byteLength(value, options.stringEncoding);
    assertBulkLength(len, options, index, command, metrics);
    inc(metrics, 'copiedArgs');
    return Buffer.from(value, options.stringEncoding);
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw error(
        'RESP_ENCODER_INVALID_NUMBER',
        `Redis command argument must be a finite number, got ${value}`,
        { argumentIndex: index, command },
        metrics,
      );
    }

    const s = String(value);
    assertBulkLength(Buffer.byteLength(s), options, index, command, metrics);
    inc(metrics, 'copiedArgs');
    return Buffer.from(s);
  }

  if (typeof value === 'bigint') {
    const s = value.toString();
    assertBulkLength(Buffer.byteLength(s), options, index, command, metrics);
    inc(metrics, 'copiedArgs');
    return Buffer.from(s);
  }

  if (typeof value === 'boolean') {
    inc(metrics, 'zeroCopyArgs');
    return value ? TRUE_BUFFER : FALSE_BUFFER;
  }

  if (value instanceof ArrayBuffer) {
    assertBulkLength(value.byteLength, options, index, command, metrics);
    inc(metrics, 'zeroCopyArgs');
    return Buffer.from(value);
  }

  if (ArrayBuffer.isView(value)) {
    const buf = normalizeArrayBufferView(value);
    assertBulkLength(buf.length, options, index, command, metrics);
    inc(metrics, 'zeroCopyArgs');
    return buf;
  }

  if (options.strictTypes) {
    throw error(
      'RESP_ENCODER_UNSUPPORTED_ARGUMENT',
      `Unsupported Redis command argument type: ${typeof value}`,
      { argumentIndex: index, command },
      metrics,
    );
  }

  const s = String(value);
  const len = Buffer.byteLength(s, options.stringEncoding);
  assertBulkLength(len, options, index, command, metrics);
  inc(metrics, 'copiedArgs');
  return Buffer.from(s, options.stringEncoding);
}

function buildChannelPacketFromBuffer(channelBuffer, metrics) {
  const header = bulkHeader(channelBuffer.length, metrics);
  const packet = Buffer.allocUnsafe(header.length + channelBuffer.length + 2);
  header.copy(packet, 0);
  channelBuffer.copy(packet, header.length);
  CRLF.copy(packet, header.length + channelBuffer.length);
  return packet;
}

function getPublishChannelPacket(channel, options, metrics) {
  if (typeof channel === 'string') {
    const byteLen = Buffer.byteLength(channel, options.stringEncoding);
    assertBulkLength(byteLen, options, 1, 'PUBLISH', metrics);

    let packet = PUBLISH_CHANNEL_CACHE.get(channel);
    if (packet) return packet;

    const header = bulkHeader(byteLen, metrics);
    packet = Buffer.allocUnsafe(header.length + byteLen + 2);

    header.copy(packet, 0);
    packet.write(channel, header.length, byteLen, options.stringEncoding);
    CRLF.copy(packet, header.length + byteLen);

    if (PUBLISH_CHANNEL_CACHE.size >= PUBLISH_CHANNEL_CACHE_MAX) {
      const firstKey = PUBLISH_CHANNEL_CACHE.keys().next().value;
      if (firstKey !== undefined) PUBLISH_CHANNEL_CACHE.delete(firstKey);
    }

    PUBLISH_CHANNEL_CACHE.set(channel, packet);
    return packet;
  }

  if (Buffer.isBuffer(channel)) {
    assertBulkLength(channel.length, options, 1, 'PUBLISH', metrics);

    let packet = PUBLISH_CHANNEL_BUFFER_CACHE.get(channel);
    if (packet) return packet;

    packet = buildChannelPacketFromBuffer(channel, metrics);
    PUBLISH_CHANNEL_BUFFER_CACHE.set(channel, packet);
    return packet;
  }

  const normalized = normalizeArgument(channel, 1, 'PUBLISH', options, metrics);
  return buildChannelPacketFromBuffer(normalized, metrics);
}

function commandByteLimitCheck(totalBytes, options, command, metrics) {
  if (totalBytes > options.maxCommandBytes) {
    throw error(
      'RESP_ENCODER_COMMAND_TOO_LARGE',
      `Redis command is too large (${totalBytes} > ${options.maxCommandBytes})`,
      { command, length: totalBytes, limit: options.maxCommandBytes },
      metrics,
    );
  }
}

/**
 * Optimized scatter/gather command encoder.
 *
 * @param {Array<unknown>} args
 * @param {object} options
 * @returns {Buffer[]}
 */
export function encodeCommandParts(args, options = undefined) {
  const opts = normalizeOptions(options);
  const metrics = metricsFor(opts);
  const command = getCommandName(args);

  assertCommandArray(args, opts, metrics);

  const count = args.length;
  const parts = new Array(1 + count * 3);

  let p = 0;
  let totalBytes = 0;

  const array = arrayHeader(count, metrics);
  parts[p++] = array;
  totalBytes += array.length;

  for (let i = 0; i < count; i++) {
    const argBuf = normalizeArgument(args[i], i, command, opts, metrics);
    const header = bulkHeader(argBuf.length, metrics);

    totalBytes += header.length + argBuf.length + 2;
    commandByteLimitCheck(totalBytes, opts, command, metrics);

    parts[p++] = header;
    parts[p++] = argBuf;
    parts[p++] = CRLF;
  }

  inc(metrics, 'commands');
  inc(metrics, 'args', count);
  inc(metrics, 'bytes', totalBytes);

  return parts;
}

/**
 * Backward-compatible single Buffer encoder.
 *
 * Existing code that expects encodeCommand(args) to return Buffer should continue working.
 */
export function encodeCommandBuffer(args, options = undefined) {
  return Buffer.concat(encodeCommandParts(args, options));
}

/**
 * Legacy-compatible export.
 *
 * Important:
 * - Returns Buffer.
 * - RawNode high-throughput internals should prefer encodeCommandParts().
 */
export function encodeCommand(args, options = undefined) {
  return encodeCommandBuffer(args, options);
}

/**
 * Encode many commands into one flattened Buffer[].
 * Encodes all commands before caller should enqueue pending resolvers.
 *
 * @param {Array<Array<unknown>>} commands
 * @param {object} options
 * @returns {Buffer[]}
 */
export function encodePipeline(commands, options = undefined) {
  const opts = normalizeOptions(options);
  const metrics = metricsFor(opts);

  assertPipelineArray(commands, opts, metrics);

  if (commands.length === 0) return [];

  const encoded = new Array(commands.length);
  let totalParts = 0;

  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i];

    if (!Array.isArray(cmd)) {
      throw error(
        'RESP_ENCODER_PIPELINE_COMMAND_NOT_ARRAY',
        'Each Redis pipeline item must be a command array',
        { argumentIndex: i },
        metrics,
      );
    }

    const parts = encodeCommandParts(cmd, opts);
    encoded[i] = parts;
    totalParts += parts.length;
  }

  const flat = new Array(totalParts);
  let p = 0;

  for (let i = 0; i < encoded.length; i++) {
    const parts = encoded[i];
    for (let j = 0; j < parts.length; j++) {
      flat[p++] = parts[j];
    }
  }

  inc(metrics, 'pipelines');
  inc(metrics, 'pipelineCommands', commands.length);

  return flat;
}

export function encodePipelineBuffer(commands, options = undefined) {
  return Buffer.concat(encodePipeline(commands, options));
}

/**
 * Optimized PUBLISH encoder for any supported payload type.
 *
 * Returns Buffer[]:
 * [
 *   "*3\r\n$7\r\nPUBLISH\r\n",
 *   "$<channelLen>\r\n<channel>\r\n",
 *   "$<payloadLen>\r\n",
 *   payload,
 *   "\r\n"
 * ]
 */
export function encodePublish(channel, payload, options = undefined) {
  const opts = normalizeOptions(options);
  const metrics = metricsFor(opts);

  if (payload === undefined && !opts.allowUndefined) {
    throw error(
      'RESP_ENCODER_UNDEFINED_ARGUMENT',
      'PUBLISH payload is undefined',
      { argumentIndex: 2, command: 'PUBLISH' },
      metrics,
    );
  }

  const payloadBuf = normalizeArgument(payload, 2, 'PUBLISH', opts, metrics);
  return encodePublishBuffer(channel, payloadBuf, opts);
}

/**
 * Optimized PUBLISH encoder for payloads that are already Buffer.
 * The name means "payload is Buffer"; return shape is still Buffer[].
 */
export function encodePublishBuffer(channel, payloadBuf, options = undefined) {
  const opts = normalizeOptions(options);
  const metrics = metricsFor(opts);

  if (!Buffer.isBuffer(payloadBuf)) {
    throw error(
      'RESP_ENCODER_PUBLISH_PAYLOAD_NOT_BUFFER',
      'encodePublishBuffer(channel, payloadBuf) expects payloadBuf to be Buffer',
      { argumentIndex: 2, command: 'PUBLISH' },
      metrics,
    );
  }

  assertBulkLength(payloadBuf.length, opts, 2, 'PUBLISH', metrics);

  const channelPacket = getPublishChannelPacket(channel, opts, metrics);
  const payloadHeader = bulkHeader(payloadBuf.length, metrics);

  const totalBytes =
    PUBLISH_PREFIX.length +
    channelPacket.length +
    payloadHeader.length +
    payloadBuf.length +
    2;

  commandByteLimitCheck(totalBytes, opts, 'PUBLISH', metrics);

  inc(metrics, 'commands');
  inc(metrics, 'publishes');
  inc(metrics, 'args', 3);
  inc(metrics, 'bytes', totalBytes);
  inc(metrics, 'zeroCopyArgs');

  return [
    PUBLISH_PREFIX,
    channelPacket,
    payloadHeader,
    payloadBuf,
    CRLF,
  ];
}

/**
 * Compatibility helper when a caller truly needs one Buffer for PUBLISH.
 */
export function encodePublishCommandBuffer(channel, payload, options = undefined) {
  return Buffer.concat(encodePublish(channel, payload, options));
}

export function enableEncoderMetrics(enabled = true) {
  GLOBAL_METRICS_ENABLED = !!enabled;
}

export function encoderMetrics() {
  return cloneMetrics(GLOBAL_METRICS);
}

export function resetEncoderMetrics() {
  GLOBAL_METRICS = createMetrics();
}

export function clearEncoderCaches() {
  BIG_BULK_HEADER_KEYS.fill(0);
  BIG_BULK_HEADER_VALS.fill(undefined);
  PUBLISH_CHANNEL_CACHE.clear();
  PUBLISH_CHANNEL_BUFFER_CACHE = new WeakMap();
}

export function encoderSnapshot() {
  let bigHeaderEntries = 0;
  for (let i = 0; i < BIG_BULK_HEADER_VALS.length; i++) {
    if (BIG_BULK_HEADER_VALS[i]) bigHeaderEntries++;
  }

  return {
    metricsEnabled: GLOBAL_METRICS_ENABLED,
    defaults: {
      maxArgs: DEFAULT_OPTIONS.maxArgs,
      maxPipelineCommands: DEFAULT_OPTIONS.maxPipelineCommands,
      maxBulkBytes: DEFAULT_OPTIONS.maxBulkBytes,
      maxCommandBytes: DEFAULT_OPTIONS.maxCommandBytes,
      stringEncoding: DEFAULT_OPTIONS.stringEncoding,
      strictTypes: DEFAULT_OPTIONS.strictTypes,
      nullAsEmpty: DEFAULT_OPTIONS.nullAsEmpty,
      allowUndefined: DEFAULT_OPTIONS.allowUndefined,
    },
    caches: {
      arrayHeaderCache: ARRAY_HEADER_CACHE.length,
      bulkHeaderCache: BULK_HEADER_CACHE.length,
      bigBulkHeaderCacheEntries: bigHeaderEntries,
      bigBulkHeaderCacheSize: BIG_BULK_HEADER_CACHE_SIZE,
      publishChannelCacheSize: PUBLISH_CHANNEL_CACHE.size,
      publishChannelCacheMax: PUBLISH_CHANNEL_CACHE_MAX,
    },
  };
}

export function createCommandEncoder(options = {}) {
  const localMetrics = createMetrics();
  const opts = normalizeOptions({
    ...options,
    metrics: options.metrics === true,
    _metrics: localMetrics,
  });

  return {
    encodeCommand: (args) => encodeCommand(args, opts),
    encodeCommandBuffer: (args) => encodeCommandBuffer(args, opts),
    encodeCommandParts: (args) => encodeCommandParts(args, opts),
    encodePipeline: (commands) => encodePipeline(commands, opts),
    encodePipelineBuffer: (commands) => encodePipelineBuffer(commands, opts),
    encodePublish: (channel, payload) => encodePublish(channel, payload, opts),
    encodePublishBuffer: (channel, payloadBuf) => encodePublishBuffer(channel, payloadBuf, opts),
    encodePublishCommandBuffer: (channel, payload) => encodePublishCommandBuffer(channel, payload, opts),

    enableMetrics(enabled = true) {
      opts.metrics = !!enabled;
    },

    metrics() {
      return cloneMetrics(localMetrics);
    },

    resetMetrics() {
      const next = createMetrics();
      Object.assign(localMetrics, next);
    },

    snapshot() {
      return {
        options: {
          maxArgs: opts.maxArgs,
          maxPipelineCommands: opts.maxPipelineCommands,
          maxBulkBytes: opts.maxBulkBytes,
          maxCommandBytes: opts.maxCommandBytes,
          stringEncoding: opts.stringEncoding,
          strictTypes: opts.strictTypes,
          nullAsEmpty: opts.nullAsEmpty,
          allowUndefined: opts.allowUndefined,
          metrics: opts.metrics,
        },
        metrics: cloneMetrics(localMetrics),
        global: encoderSnapshot(),
      };
    },
  };
}
