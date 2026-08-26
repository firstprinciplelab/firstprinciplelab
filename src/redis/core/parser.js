'use strict';

// src/redis/core/parser.js

import { Buffer } from 'node:buffer';

/**
 * RawNode Redis RESP Parser
 *
 * Production goals:
 * - RESP2 fast path by default.
 * - Optional RESP3 readiness without taxing RESP2 hot path.
 * - No Buffer.concat() in ingest hot path.
 * - Bounded memory, bounded line length, bounded bulk length, bounded depth.
 * - Structured parser errors for observability.
 * - Backward-compatible public API:
 *     const parser = new RespParser();
 *     const replies = parser.process(chunk);
 */

const TYPES = Object.freeze({
  // RESP2
  SIMPLE_STRING: 43, // '+'
  ERROR: 45,         // '-'
  INTEGER: 58,       // ':'
  BULK_STRING: 36,   // '$'
  ARRAY: 42,         // '*'

  // RESP3
  BLOB_ERROR: 33,    // '!'
  BOOLEAN: 35,       // '#'
  DOUBLE: 44,        // ','
  BIG_NUMBER: 40,    // '('
  VERBATIM_STRING: 61, // '='
  MAP: 37,           // '%'
  SET: 126,          // '~'
  PUSH: 62,          // '>'
  NULL: 95,          // '_'
  ATTRIBUTE: 124,    // '|'
});

const CR = 13;
const LF = 10;
const DASH = 45;
const QUESTION = 63;
const COLON = 58;

const EMPTY_BUFFER = Buffer.alloc(0);
const WAIT_FOR_MORE_DATA = Symbol('WAIT_FOR_MORE_DATA');

const DEFAULT_OPTIONS = Object.freeze({
  protocol: 'RESP2',

  // Safety limits
  maxBufferedBytes: 64 * 1024 * 1024,
  maxReplyBytes: 64 * 1024 * 1024,
  maxBulkBytes: 32 * 1024 * 1024,
  maxArrayLength: 1_000_000,
  maxLineBytes: 1024 * 1024,
  maxDepth: 256,

  // Return behavior
  returnBuffers: true,
  bigint: false,

  // RESP3 shaping
  mapsAsObjects: false,
  setsAsArrays: false,
  pushAsArray: false,

  // Safety / diagnostics
  strict: true,
  metrics: false,
  resetOnProtocolError: true,

  // Compaction tuning
  compactAfterChunks: 64,

  // Optional mitigation for long-lived tiny Buffer replies retaining large socket chunks.
  // 0 preserves fastest zero-copy behavior.
  copyBulkStringsBelowBytes: 0,
});

export class RespParserError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'RespParserError';
    this.code = options.code || 'RESP_PROTOCOL_ERROR';
    this.protocol = options.protocol || 'RESP2';
    this.type = options.type;
    this.offset = options.offset ?? 0;
    this.bufferedBytes = options.bufferedBytes ?? 0;
    this.fatal = options.fatal !== false;

    if (options.detail !== undefined) this.detail = options.detail;
    if (options.expected !== undefined) this.expected = options.expected;
    if (options.actual !== undefined) this.actual = options.actual;
  }
}

function toLimit(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n < min) return fallback;
  return Math.floor(n);
}

function normalizeProtocol(options) {
  if (options.resp3 === true) return 'RESP3';
  const raw = options.protocol || DEFAULT_OPTIONS.protocol;
  const s = String(raw).toUpperCase();
  return s === 'RESP3' ? 'RESP3' : 'RESP2';
}

function normalizeOptions(options = {}) {
  const protocol = normalizeProtocol(options);

  return {
    protocol,

    maxBufferedBytes: toLimit(options.maxBufferedBytes, DEFAULT_OPTIONS.maxBufferedBytes, 1),
    maxReplyBytes: toLimit(options.maxReplyBytes, options.maxBufferedBytes ?? DEFAULT_OPTIONS.maxReplyBytes, 1),
    maxBulkBytes: toLimit(options.maxBulkBytes, DEFAULT_OPTIONS.maxBulkBytes, 0),
    maxArrayLength: toLimit(options.maxArrayLength, DEFAULT_OPTIONS.maxArrayLength, 0),
    maxLineBytes: toLimit(options.maxLineBytes, DEFAULT_OPTIONS.maxLineBytes, 1),
    maxDepth: toLimit(options.maxDepth, DEFAULT_OPTIONS.maxDepth, 1),

    returnBuffers: options.returnBuffers !== false,
    bigint: options.bigint === true,

    mapsAsObjects: options.mapsAsObjects === true,
    setsAsArrays: options.setsAsArrays === true,
    pushAsArray: options.pushAsArray === true,

    strict: options.strict !== false,
    metrics: options.metrics === true,
    resetOnProtocolError: options.resetOnProtocolError !== false,

    compactAfterChunks: toLimit(options.compactAfterChunks, DEFAULT_OPTIONS.compactAfterChunks, 1),
    copyBulkStringsBelowBytes: toLimit(options.copyBulkStringsBelowBytes, DEFAULT_OPTIONS.copyBulkStringsBelowBytes, 0),
  };
}

