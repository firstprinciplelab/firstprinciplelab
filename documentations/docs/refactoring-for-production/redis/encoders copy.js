'use strict';

// src/redis/utils/encoders.js

import { Buffer } from 'node:buffer';

const CRLF = Buffer.from('\r\n');

// Hot-path caches: eliminate small header Buffer allocations.
// These are immutable and safe to reuse.
const MAX_BULK_HEADER_CACHE = 1024; // $0..$1024
const MAX_ARRAY_HEADER_CACHE = 256; // *0..*256

const BULK_HEADER_CACHE = new Array(MAX_BULK_HEADER_CACHE + 1);
for (let i = 0; i <= MAX_BULK_HEADER_CACHE; i++) {
  BULK_HEADER_CACHE[i] = Buffer.from(`$${i}\r\n`);
}


// “Big” bulk header cache for clustered publish payload sizes beyond 1024.
// Direct-mapped to avoid Map overhead (fast + bounded memory).
// Only cache up to 64k to keep footprint predictable.
const MAX_BULK_HEADER_BIG_CACHE = 64 * 1024; // 65536
const BULK_HEADER_BIG_CACHE_SIZE = 4096;     // power of two
const BULK_HEADER_BIG_MASK = BULK_HEADER_BIG_CACHE_SIZE - 1;

// Keys default to 0; safe because this cache is only used for lengths > 1024.
const BULK_HEADER_BIG_KEYS = new Uint32Array(BULK_HEADER_BIG_CACHE_SIZE);
const BULK_HEADER_BIG_VALS = new Array(BULK_HEADER_BIG_CACHE_SIZE);


const ARRAY_HEADER_CACHE = new Array(MAX_ARRAY_HEADER_CACHE + 1);
for (let i = 0; i <= MAX_ARRAY_HEADER_CACHE; i++) {
  ARRAY_HEADER_CACHE[i] = Buffer.from(`*${i}\r\n`);
}

function arrayHeader(count) {
  if (count <= MAX_ARRAY_HEADER_CACHE) return ARRAY_HEADER_CACHE[count];
  return Buffer.from(`*${count}\r\n`);
}

function _buildBulkHeader(length) {
  // Buffer layout: '$' + digits + '\r\n'
  if (length < 0) throw new RangeError('bulkHeader length must be >= 0');

  let n = length;
  let digits = 1;
  while (n >= 10) {
    n = (n / 10) | 0;
    digits++;
  }

  const buf = Buffer.allocUnsafe(1 + digits + 2);
  buf[0] = 36; // '$'
  buf[buf.length - 2] = 13; // '\r'
  buf[buf.length - 1] = 10; // '\n'

  n = length;
  for (let i = digits; i >= 1; i--) {
    const q = (n / 10) | 0;
    const r = n - q * 10;
    buf[i] = 48 + r; // '0' + r
    n = q;
  }

  return buf;
}

function bulkHeader(length) {
  if (length <= MAX_BULK_HEADER_CACHE) return BULK_HEADER_CACHE[length];

  // Big-cache only up to 64k (clustered publish payload sizes)
  if (length <= MAX_BULK_HEADER_BIG_CACHE) {
    const idx = length & BULK_HEADER_BIG_MASK;

    if (BULK_HEADER_BIG_KEYS[idx] === length) {
      const hit = BULK_HEADER_BIG_VALS[idx];
      if (hit) return hit;
    }

    const built = _buildBulkHeader(length);
    BULK_HEADER_BIG_KEYS[idx] = length;
    BULK_HEADER_BIG_VALS[idx] = built;
    return built;
  }

  return _buildBulkHeader(length);
}



function toArgBuffer(arg) {
  if (Buffer.isBuffer(arg)) return arg;
  if (arg === undefined) {
    throw new TypeError('Redis command argument is undefined');
  }
  if (typeof arg === 'string') return Buffer.from(arg);
  return Buffer.from(String(arg));
}

/**
 * Encodes a command into a RESP2 scatter/gather Buffer list.
 * Returns: [*N\r\n, $len\r\n, data, \r\n, ...]
 *
 * IMPORTANT: We intentionally do NOT Buffer.concat() here.
 * The connection batches buffers with socket.cork()/writev to avoid big sync copies.
 *
 * @param {Array<string|number|Buffer>} args
 * @returns {Buffer[]}
 */
