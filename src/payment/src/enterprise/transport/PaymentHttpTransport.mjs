'use strict';

import https from 'node:https';
import { promisify } from 'node:util';
import { gunzip, inflate, brotliDecompress } from 'node:zlib';
import {
  ProviderError,
  ProviderRateLimitError,
  ProviderTimeoutError,
} from '../errors/PaymentError.mjs';
import { abortError, createId } from '../support/stable.mjs';

const gunzipAsync = promisify(gunzip);
const inflateAsync = promisify(inflate);
const brotliAsync = promisify(brotliDecompress);

export class PaymentHttpTransport {
  constructor(options = {}) {
    this.timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 30_000;
    this.connectTimeoutMs = Number.isFinite(options.connectTimeoutMs) ? options.connectTimeoutMs : 5_000;
    this.maxResponseBytes = Number.isInteger(options.maxResponseBytes) ? options.maxResponseBytes : 2 * 1024 * 1024;
    this.redactor = options.redactor || null;
    this.metrics = options.metrics || null;
    this.agent = options.agent || new https.Agent({
      keepAlive: true,
      keepAliveMsecs: options.keepAliveMsecs || 1_000,
      maxSockets: options.maxSockets || 64,
      maxFreeSockets: options.maxFreeSockets || 16,
      timeout: options.socketIdleTimeoutMs || 30_000,
      minVersion: options.minVersion || 'TLSv1.2',
    });
    this.closed = false;
  }

  request(input = {}) {
    if (this.closed) return Promise.reject(new ProviderError('Payment HTTP transport is closed.', { code: 'PAYMENT_TRANSPORT_CLOSED' }));
    if (input.signal?.aborted) return Promise.reject(input.signal.reason || abortError());

    const body = input.body == null ? null : (Buffer.isBuffer(input.body) ? input.body : Buffer.from(String(input.body)));
    const timeoutMs = input.timeoutMs ?? this.timeoutMs;
    const maxResponseBytes = input.maxResponseBytes ?? this.maxResponseBytes;
    const requestId = createId('http');
    const stopTimer = this.metrics?.timer('provider_http_duration_seconds', {
      provider: input.provider || 'unknown',
      method: input.method || 'GET',
    });

    return new Promise((resolve, reject) => {
      let settled = false;
      let totalTimer;
      let connectTimer;
      let request;
      let onAbort;

      const cleanup = () => {
        clearTimeout(totalTimer);
        clearTimeout(connectTimer);
        input.signal?.removeEventListener('abort', onAbort);
      };
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        stopTimer?.({ outcome: error ? 'error' : 'success' });
        if (error) reject(error);
        else resolve(value);
      };

      const options = {
        hostname: input.hostname,
        port: input.port || 443,
        path: input.path || '/',
        method: input.method || 'GET',
        headers: input.headers || {},
        agent: input.agent || this.agent,
        minVersion: input.minVersion || 'TLSv1.2',
        servername: input.servername || input.hostname,
      };

      try {
        request = https.request(options, (response) => {
          clearTimeout(connectTimer);
          const chunks = [];
          let bytes = 0;
          response.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > maxResponseBytes) {
              const error = new ProviderError(`Payment provider response exceeded ${maxResponseBytes} bytes.`, {
                code: 'PAYMENT_PROVIDER_RESPONSE_TOO_LARGE',
                provider: input.provider,
                operation: input.operation,
                providerStatus: response.statusCode,
              });
              response.destroy(error);
              request.destroy(error);
              finish(error);
              return;
            }
            chunks.push(chunk);
          });
          response.once('error', (error) => finish(error));
          response.once('end', async () => {
            if (settled) return;
            try {
              const compressed = Buffer.concat(chunks, bytes);
              let decoded;
              try {
                decoded = await decodeBody(compressed, response.headers['content-encoding'], maxResponseBytes);
              } catch (cause) {
                throw new ProviderError(`Payment provider response exceeded ${maxResponseBytes} decoded bytes.`, {
                  code: 'PAYMENT_PROVIDER_RESPONSE_TOO_LARGE',
                  provider: input.provider,
                  operation: input.operation,
                  providerStatus: response.statusCode,
                  cause,
                });
              }
              if (decoded.length > maxResponseBytes) {
                throw new ProviderError(`Payment provider response exceeded ${maxResponseBytes} decoded bytes.`, {
                  code: 'PAYMENT_PROVIDER_RESPONSE_TOO_LARGE',
                  provider: input.provider,
                  operation: input.operation,
                  providerStatus: response.statusCode,
                });
              }
              const text = decoded.toString('utf8');
              let json = null;
              if (text) {
                try { json = JSON.parse(text); }
                catch (cause) {
                  throw new ProviderError('Payment provider returned malformed JSON.', {
                    code: 'PAYMENT_PROVIDER_MALFORMED_RESPONSE',
                    provider: input.provider,
                    operation: input.operation,
                    providerStatus: response.statusCode,
                    cause,
                    details: { bodyPreview: this.redactor?.redact(text.slice(0, 512)) || text.slice(0, 512) },
                  });
                }
              }

              const result = {
                requestId,
                statusCode: response.statusCode || 0,
                headers: response.headers,
                body: text,
                json,
                providerRequestId: response.headers['request-id'] || response.headers['stripe-request-id'] || null,
              };

              if (!input.allowHttpErrors && (result.statusCode < 200 || result.statusCode >= 300)) {
                throw createHttpError(result, input);
              }
              finish(null, result);
            } catch (error) {
              finish(error);
            }
          });
        });
      } catch (error) {
        finish(error);
        return;
      }

      request.once('socket', (socket) => {
        if (socket.connecting && this.connectTimeoutMs > 0) {
          connectTimer = setTimeout(() => {
            request.destroy(new ProviderTimeoutError('Payment provider connection timed out.', {
              provider: input.provider,
              operation: input.operation,
            }));
          }, this.connectTimeoutMs);
          connectTimer.unref?.();
          socket.once('secureConnect', () => clearTimeout(connectTimer));
        }
      });
      request.once('error', (error) => {
        if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') return finish(error);
        if (error instanceof ProviderError) return finish(error);
        if (error?.code === 'ETIMEDOUT' || error?.code === 'ESOCKETTIMEDOUT') {
          return finish(new ProviderTimeoutError(undefined, { provider: input.provider, operation: input.operation, cause: error }));
        }
        error.retryable = ['ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ENETUNREACH', 'EPIPE'].includes(error.code);
        finish(error);
      });

      if (timeoutMs > 0) {
        totalTimer = setTimeout(() => {
          request.destroy(new ProviderTimeoutError(undefined, { provider: input.provider, operation: input.operation }));
        }, timeoutMs);
        totalTimer.unref?.();
      }

      onAbort = () => request.destroy(input.signal.reason || abortError());
      input.signal?.addEventListener('abort', onAbort, { once: true });

      if (body) request.write(body);
      request.end();
    });
  }

  snapshot() {
    return {
      closed: this.closed,
      sockets: countSockets(this.agent.sockets),
      freeSockets: countSockets(this.agent.freeSockets),
      pendingRequests: countSockets(this.agent.requests),
      timeoutMs: this.timeoutMs,
      maxResponseBytes: this.maxResponseBytes,
    };
  }

  async close() {
    this.closed = true;
    this.agent.destroy();
  }
}