function normalizeChunk(chunk) {
  if (Buffer.isBuffer(chunk)) return chunk;
  if (chunk instanceof Uint8Array) {
    return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  }
  if (typeof chunk === 'string') return Buffer.from(chunk);
  throw new TypeError('RespParser.process(chunk) expects Buffer, Uint8Array, or string');
}

function typeToChar(type) {
  return typeof type === 'number' ? String.fromCharCode(type) : undefined;
}

function isResp3OnlyType(type) {
  switch (type) {
    case TYPES.BLOB_ERROR:
    case TYPES.BOOLEAN:
    case TYPES.DOUBLE:
    case TYPES.BIG_NUMBER:
    case TYPES.VERBATIM_STRING:
    case TYPES.MAP:
    case TYPES.SET:
    case TYPES.PUSH:
    case TYPES.NULL:
    case TYPES.ATTRIBUTE:
      return true;
    default:
      return false;
  }
}

function createRedisReplyError(message, extra = {}) {
  const err = new Error(message);
  err.name = extra.blob === true ? 'RedisBlobError' : 'RedisReplyError';
  err.redis = true;

  const first = String(message).split(/\s+/, 1)[0];
  if (first && /^[A-Z][A-Z0-9_:-]*$/.test(first)) {
    err.code = first;
  }

  if (extra.blob === true) err.blob = true;
  return err;
}

function createMetrics() {
  return {
    replies: 0,
    arrays: 0,
    maps: 0,
    sets: 0,
    pushes: 0,
    attributes: 0,
    bulkStrings: 0,
    simpleStrings: 0,
    integers: 0,
    errors: 0,
    protocolErrors: 0,
    bytesIn: 0,
    copiedBytes: 0,
    zeroCopyBulkStrings: 0,
    maxBufferedBytes: 0,
    incompleteFrames: 0,
    resets: 0,
  };
}

function cloneMetrics(m) {
  return {
    replies: m.replies,
    arrays: m.arrays,
    maps: m.maps,
    sets: m.sets,
    pushes: m.pushes,
    attributes: m.attributes,
    bulkStrings: m.bulkStrings,
    simpleStrings: m.simpleStrings,
    integers: m.integers,
    errors: m.errors,
    protocolErrors: m.protocolErrors,
    bytesIn: m.bytesIn,
    copiedBytes: m.copiedBytes,
    zeroCopyBulkStrings: m.zeroCopyBulkStrings,
    maxBufferedBytes: m.maxBufferedBytes,
    incompleteFrames: m.incompleteFrames,
    resets: m.resets,
  };
}

export class RespParser {
  constructor(options = {}) {
    this.options = normalizeOptions(options);
    this.protocol = this.options.protocol;
    this.resp3 = this.protocol === 'RESP3';

    this.chunks = [];
    this.head = 0;
    this.offset = 0;
    this.length = 0;

    // Absolute bytes consumed since last reset. Used for diagnostics only.
    this.consumed = 0;

    this.closed = false;
    this.lastError = null;
    this.peakDepth = 0;

    this._metrics = this.options.metrics ? createMetrics() : null;
  }

