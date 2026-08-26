'use strict';

import {
  clientRouteError,
} from './errors/ClientProtocolRouteError.js';

const BYTE_UNITS = Object.freeze({
  b: 1,
  kb: 1024,
  kib: 1024,
  mb: 1024 * 1024,
  mib: 1024 * 1024,
  gb: 1024 * 1024 * 1024,
  gib: 1024 * 1024 * 1024,
});

export function normalizeRouteName(value) {
  const name = String(value || '').trim();
  if (!name || name.length > 256) {
    throw clientRouteError(
      'Client route name must contain between 1 and 256 characters.',
      'CLIENT_ROUTE_NAME_INVALID',
    );
  }
  return name;
}

export function normalizeProtocol(value) {
  const protocol = String(value || '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9_-]{0,31}$/u.test(protocol)) {
    throw clientRouteError(
      `Invalid client protocol '${String(value || '')}'.`,
      'CLIENT_PROTOCOL_INVALID',
    );
  }
  return protocol;
}

export function parseBytes(value, fallback = 0) {
  if (value == null || value === '') return Math.max(0, Number(fallback) || 0);
  if (Number.isFinite(Number(value))) return Math.max(0, Math.floor(Number(value)));

  const match = /^\s*(\d+(?:\.\d+)?)\s*([a-z]+)\s*$/iu.exec(String(value));
  if (!match) {
    throw clientRouteError(
      `Invalid byte value '${String(value)}'.`,
      'CLIENT_ROUTE_BYTES_INVALID',
    );
  }

  const unit = String(match[2]).toLowerCase();
  const multiplier = BYTE_UNITS[unit];
  if (!multiplier) {
    throw clientRouteError(
      `Unsupported byte unit '${unit}'.`,
      'CLIENT_ROUTE_BYTES_INVALID',
    );
  }
  return Math.max(0, Math.floor(Number(match[1]) * multiplier));
}

export function estimateBytes(value) {
  if (value == null) return 0;
  if (typeof value === 'string') return utf8Bytes(value);
  if (value instanceof Uint8Array) return value.byteLength;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;

  try {
    return utf8Bytes(JSON.stringify(value));
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}

export function assertPayloadBytes(value, maximum, options = {}) {
  const limit = parseBytes(maximum, 0);
  if (limit <= 0) return 0;
  const bytes = estimateBytes(value);
  if (bytes > limit) {
    throw clientRouteError(
      `Client route payload exceeds ${limit} bytes.`,
      'CLIENT_ROUTE_PAYLOAD_TOO_LARGE',
      {
        protocol: options.protocol,
        route: options.route,
        status: 413,
        details: { bytes, maximumBytes: limit },
      },
    );
  }
  return bytes;
}

export function utf8Bytes(value) {
  const text = String(value ?? '');
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(text).byteLength;
  }
  let bytes = 0;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      index += 1;
    } else bytes += 3;
  }
  return bytes;
}

export function withTimeout(promise, timeoutMs, options = {}) {
  const timeout = Math.max(0, Number(timeoutMs) || 0);
  if (!timeout) return Promise.resolve(promise);

  let timer = null;
  return new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      reject(clientRouteError(
        options.message || `Client route timed out after ${timeout}ms.`,
        options.code || 'CLIENT_ROUTE_TIMEOUT',
        {
          protocol: options.protocol,
          route: options.route,
          retryable: true,
          phase: options.phase || 'dispatch',
        },
      ));
    }, timeout);
    timer?.unref?.();

    Promise.resolve(promise).then(resolve, reject).finally(() => {
      if (timer) clearTimeout(timer);
    });
  });
}

export function toArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value.flat(Infinity).filter(Boolean) : [value];
}

export function freezeCopy(value) {
  if (Array.isArray(value)) return Object.freeze([...value]);
  if (value && typeof value === 'object') return Object.freeze({ ...value });
  return value;
}

export function safeCall(fn, fallback = null) {
  try {
    return typeof fn === 'function' ? fn() : fallback;
  } catch {
    return fallback;
  }
}

export function stableStringify(value) {
  const seen = new Set();
  const normalize = (input) => {
    if (input == null || typeof input !== 'object') return input;
    if (seen.has(input)) return '[Circular]';
    seen.add(input);
    if (Array.isArray(input)) return input.map(normalize);
    const out = Object.create(null);
    for (const key of Object.keys(input).sort()) out[key] = normalize(input[key]);
    return out;
  };
  return JSON.stringify(normalize(value));
}

export function publicError(error, fallbackCode = 'CLIENT_ROUTE_DISPATCH_FAILED') {
  if (error && typeof error === 'object') return error;
  return clientRouteError(String(error || 'Client route dispatch failed.'), fallbackCode);
}