function createHttpError(response, input) {
  const raw = response.json || {};
  const payload = raw.error || raw;
  const options = {
    provider: input.provider,
    operation: input.operation,
    providerStatus: response.statusCode,
    providerCode: payload.code || null,
    declineCode: payload.decline_code || null,
    rawType: payload.type || null,
    requestId: response.providerRequestId,
    retryable: response.statusCode === 408 || response.statusCode === 409 || response.statusCode === 425 || response.statusCode === 429 || response.statusCode >= 500,
    details: {
      providerMessage: payload.message || null,
      retryAfterMs: parseRetryAfter(response.headers['retry-after']),
    },
  };
  if (response.statusCode === 429) return new ProviderRateLimitError(payload.message || undefined, options);
  return new ProviderError(payload.message || `Payment provider returned HTTP ${response.statusCode}.`, options);
}

function parseRetryAfter(value) {
  if (value == null) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1_000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

async function decodeBody(buffer, encoding, maxOutputLength) {
  const normalized = String(encoding || '').toLowerCase();
  if (!buffer.length || !normalized || normalized === 'identity') return buffer;
  const options = Number.isInteger(maxOutputLength) && maxOutputLength > 0
    ? { maxOutputLength }
    : undefined;
  if (normalized.includes('gzip')) return gunzipAsync(buffer, options);
  if (normalized.includes('deflate')) return inflateAsync(buffer, options);
  if (normalized.includes('br')) return brotliAsync(buffer, options);
  return buffer;
}

function countSockets(group) {
  if (!group || typeof group !== 'object') return 0;
  return Object.values(group).reduce((total, list) => total + (Array.isArray(list) ? list.length : 0), 0);
}

export default PaymentHttpTransport;