  /**
   * Process incoming bytes and return all complete top-level replies.
   *
   * Public contract intentionally preserved:
   *   const replies = parser.process(chunk);
   */
  process(chunk) {
    if (this.closed) return [];

    if (chunk && chunk.length) {
      const buf = normalizeChunk(chunk);
      const nextBuffered = this.length + buf.length;

      if (nextBuffered > this.options.maxBufferedBytes) {
        const err = this._error(
          'RESP_BUFFER_OVERFLOW',
          `RESP buffered bytes exceeded limit (${nextBuffered} > ${this.options.maxBufferedBytes})`,
          { fatal: true, detail: { nextBuffered } },
        );
        this._recordProtocolError(err);
        if (this.options.resetOnProtocolError) this.reset({ keepMetrics: true });
        throw err;
      }

      this.chunks.push(buf);
      this.length = nextBuffered;

      if (this._metrics) {
        this._metrics.bytesIn += buf.length;
        if (nextBuffered > this._metrics.maxBufferedBytes) {
          this._metrics.maxBufferedBytes = nextBuffered;
        }
      }
    }

    const results = [];

    while (this.length > 0) {
      const mark = this._mark();
      const metricsMark = this._metrics ? cloneMetrics(this._metrics) : null;

      try {
        const reply = this._parseType(0);
        const consumedByReply = mark.length - this.length;

        if (consumedByReply > this.options.maxReplyBytes) {
          throw this._error(
            'RESP_PROTOCOL_ERROR',
            `RESP reply exceeded maxReplyBytes (${consumedByReply} > ${this.options.maxReplyBytes})`,
            { fatal: true, detail: { consumedByReply } },
          );
        }

        results.push(reply);
        if (this._metrics) this._metrics.replies++;
      } catch (err) {
        if (err === WAIT_FOR_MORE_DATA) {
          this._restore(mark);
          if (this._metrics) {
            this._metrics = metricsMark;
            this._metrics.incompleteFrames++;
          }
          break;
        }

        if (err instanceof RespParserError) {
          this._recordProtocolError(err);
          if (this.options.resetOnProtocolError && err.fatal) {
            this.reset({ keepMetrics: true });
          }
          throw err;
        }

        throw err;
      }
    }

    this._compactChunks(false);
    return results;
  }

  reset({ keepMetrics = true } = {}) {
    this.chunks.length = 0;
    this.head = 0;
    this.offset = 0;
    this.length = 0;
    this.consumed = 0;
    this.lastError = null;
    this.peakDepth = 0;
    this.closed = false;

    if (this._metrics) {
      if (keepMetrics) {
        this._metrics.resets++;
      } else {
        this._metrics = createMetrics();
      }
    }

    return this;
  }

  close() {
    this.reset({ keepMetrics: true });
    this.closed = true;
  }

  dispose() {
    this.close();
  }

  metrics() {
    const base = this._metrics ? cloneMetrics(this._metrics) : createMetrics();
    base.bufferedBytes = this.length;
    base.chunkCount = Math.max(0, this.chunks.length - this.head);
    base.consumedOffset = this.consumed;
    base.peakDepth = this.peakDepth;
    base.enabled = !!this._metrics;
    return base;
  }

  snapshot() {
    return {
      protocol: this.protocol,
      resp3: this.resp3,
      closed: this.closed,
      bufferedBytes: this.length,
      chunkCount: Math.max(0, this.chunks.length - this.head),
      head: this.head,
      offset: this.offset,
      consumedOffset: this.consumed,
      peakDepth: this.peakDepth,
      limits: {
        maxBufferedBytes: this.options.maxBufferedBytes,
        maxReplyBytes: this.options.maxReplyBytes,
        maxBulkBytes: this.options.maxBulkBytes,
        maxArrayLength: this.options.maxArrayLength,
        maxLineBytes: this.options.maxLineBytes,
        maxDepth: this.options.maxDepth,
      },
      returnBuffers: this.options.returnBuffers,
      bigint: this.options.bigint,
      metricsEnabled: !!this._metrics,
      lastError: this.lastError ? {
        name: this.lastError.name,
        code: this.lastError.code,
        message: this.lastError.message,
        offset: this.lastError.offset,
        bufferedBytes: this.lastError.bufferedBytes,
        fatal: this.lastError.fatal,
      } : null,
    };
  }

  health() {
    const bufferedBytes = this.length;
    const ratio = this.options.maxBufferedBytes > 0
      ? bufferedBytes / this.options.maxBufferedBytes
      : 0;

    let status = 'ok';
    if (this.closed) status = 'closed';
    else if (this.lastError) status = 'error';
    else if (ratio >= 0.80) status = 'pressure';

    return {
      status,
      closed: this.closed,
      bufferedBytes,
      maxBufferedBytes: this.options.maxBufferedBytes,
      pressureRatio: ratio,
      chunkCount: Math.max(0, this.chunks.length - this.head),
      lastErrorCode: this.lastError?.code,
      lastErrorMessage: this.lastError?.message,
    };
  }

  hasBuffered() {
    return this.length > 0;
  }

