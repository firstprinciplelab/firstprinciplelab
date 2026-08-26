'use strict';

import http from 'node:http';
import https from 'node:https';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { drainStream, isReadableStream } from '../utils/stream.js';
import { NetworkPolicy } from '../security/NetworkPolicy.js';
import { abortableSleep } from '../operation/Deadline.js';
import { DeliveryState } from '../operation/DeliveryState.js';
import { RNFSError, aborted, badRequest } from '../errors.js';

const SAFE_RETRY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']);
const SENSITIVE_HEADER = /^(?:authorization|proxy-authorization|cookie|set-cookie|x-amz-security-token|x-goog-signature)$/i;

function bodyToReadable(body) {
  if (body == null) return null;
  if (isReadableStream(body)) return body;
  if (Buffer.isBuffer(body) || body instanceof Uint8Array || typeof body === 'string') return Readable.from([body]);
  throw badRequest('HTTP request body must be a readable stream, Buffer, string, or Uint8Array.');
}

function safeResponseHeaders(headers = {}) {
  const output = {};
  for (const [key, value] of Object.entries(headers || {})) {
    output[key] = SENSITIVE_HEADER.test(key) ? '[redacted]' : value;
  }
  return output;
}

function operationFrom(options) {
  return options.operation || options.context?.operationContext || null;
}

export class HttpClient {
  constructor(options = {}) {
    this.timeoutMs = Math.max(0, Number(options.timeoutMs || 30_000));
    this.retries = Math.max(0, Math.min(10, Number(options.retries ?? 1) || 0));
    this.retryDelayMs = Math.max(0, Number(options.retryDelayMs || 100));
    this.maxRetryDelayMs = Math.max(this.retryDelayMs, Number(options.maxRetryDelayMs || 5_000));
    this.errorBodyLimit = Math.max(1024, Number(options.errorBodyLimit || 64 * 1024));
    this.retryAmbiguousWrites = options.retryAmbiguousWrites === true;
    this.networkPolicy = options.networkPolicy instanceof NetworkPolicy
      ? options.networkPolicy
      : new NetworkPolicy(options.networkPolicy || options.network || {});
    const maxSockets = Math.max(1, Number(options.maxSockets) || 256);
    const maxFreeSockets = Math.max(0, Number(options.maxFreeSockets) || 32);
    this.httpAgent = options.httpAgent || new http.Agent({
      keepAlive: options.keepAlive !== false,
      maxSockets,
      maxFreeSockets,
      timeout: Math.max(0, Number(options.socketTimeoutMs || 0)),
    });
    this.httpsAgent = options.httpsAgent || new https.Agent({
      keepAlive: options.keepAlive !== false,
      maxSockets,
      maxFreeSockets,
      timeout: Math.max(0, Number(options.socketTimeoutMs || 0)),
      rejectUnauthorized: options.rejectUnauthorized !== false,
    });
    this.closed = false;
  }