export function encodeCommand(args) {
  if (!Array.isArray(args)) {
    throw new TypeError('encodeCommand(args) expects an array');
  }
  const count = args.length;
  if (count === 0) {
    throw new TypeError('encodeCommand(args) expects at least 1 argument');
  }

  // 1 (array header) + 3 per arg (bulk header, data, CRLF)
  const parts = new Array(1 + count * 3);
  let p = 0;

  parts[p++] = arrayHeader(count);

  for (let i = 0; i < count; i++) {
    const buf = toArgBuffer(args[i]);
    parts[p++] = bulkHeader(buf.length);
    parts[p++] = buf;
    parts[p++] = CRLF;
  }

  return parts;
}

// ============================================================================
// Ultra-fast PUBLISH encoder (direct RESP, cache channel framing)
// - Avoids generic arg normalization + avoids re-building command framing
// - Perfect for Buffer payloads (zero-copy-ish transport)
// ============================================================================

const PUBLISH_PREFIX = Buffer.from('*3\r\n$7\r\nPUBLISH\r\n');

// Cache "$<len>\r\n<channel>\r\n" packets by channel to reduce per-publish work.
// - Map for string channels (size-capped FIFO eviction)
// - WeakMap for Buffer channels (GC-managed)
const PUBLISH_CHANNEL_CACHE_MAX = 4096;
const PUBLISH_CHANNEL_CACHE = new Map();         // string -> Buffer
const PUBLISH_CHANNEL_CACHE_BUF = new WeakMap(); // Buffer -> Buffer

function getPublishChannelPacket(channel) {
  // String channel (most common)
  if (typeof channel === 'string') {
    let pkt = PUBLISH_CHANNEL_CACHE.get(channel);
    if (pkt) return pkt;

    const chLen = Buffer.byteLength(channel);
    const hdr = bulkHeader(chLen);
    pkt = Buffer.allocUnsafe(hdr.length + chLen + 2);

    // "$<len>\r\n"
    hdr.copy(pkt, 0);

    // "<channel>"
    pkt.write(channel, hdr.length, chLen, 'utf8');

    // "\r\n"
    CRLF.copy(pkt, hdr.length + chLen);

    // FIFO eviction (fast + predictable; Map preserves insertion order)
    if (PUBLISH_CHANNEL_CACHE.size >= PUBLISH_CHANNEL_CACHE_MAX) {
      const firstKey = PUBLISH_CHANNEL_CACHE.keys().next().value;
      if (firstKey !== undefined) PUBLISH_CHANNEL_CACHE.delete(firstKey);
    }

    PUBLISH_CHANNEL_CACHE.set(channel, pkt);
    return pkt;
  }

  // Buffer channel (binary-safe)
  if (Buffer.isBuffer(channel)) {
    let pkt = PUBLISH_CHANNEL_CACHE_BUF.get(channel);
    if (pkt) return pkt;

    const chLen = channel.length;
    const hdr = bulkHeader(chLen);
    pkt = Buffer.allocUnsafe(hdr.length + chLen + 2);

    hdr.copy(pkt, 0);
    channel.copy(pkt, hdr.length);
    CRLF.copy(pkt, hdr.length + chLen);

    PUBLISH_CHANNEL_CACHE_BUF.set(channel, pkt);
    return pkt;
  }

  if (channel === undefined) {
    throw new TypeError('encodePublish(channel, ...) channel must not be undefined');
  }

  // Coerce other primitive types (mirrors generic encoder behavior)
  return getPublishChannelPacket(String(channel));
}

/**
 * Fast path when the payload is already a Buffer (zero-copy-ish, no stringify).
 * Returns RESP parts:
 *   ["*3..PUBLISH\r\n", "$<chlen>\r\n<ch>\r\n", "$<len>\r\n", payload, "\r\n"]
 */
export function encodePublishBuffer(channel, payloadBuf) {
  if (!Buffer.isBuffer(payloadBuf)) {
    throw new TypeError('encodePublishBuffer(channel, payloadBuf) expects payloadBuf to be a Buffer');
  }

  return [
    PUBLISH_PREFIX,
    getPublishChannelPacket(channel),
    bulkHeader(payloadBuf.length),
    payloadBuf,
    CRLF,
  ];
}

/**
 * Generic fast PUBLISH encoder (still much faster than encodeCommand for PUBLISH).
 * - Accepts string|number|Buffer payloads.
 * - Buffer payloads remain zero-copy-ish.
 */
export function encodePublish(channel, payload) {
  if (payload === undefined) {
    throw new TypeError('encodePublish(channel, payload) payload must not be undefined');
  }

  const payloadBuf = Buffer.isBuffer(payload)
    ? payload
    : (typeof payload === 'string'
      ? Buffer.from(payload)
      : Buffer.from(String(payload)));

  return [
    PUBLISH_PREFIX,
    getPublishChannelPacket(channel),
    bulkHeader(payloadBuf.length),
    payloadBuf,
    CRLF,
  ];
}