  _recordProtocolError(err) {
    this.lastError = err;
    if (this._metrics) {
      this._metrics.errors++;
      this._metrics.protocolErrors++;
    }
  }

  _mark() {
    return {
      head: this.head,
      offset: this.offset,
      length: this.length,
      consumed: this.consumed,
    };
  }

  _restore(mark) {
    this.head = mark.head;
    this.offset = mark.offset;
    this.length = mark.length;
    this.consumed = mark.consumed;
  }

  _error(code, message, extra = {}) {
    return new RespParserError(message, {
      code,
      protocol: this.protocol,
      type: extra.type,
      offset: this.consumed,
      bufferedBytes: this.length,
      fatal: extra.fatal !== false,
      detail: extra.detail,
      expected: extra.expected,
      actual: extra.actual,
    });
  }

  _compactChunks(force) {
    if (this.length === 0) {
      this.chunks.length = 0;
      this.head = 0;
      this.offset = 0;
      return;
    }

    if (this.head === 0) return;

    const shouldCompact =
      force ||
      this.head >= this.options.compactAfterChunks ||
      this.head > (this.chunks.length >> 1);

    if (shouldCompact) {
      this.chunks = this.chunks.slice(this.head);
      this.head = 0;
    }
  }

  _peekByte() {
    if (this.length <= 0) throw WAIT_FOR_MORE_DATA;
    return this.chunks[this.head][this.offset];
  }

  _readByte() {
    if (this.length <= 0) throw WAIT_FOR_MORE_DATA;

    const buf = this.chunks[this.head];
    const b = buf[this.offset];

    this.offset++;
    this.length--;
    this.consumed++;

    if (this.offset >= buf.length) {
      this.head++;
      this.offset = 0;
    }

    return b;
  }

  _advance(n) {
    if (n === 0) return;
    if (this.length < n) throw WAIT_FOR_MORE_DATA;

    let remaining = n;
    while (remaining > 0) {
      const buf = this.chunks[this.head];
      const available = buf.length - this.offset;

      if (remaining < available) {
        this.offset += remaining;
        this.length -= remaining;
        this.consumed += remaining;
        return;
      }

      this.length -= available;
      this.consumed += available;
      remaining -= available;
      this.head++;
      this.offset = 0;
    }
  }

  _findCRLF() {
    let ci = this.head;
    let off = this.offset;
    let scanned = 0;

    while (ci < this.chunks.length) {
      const buf = this.chunks[ci];
      const idx = buf.indexOf(CR, off);

      const segmentLen = idx === -1 ? (buf.length - off) : (idx - off);
      scanned += segmentLen;

      if (scanned > this.options.maxLineBytes) {
        throw this._error(
          'RESP_LINE_TOO_LONG',
          `RESP line exceeded maxLineBytes (${scanned} > ${this.options.maxLineBytes})`,
          { fatal: true, detail: { scanned } },
        );
      }

      if (idx === -1) {
        ci++;
        off = 0;
        continue;
      }

      if (idx + 1 < buf.length) {
        if (buf[idx + 1] !== LF) {
          throw this._error(
            'RESP_INVALID_CRLF',
            'Invalid RESP line terminator: CR not followed by LF',
            { fatal: true, expected: 'CRLF', actual: `CR ${buf[idx + 1]}` },
          );
        }
        return { ci, idx, byteLen: scanned };
      }

      if (ci + 1 >= this.chunks.length) return null;

      const next = this.chunks[ci + 1];
      if (!next || next.length === 0) return null;

      if (next[0] !== LF) {
        throw this._error(
          'RESP_INVALID_CRLF',
          'Invalid RESP line terminator across chunk boundary',
          { fatal: true, expected: 'CRLF', actual: `CR ${next[0]}` },
        );
      }

      return { ci, idx, byteLen: scanned };
    }

    return null;
  }

  _readLineString() {
    const loc = this._findCRLF();
    if (!loc) throw WAIT_FOR_MORE_DATA;

    const startCi = this.head;
    const startOff = this.offset;
    const byteLen = loc.byteLen;

    let str;
    if (byteLen === 0) {
      str = '';
    } else if (loc.ci === startCi) {
      str = this.chunks[startCi].toString('utf8', startOff, loc.idx);
    } else {
      const tmp = Buffer.allocUnsafe(byteLen);
      let p = 0;

      let buf = this.chunks[startCi];
      buf.copy(tmp, p, startOff, buf.length);
      p += buf.length - startOff;

      for (let i = startCi + 1; i < loc.ci; i++) {
        buf = this.chunks[i];
        buf.copy(tmp, p, 0, buf.length);
        p += buf.length;
      }

      buf = this.chunks[loc.ci];
      buf.copy(tmp, p, 0, loc.idx);

      str = tmp.toString('utf8');
      if (this._metrics) this._metrics.copiedBytes += byteLen;
    }

    this._advance(byteLen + 2);
    return str;
  }

