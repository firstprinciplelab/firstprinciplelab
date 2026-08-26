'use strict';

import {
  hashValue,
  rawResponseOf,
  requestFingerprint,
  requestHeader,
  requestMethod,
  requestPath,
  responseEnded,
  safeUser,
  setResponseHeader,
} from './support.js';
import { MiddlewareIdempotencyError } from './errors.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'content-length']);

export class IdempotencyMiddleware {
  constructor(options = {}) {
    if (!options.store) throw new TypeError('IdempotencyMiddleware requires a store.');
    this.store = options.store;
    this.header = String(options.header || 'idempotency-key').toLowerCase();
    this.required = options.required === true;
    this.ttlMs = Math.max(1_000, Number(options.ttlMs) || 24 * 60 * 60 * 1_000);
    this.maximumResponseBytes = Math.max(0, Number(options.maximumResponseBytes) || 1024 * 1024);
    this.cacheErrors = options.cacheErrors === true;
    this.methods = new Set((options.methods || [...UNSAFE_METHODS]).map((entry) => String(entry).toUpperCase()));
    this.scope = options.scope || 'user';
  }

  async handle(request, response, next) {
    const method = requestMethod(request);
    if (!this.methods.has(method)) return await next();
    const supplied = String(requestHeader(request, this.header, '') || requestHeader(request, `x-${this.header}`, '')).trim();
    if (!supplied) {
      if (!this.required) return await next();
      throw new MiddlewareIdempotencyError(`The ${this.header} header is required.`, {
        code: 'IDEMPOTENCY_KEY_REQUIRED', status: 400,
      });
    }
    if (supplied.length > 256) {
      throw new MiddlewareIdempotencyError('Idempotency key is too long.', {
        code: 'IDEMPOTENCY_KEY_TOO_LONG', status: 400,
      });
    }

    const scope = this._scope(request);
    const key = hashValue(`${scope}\0${supplied}`);
    const fingerprint = requestFingerprint(request);
    const admission = this.store.begin(key, fingerprint, { ttlMs: this.ttlMs });

    if (!admission.owner) {
      if (admission.record.fingerprint !== fingerprint) {
        throw new MiddlewareIdempotencyError('The idempotency key was already used for a different request.', {
          code: 'IDEMPOTENCY_FINGERPRINT_CONFLICT', status: 409,
          details: { key: supplied.slice(0, 32), path: requestPath(request) },
        });
      }
      const cached = admission.record.state === 'completed'
        ? admission.record.response
        : await admission.record.promise;
      if (!cached) {
        throw new MiddlewareIdempotencyError('The original request completed without a replayable response.', {
          code: 'IDEMPOTENCY_RESPONSE_UNAVAILABLE', status: 409, retryable: true,
        });
      }
      setResponseHeader(response, 'idempotency-replayed', 'true');
      return replayResponse(response, cached);
    }

    const capture = captureResponse(response, this.maximumResponseBytes);
    try {
      const result = await next();
      if (!capture.ended && responseEnded(response)) capture.ended = true;
      const statusCode = capture.statusCode();
      if (capture.overflow || !capture.ended || (!this.cacheErrors && statusCode >= 500)) {
        this.store.fail(key, Object.assign(new Error('Response is not replayable.'), { code: 'IDEMPOTENCY_RESPONSE_NOT_REPLAYABLE' }));
      } else {
        const cached = capture.snapshot();
        this.store.complete(key, cached);
        setResponseHeader(response, 'idempotency-key', supplied);
      }
      return result;
    } catch (error) {
      this.store.fail(key, error);
      throw error;
    } finally {
      capture.restore();
    }
  }

  _scope(request) {
    const user = safeUser(request);
    if (this.scope === 'global') return 'global';
    if (this.scope === 'tenant') return `tenant:${request?.tenantId || request?.tenant?.id || 'anonymous'}`;
    if (this.scope === 'route') return `route:${requestMethod(request)}:${requestPath(request)}`;
    return `user:${user?.id || user?._id || request?.ip || requestHeader(request, 'x-forwarded-for', 'anonymous')}`;
  }
}

export function createIdempotencyMiddleware(store, options = {}) {
  return new IdempotencyMiddleware({ ...options, store });
}

function captureResponse(response, maximumBytes) {
  const raw = rawResponseOf(response);
  if (!raw || typeof raw.end !== 'function') {
    return {
      ended: false,
      overflow: true,
      statusCode: () => Number(response?.statusCode || 200),
      snapshot: () => null,
      restore() {},
    };
  }
  const originalWrite = typeof raw.write === 'function' ? raw.write.bind(raw) : null;
  const originalEnd = raw.end.bind(raw);
  const chunks = [];
  let bytes = 0;
  let overflow = false;
  let ended = false;
  const collect = (chunk, encoding) => {
    if (chunk === undefined || chunk === null || overflow) return;
    const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : undefined);
    bytes += value.length;
    if (maximumBytes > 0 && bytes > maximumBytes) { overflow = true; chunks.length = 0; return; }
    chunks.push(Buffer.from(value));
  };
  if (originalWrite) {
    raw.write = function patchedWrite(chunk, encoding, callback) {
      collect(chunk, encoding);
      return originalWrite(chunk, encoding, callback);
    };
  }
  raw.end = function patchedEnd(chunk, encoding, callback) {
    collect(chunk, encoding);
    ended = true;
    return originalEnd(chunk, encoding, callback);
  };
  return {
    get ended() { return ended; },
    set ended(value) { ended = value === true; },
    get overflow() { return overflow; },
    statusCode: () => Number(raw.statusCode || response?.statusCode || 200),
    snapshot: () => Object.freeze({
      statusCode: Number(raw.statusCode || response?.statusCode || 200),
      headers: normalizeHeaders(raw.getHeaders?.() || {}),
      body: Buffer.concat(chunks).toString('base64'),
      encoding: 'base64',
      bytes,
      capturedAt: Date.now(),
    }),
    restore() {
      if (originalWrite) raw.write = originalWrite;
      raw.end = originalEnd;
    },
  };
}

function normalizeHeaders(headers) {
  const output = Object.create(null);
  for (const [name, value] of Object.entries(headers || {})) {
    const key = String(name).toLowerCase();
    if (HOP_BY_HOP.has(key)) continue;
    output[key] = value;
  }
  return output;
}

function replayResponse(response, cached) {
  const raw = rawResponseOf(response);
  if (!raw || typeof raw.end !== 'function') return undefined;
  raw.statusCode = Number(cached.statusCode || 200);
  for (const [name, value] of Object.entries(cached.headers || {})) {
    if (HOP_BY_HOP.has(String(name).toLowerCase())) continue;
    try { raw.setHeader?.(name, value); } catch {}
  }
  const body = cached.encoding === 'base64' ? Buffer.from(cached.body || '', 'base64') : Buffer.from(String(cached.body || ''));
  return raw.end(body);
}

export default IdempotencyMiddleware;