  async request(options = {}) {
    if (this.closed) throw new RNFSError('HTTP client is closed.', { code: 'RNFS_HTTP_CLOSED', status: 503 });
    const attempts = Math.max(1, Number(options.attempts || (Number(options.retries ?? this.retries) + 1)));
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        return await this._requestOnce({ ...options, attempt });
      } catch (error) {
        lastError = error;
        if (!this._canRetry(error, options, attempt, attempts)) throw error;
        const exponentialDelay = this.retryDelayMs * (2 ** (attempt - 1));
        const providerDelay = Number(error?.retryAfterMs);
        const boundedBaseDelay = Math.min(
          this.maxRetryDelayMs,
          Number.isFinite(providerDelay) && providerDelay >= 0 ? providerDelay : exponentialDelay,
        );
        const jitter = providerDelay > 0
          ? 0
          : Math.floor(Math.random() * Math.max(1, Math.floor(boundedBaseDelay / 4)));
        await abortableSleep(boundedBaseDelay + jitter, {
          signal: options.signal,
          phase: 'http-retry-backoff',
        });
      }
    }
    throw lastError;
  }

  _canRetry(error, options, attempt, attempts) {
    if (attempt >= attempts || error?.retryable !== true || !this._canReplayBody(options)) return false;
    const method = String(options.method || 'GET').toUpperCase();
    if (SAFE_RETRY_METHODS.has(method)) return true;
    const explicitlyIdempotent = options.idempotent === true
      || (options.idempotencyKey && IDEMPOTENT_METHODS.has(method));
    if (!explicitlyIdempotent && options.retryUnsafe !== true) return false;
    const ambiguous = error?.delivery === DeliveryState.OUTCOME_UNKNOWN
      || error?.delivery === DeliveryState.POSSIBLY_EXECUTED
      || error?.delivery === DeliveryState.WRITTEN;
    if (ambiguous && !(options.retryAmbiguousWrites ?? this.retryAmbiguousWrites)) return false;
    return true;
  }

  _canReplayBody(options) {
    return !options.body
      || typeof options.bodyFactory === 'function'
      || Buffer.isBuffer(options.body)
      || typeof options.body === 'string'
      || options.body instanceof Uint8Array;
  }

  async _requestOnce(options) {
    const url = options.url
      ? new URL(options.url)
      : new URL(`${options.protocol || 'https:'}//${options.hostname}${options.port ? `:${options.port}` : ''}${options.path || '/'}`);
    const network = await this.networkPolicy.authorize(url);
    const lib = url.protocol === 'http:' ? http : https;
    const operation = operationFrom(options);
    const method = String(options.method || 'GET').toUpperCase();

    return await new Promise((resolve, reject) => {
      const headers = { ...(options.headers || {}) };
      let settled = false;
      let response = null;
      let requestFinished = false;
      let abortListener = null;
      let bodyPromise = Promise.resolve();

      const req = lib.request({
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        method,
        path: url.pathname + url.search,
        headers,
        agent: url.protocol === 'http:' ? this.httpAgent : this.httpsAgent,
        lookup: network.lookup,
        servername: netServername(url.hostname),
        rejectUnauthorized: options.rejectUnauthorized !== false,
      });

      const cleanupAbort = () => {
        if (abortListener && options.signal) options.signal.removeEventListener('abort', abortListener);
        abortListener = null;
      };
      const settle = (fn, value, { keepAbort = false } = {}) => {
        if (settled) return;
        settled = true;
        if (!keepAbort) cleanupAbort();
        fn(value);
      };

      const timeoutMs = Math.max(0, Number(options.timeoutMs ?? this.timeoutMs));
      if (timeoutMs > 0) {
        req.setTimeout(timeoutMs, () => {
          const error = new RNFSError(`HTTP socket was idle for ${timeoutMs}ms.`, {
            code: 'RNFS_HTTP_TIMEOUT',
            status: 504,
            retryable: true,
            operation,
            delivery: requestFinished ? DeliveryState.OUTCOME_UNKNOWN : operation?.delivery,
          });
          req.destroy(error);
          response?.destroy?.(error);
        });
      }

      if (options.signal) {
        abortListener = () => {
          const reason = options.signal.reason instanceof Error ? options.signal.reason : aborted();
          req.destroy(reason);
          response?.destroy?.(reason);
        };
        if (options.signal.aborted) queueMicrotask(abortListener);
        else options.signal.addEventListener('abort', abortListener, { once: true });
      }

      req.once('finish', () => {
        requestFinished = true;
        if (!SAFE_RETRY_METHODS.has(method)) operation?.markDelivery?.(DeliveryState.WRITTEN);
      });

      req.on('response', async (res) => {
        response = res;
        const lifecycleCleanup = () => cleanupAbort();
        res.once('end', lifecycleCleanup);
        res.once('close', lifecycleCleanup);
        const expect = options.expect || {};
        const okStatuses = new Set(expect.ok || [200, 201, 202, 204, 206, 207]);
        const retryableStatuses = new Set(expect.retryable || [408, 425, 429, 500, 502, 503, 504]);

        if (okStatuses.has(res.statusCode)) {
          try {
            await bodyPromise;
            operation?.markDelivery?.(DeliveryState.ACKNOWLEDGED);
            settle(resolve, { res, statusCode: res.statusCode, headers: res.headers, network }, { keepAbort: true });
          } catch (error) {
            res.resume();
            settle(reject, this._networkError(error, operation, requestFinished));
          }
          return;
        }

        operation?.markDelivery?.(DeliveryState.SERVER_REJECTED);
        const body = await drainStream(res, this.errorBodyLimit, { truncate: true }).catch(() => Buffer.alloc(0));
        const retryAfter = parseRetryAfter(res.headers['retry-after']);
        const error = new RNFSError(`Unexpected HTTP status ${res.statusCode}`, {
          code: 'RNFS_HTTP_STATUS',
          status: res.statusCode,
          retryable: retryableStatuses.has(res.statusCode),
          retryAfterMs: retryAfter,
          operation,
          delivery: DeliveryState.SERVER_REJECTED,
          details: {
            statusCode: res.statusCode,
            headers: safeResponseHeaders(res.headers),
            body: body.toString('utf8'),
          },
        });
        settle(reject, error);
      });

      req.on('error', (error) => {
        if (settled) return;
        const normalized = this._networkError(error, operation, requestFinished);
        settle(reject, normalized);
      });

      try {
        const body = typeof options.bodyFactory === 'function' ? options.bodyFactory(options.attempt || 1) : options.body;
        const readable = bodyToReadable(body);
        if (readable) {
          bodyPromise = (options.signal ? pipeline(readable, req, { signal: options.signal }) : pipeline(readable, req))
            .catch((error) => {
              if (!req.destroyed) req.destroy(error);
              throw error;
            });
          bodyPromise.catch(() => {});
        } else {
          req.end();
        }
      } catch (error) {
        req.destroy(error);
      }
    });
  }

  _networkError(error, operation, requestFinished) {
    if (error instanceof RNFSError) {
      if (requestFinished && error.delivery == null) error.delivery = DeliveryState.OUTCOME_UNKNOWN;
      error.withOperation?.(operation, { delivery: error.delivery || operation?.delivery });
      return error;
    }
    if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') {
      const reason = operation?.signal?.reason;
      if (reason instanceof Error) return reason;
      return aborted(error?.message || 'HTTP request aborted');
    }
    const retryable = ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND', 'ECONNREFUSED', 'EPIPE'].includes(error?.code);
    const delivery = requestFinished ? DeliveryState.OUTCOME_UNKNOWN : operation?.delivery;
    operation?.markDelivery?.(requestFinished ? DeliveryState.OUTCOME_UNKNOWN : operation?.delivery);
    return new RNFSError(error?.message || 'HTTP request failed', {
      code: error?.code || 'RNFS_HTTP_ERROR',
      status: retryable ? 503 : 500,
      retryable,
      cause: error,
      operation,
      delivery,
    });
  }

  async drain(res) {
    return drainStream(res, 0);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.httpAgent.destroy();
    this.httpsAgent.destroy();
  }
}

function parseRetryAfter(value) {
  if (value == null) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(String(value));
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

function netServername(hostname) {
  return /^[0-9a-f:.]+$/i.test(String(hostname)) ? undefined : hostname;
}