  _readIntegerLine({ bigintAllowed = this.options.bigint, code = 'RESP_INVALID_INTEGER' } = {}) {
    let sign = 1;
    let num = 0;
    let big = 0n;
    let useBig = false;
    let sawDigit = false;
    let pos = 0;

    while (true) {
      if (this.length <= 0) throw WAIT_FOR_MORE_DATA;

      const b = this._readByte();

      if (b === CR) {
        if (this.length <= 0) throw WAIT_FOR_MORE_DATA;

        const lf = this._readByte();
        if (lf !== LF) {
          throw this._error(
            'RESP_INVALID_CRLF',
            'Invalid RESP integer terminator: CR not followed by LF',
            { fatal: true, expected: 'CRLF', actual: `CR ${lf}` },
          );
        }

        if (!sawDigit) {
          throw this._error(code, 'Invalid RESP integer: no digits found', { fatal: true });
        }

        if (useBig) return sign === -1 ? -big : big;
        return sign * num;
      }

      pos++;
      if (pos > this.options.maxLineBytes) {
        throw this._error(
          'RESP_LINE_TOO_LONG',
          `RESP integer line exceeded maxLineBytes (${pos} > ${this.options.maxLineBytes})`,
          { fatal: true },
        );
      }

      if (b === DASH && !sawDigit && pos === 1) {
        sign = -1;
        continue;
      }

      const d = b - 48;
      if (d < 0 || d > 9) {
        throw this._error(
          code,
          `Invalid RESP integer byte: ${b}`,
          { fatal: true, actual: b },
        );
      }

      sawDigit = true;

      if (useBig) {
        big = (big * 10n) + BigInt(d);
        continue;
      }

      if (num > Math.floor((Number.MAX_SAFE_INTEGER - d) / 10)) {
        if (!bigintAllowed) {
          throw this._error(
            code,
            'RESP integer exceeds Number.MAX_SAFE_INTEGER',
            { fatal: true },
          );
        }
        useBig = true;
        big = (BigInt(num) * 10n) + BigInt(d);
        continue;
      }

      num = (num * 10) + d;
    }
  }

  _readLengthLine(kind) {
    const code = kind === 'bulk'
      ? 'RESP_INVALID_BULK_LENGTH'
      : 'RESP_INVALID_ARRAY_LENGTH';

    const value = this._readIntegerLine({ bigintAllowed: false, code });

    if (value < -1) {
      throw this._error(
        code,
        `Invalid RESP ${kind} length: ${value}`,
        { fatal: true, detail: { value } },
      );
    }

    return value;
  }

  _readBytes(len) {
    if (len === 0) return EMPTY_BUFFER;

    if (len > this.options.maxBulkBytes) {
      throw this._error(
        'RESP_BULK_TOO_LARGE',
        `RESP bulk string exceeded maxBulkBytes (${len} > ${this.options.maxBulkBytes})`,
        { fatal: true, detail: { len } },
      );
    }

    if (this.length < len) throw WAIT_FOR_MORE_DATA;

    const buf = this.chunks[this.head];
    const available = buf.length - this.offset;

    if (len <= available) {
      const view = buf.subarray(this.offset, this.offset + len);
      this._advance(len);

      const copyBelow = this.options.copyBulkStringsBelowBytes;
      if (copyBelow > 0 && len <= copyBelow) {
        const copied = Buffer.from(view);
        if (this._metrics) this._metrics.copiedBytes += len;
        return copied;
      }

      if (this._metrics) this._metrics.zeroCopyBulkStrings++;
      return view;
    }

    const out = Buffer.allocUnsafe(len);
    let p = 0;
    let remaining = len;

    while (remaining > 0) {
      const b = this.chunks[this.head];
      const a = b.length - this.offset;
      const take = remaining < a ? remaining : a;

      b.copy(out, p, this.offset, this.offset + take);
      p += take;
      remaining -= take;
      this._advance(take);
    }

    if (this._metrics) this._metrics.copiedBytes += len;
    return out;
  }

  _expectCRLF() {
    const cr = this._readByte();
    if (cr !== CR) {
      throw this._error(
        'RESP_INVALID_CRLF',
        'Invalid RESP bulk terminator: expected CR',
        { fatal: true, expected: CR, actual: cr },
      );
    }

    const lf = this._readByte();
    if (lf !== LF) {
      throw this._error(
        'RESP_INVALID_CRLF',
        'Invalid RESP bulk terminator: expected LF',
        { fatal: true, expected: LF, actual: lf },
      );
    }
  }

  _ensureResp3(type) {
    if (!this.resp3) {
      throw this._error(
        'RESP_UNSUPPORTED_TYPE',
        `RESP3 type '${typeToChar(type)}' received while parser protocol is RESP2`,
        { fatal: true, type: typeToChar(type) },
      );
    }
  }

  _checkDepth(depth) {
    if (depth > this.options.maxDepth) {
      throw this._error(
        'RESP_MAX_DEPTH_EXCEEDED',
        `RESP nested depth exceeded maxDepth (${depth} > ${this.options.maxDepth})`,
        { fatal: true, detail: { depth } },
      );
    }
    if (depth > this.peakDepth) this.peakDepth = depth;
  }

  _rejectStreamedAggregate(type) {
    if (this.resp3 && this.length > 0 && this._peekByte() === QUESTION) {
      // Consume '?' line for a precise unsupported-type error.
      this._readLineString();
      throw this._error(
        'RESP_UNSUPPORTED_TYPE',
        `RESP3 streamed aggregate '${typeToChar(type)}?' is not supported yet`,
        { fatal: true, type: `${typeToChar(type)}?` },
      );
    }
  }

  _parseBulkString() {
    if (this.resp3 && this.length > 0 && this._peekByte() === QUESTION) {
      this._readLineString();
      throw this._error(
        'RESP_UNSUPPORTED_TYPE',
        'RESP3 streamed blob string `$?` is not supported yet',
        { fatal: true, type: '$?' },
      );
    }

    const len = this._readLengthLine('bulk');
    if (len === -1) return null;

    if (len > this.options.maxBulkBytes) {
      throw this._error(
        'RESP_BULK_TOO_LARGE',
        `RESP bulk string exceeded maxBulkBytes (${len} > ${this.options.maxBulkBytes})`,
        { fatal: true, detail: { len } },
      );
    }

    if (this.length < len + 2) throw WAIT_FOR_MORE_DATA;

    const data = this._readBytes(len);
    this._expectCRLF();

    if (this._metrics) this._metrics.bulkStrings++;

    return this.options.returnBuffers ? data : data.toString('utf8');
  }

  _parseArray(depth) {
    this._rejectStreamedAggregate(TYPES.ARRAY);

    const count = this._readLengthLine('array');
    if (count === -1) return null;

    if (count > this.options.maxArrayLength) {
      throw this._error(
        'RESP_ARRAY_TOO_LARGE',
        `RESP array length exceeded maxArrayLength (${count} > ${this.options.maxArrayLength})`,
        { fatal: true, detail: { count } },
      );
    }

    const arr = new Array(count);
    for (let i = 0; i < count; i++) {
      arr[i] = this._parseType(depth + 1);
    }

    if (this._metrics) this._metrics.arrays++;
    return arr;
  }

  _parseMap(depth) {
    this._ensureResp3(TYPES.MAP);
    this._rejectStreamedAggregate(TYPES.MAP);

    const count = this._readLengthLine('array');
    if (count < 0) {
      throw this._error(
        'RESP_INVALID_ARRAY_LENGTH',
        `Invalid RESP3 map length: ${count}`,
        { fatal: true },
      );
    }

    if (count > this.options.maxArrayLength) {
      throw this._error(
        'RESP_ARRAY_TOO_LARGE',
        `RESP3 map length exceeded maxArrayLength (${count} > ${this.options.maxArrayLength})`,
        { fatal: true, detail: { count } },
      );
    }

    if (this.options.mapsAsObjects) {
      const obj = Object.create(null);
      for (let i = 0; i < count; i++) {
        const key = this._parseType(depth + 1);
        const val = this._parseType(depth + 1);
        obj[Buffer.isBuffer(key) ? key.toString('utf8') : String(key)] = val;
      }
      if (this._metrics) this._metrics.maps++;
      return obj;
    }

    const map = new Map();
    for (let i = 0; i < count; i++) {
      const key = this._parseType(depth + 1);
      const val = this._parseType(depth + 1);
      map.set(key, val);
    }

    if (this._metrics) this._metrics.maps++;
    return map;
  }

  _parseSet(depth) {
    this._ensureResp3(TYPES.SET);
    this._rejectStreamedAggregate(TYPES.SET);

    const count = this._readLengthLine('array');
    if (count < 0) {
      throw this._error(
        'RESP_INVALID_ARRAY_LENGTH',
        `Invalid RESP3 set length: ${count}`,
        { fatal: true },
      );
    }

    if (count > this.options.maxArrayLength) {
      throw this._error(
        'RESP_ARRAY_TOO_LARGE',
        `RESP3 set length exceeded maxArrayLength (${count} > ${this.options.maxArrayLength})`,
        { fatal: true, detail: { count } },
      );
    }

    const arr = new Array(count);
    for (let i = 0; i < count; i++) {
      arr[i] = this._parseType(depth + 1);
    }

    if (this._metrics) this._metrics.sets++;
    return this.options.setsAsArrays ? arr : new Set(arr);
  }

  _parsePush(depth) {
    this._ensureResp3(TYPES.PUSH);

    const count = this._readLengthLine('array');
    if (count < 0) {
      throw this._error(
        'RESP_INVALID_ARRAY_LENGTH',
        `Invalid RESP3 push length: ${count}`,
        { fatal: true },
      );
    }

    if (count > this.options.maxArrayLength) {
      throw this._error(
        'RESP_ARRAY_TOO_LARGE',
        `RESP3 push length exceeded maxArrayLength (${count} > ${this.options.maxArrayLength})`,
        { fatal: true, detail: { count } },
      );
    }

    const data = new Array(count);
    for (let i = 0; i < count; i++) {
      data[i] = this._parseType(depth + 1);
    }

    if (this._metrics) this._metrics.pushes++;
    return this.options.pushAsArray ? data : { type: 'push', data };
  }

  _parseAttribute(depth) {
    this._ensureResp3(TYPES.ATTRIBUTE);

    const count = this._readLengthLine('array');
    if (count < 0) {
      throw this._error(
        'RESP_INVALID_ARRAY_LENGTH',
        `Invalid RESP3 attribute length: ${count}`,
        { fatal: true },
      );
    }

    if (count > this.options.maxArrayLength) {
      throw this._error(
        'RESP_ARRAY_TOO_LARGE',
        `RESP3 attribute length exceeded maxArrayLength (${count} > ${this.options.maxArrayLength})`,
        { fatal: true, detail: { count } },
      );
    }

    const attributes = this.options.mapsAsObjects ? Object.create(null) : new Map();
    for (let i = 0; i < count; i++) {
      const key = this._parseType(depth + 1);
      const val = this._parseType(depth + 1);

      if (this.options.mapsAsObjects) {
        attributes[Buffer.isBuffer(key) ? key.toString('utf8') : String(key)] = val;
      } else {
        attributes.set(key, val);
      }
    }

    const data = this._parseType(depth + 1);

    if (this._metrics) this._metrics.attributes++;
    return { type: 'attribute', attributes, data };
  }

  _parseBlobError() {
    this._ensureResp3(TYPES.BLOB_ERROR);

    const len = this._readLengthLine('bulk');
    if (len < 0) {
      throw this._error(
        'RESP_INVALID_BULK_LENGTH',
        `Invalid RESP3 blob error length: ${len}`,
        { fatal: true },
      );
    }

    if (len > this.options.maxBulkBytes) {
      throw this._error(
        'RESP_BULK_TOO_LARGE',
        `RESP3 blob error exceeded maxBulkBytes (${len} > ${this.options.maxBulkBytes})`,
        { fatal: true, detail: { len } },
      );
    }

    if (this.length < len + 2) throw WAIT_FOR_MORE_DATA;

    const data = this._readBytes(len);
    this._expectCRLF();

    return createRedisReplyError(data.toString('utf8'), { blob: true });
  }

  _parseVerbatimString() {
    this._ensureResp3(TYPES.VERBATIM_STRING);

    const len = this._readLengthLine('bulk');
    if (len < 0) {
      throw this._error(
        'RESP_INVALID_BULK_LENGTH',
        `Invalid RESP3 verbatim string length: ${len}`,
        { fatal: true },
      );
    }

    if (len > this.options.maxBulkBytes) {
      throw this._error(
        'RESP_BULK_TOO_LARGE',
        `RESP3 verbatim string exceeded maxBulkBytes (${len} > ${this.options.maxBulkBytes})`,
        { fatal: true, detail: { len } },
      );
    }

    if (this.length < len + 2) throw WAIT_FOR_MORE_DATA;

    const raw = this._readBytes(len);
    this._expectCRLF();

    if (raw.length >= 4 && raw[3] === COLON) {
      const format = raw.toString('ascii', 0, 3);
      const data = raw.subarray(4);
      return {
        type: 'verbatim',
        format,
        data: this.options.returnBuffers ? data : data.toString('utf8'),
      };
    }

    if (this.options.strict) {
      throw this._error(
        'RESP_PROTOCOL_ERROR',
        'Invalid RESP3 verbatim string format',
        { fatal: true, type: '=' },
      );
    }

    return {
      type: 'verbatim',
      format: '',
      data: this.options.returnBuffers ? raw : raw.toString('utf8'),
    };
  }

  _parseBoolean() {
    this._ensureResp3(TYPES.BOOLEAN);

    const line = this._readLineString();
    if (line === 't') return true;
    if (line === 'f') return false;

    throw this._error(
      'RESP_PROTOCOL_ERROR',
      `Invalid RESP3 boolean value: ${line}`,
      { fatal: true, type: '#' },
    );
  }

  _parseDouble() {
    this._ensureResp3(TYPES.DOUBLE);

    const line = this._readLineString();
    const lower = line.toLowerCase();

    if (lower === 'inf') return Infinity;
    if (lower === '-inf') return -Infinity;
    if (lower === 'nan') return NaN;

    const n = Number(line);
    if (Number.isNaN(n)) {
      throw this._error(
        'RESP_PROTOCOL_ERROR',
        `Invalid RESP3 double value: ${line}`,
        { fatal: true, type: ',' },
      );
    }

    return n;
  }

  _parseBigNumber() {
    this._ensureResp3(TYPES.BIG_NUMBER);

    const line = this._readLineString();
    if (!this.options.bigint) return line;

    try {
      return BigInt(line);
    } catch {
      throw this._error(
        'RESP_INVALID_INTEGER',
        `Invalid RESP3 big number: ${line}`,
        { fatal: true, type: '(' },
      );
    }
  }

  _parseNull() {
    this._ensureResp3(TYPES.NULL);

    const line = this._readLineString();
    if (this.options.strict && line !== '') {
      throw this._error(
        'RESP_PROTOCOL_ERROR',
        `Invalid RESP3 null payload: ${line}`,
        { fatal: true, type: '_' },
      );
    }

    return null;
  }

  _parseType(depth) {
    this._checkDepth(depth);

    if (this.length <= 0) throw WAIT_FOR_MORE_DATA;

    const type = this._readByte();

    switch (type) {
      case TYPES.SIMPLE_STRING: {
        const out = this._readLineString();
        if (this._metrics) this._metrics.simpleStrings++;
        return out;
      }

      case TYPES.ERROR: {
        const msg = this._readLineString();
        if (this._metrics) this._metrics.errors++;
        return createRedisReplyError(msg);
      }

      case TYPES.INTEGER: {
        const n = this._readIntegerLine({ bigintAllowed: this.options.bigint });
        if (this._metrics) this._metrics.integers++;
        return n;
      }

      case TYPES.BULK_STRING:
        return this._parseBulkString();

      case TYPES.ARRAY:
        return this._parseArray(depth);

      case TYPES.BLOB_ERROR:
        return this._parseBlobError();

      case TYPES.BOOLEAN:
        return this._parseBoolean();

      case TYPES.DOUBLE:
        return this._parseDouble();

      case TYPES.BIG_NUMBER:
        return this._parseBigNumber();

      case TYPES.VERBATIM_STRING:
        return this._parseVerbatimString();

      case TYPES.MAP:
        return this._parseMap(depth);

      case TYPES.SET:
        return this._parseSet(depth);

      case TYPES.PUSH:
        return this._parsePush(depth);

      case TYPES.NULL:
        return this._parseNull();

      case TYPES.ATTRIBUTE:
        return this._parseAttribute(depth);

      default: {
        const char = typeToChar(type);
        const code = isResp3OnlyType(type) ? 'RESP_UNSUPPORTED_TYPE' : 'RESP_UNKNOWN_TYPE';
        throw this._error(
          code,
          `Unknown RESP type byte: ${type}${char ? ` (${char})` : ''}`,
          { fatal: true, type: char || type },
        );
      }
    }
  }
}
