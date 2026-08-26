
'use strict';

import { composeAbortSignals, sleep, stableStringify, withTimeout } from '../internal/utils.js';
import { InterceptorManager } from './InterceptorManager.js';

export class HttpError extends Error {
  constructor(message, options = {}) { super(message, { cause: options.cause }); this.name = 'HttpError'; this.code = options.code || 'HTTP_ERROR'; this.status = options.status || 0; this.request = options.request || null; this.response = options.response || null; this.retryable = options.retryable === true; this.body = options.body; }
}

export class HttpClient {
  constructor(baseUrl = '', options = {}) {
    if (typeof baseUrl === 'object') { options = baseUrl; baseUrl = options.baseUrl || ''; }
    this.baseUrl = String(baseUrl || options.baseUrl || ''); this.defaults = { headers: {}, timeoutMs: 30_000, retries: 0, retryDelayMs: 100, retryMethods: ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE'], credentials: 'same-origin', ...options };
    this.interceptors = { request: new InterceptorManager(), response: new InterceptorManager(), error: new InterceptorManager() };
    this.inflight = new Map(); this.closed = false; this.scopeSignal = options.signal || null; this.fetchImpl = options.fetch || globalThis.fetch;
  }
  get(url, options) { return this.request(url, { ...options, method: 'GET' }); }
  post(url, body, options) { return this.request(url, { ...options, method: 'POST', body }); }
  put(url, body, options) { return this.request(url, { ...options, method: 'PUT', body }); }
  patch(url, body, options) { return this.request(url, { ...options, method: 'PATCH', body }); }
  delete(url, options) { return this.request(url, { ...options, method: 'DELETE' }); }
  head(url, options) { return this.request(url, { ...options, method: 'HEAD' }); }

  async request(input, options = {}) {
    if (this.closed) throw new HttpError('HTTP client is closed.', { code: 'HTTP_CLIENT_CLOSED' });
    if (typeof this.fetchImpl !== 'function') throw new HttpError('fetch() is not available.', { code: 'HTTP_FETCH_UNAVAILABLE' });
    const config = normalizeRequest(this.baseUrl, this.defaults, input, options);
    const dedupeKey = config.dedupe === false ? null : config.dedupeKey || (['GET', 'HEAD'].includes(config.method) ? `${config.method}:${config.url}:${stableStringify(config.headers)}` : null);
    if (dedupeKey && this.inflight.has(dedupeKey)) return this.inflight.get(dedupeKey);
    const operation = this._execute(config);
    if (dedupeKey) this.inflight.set(dedupeKey, operation);
    try { return await operation; } finally { if (dedupeKey && this.inflight.get(dedupeKey) === operation) this.inflight.delete(dedupeKey); }
  }

  async _execute(initial) {
    let config = await this.interceptors.request.run(initial, { client: this });
    const combined = composeAbortSignals([this.scopeSignal, config.signal]);
    let lastError;
    try {
      for (let attempt = 0; attempt <= config.retries; attempt++) {
        const controller = new AbortController(); const signals = composeAbortSignals([combined.signal, controller.signal]);
        try {
          const response = await withTimeout(this.fetchImpl(config.url, { method: config.method, headers: config.headers, body: config.body, signal: signals.signal, credentials: config.credentials, cache: config.cache, redirect: config.redirect, referrerPolicy: config.referrerPolicy, integrity: config.integrity, keepalive: config.keepalive }), config.timeoutMs, { signal: combined.signal, message: `HTTP request timed out after ${config.timeoutMs}ms` });
          if (!response.ok && config.throwHttpErrors !== false) {
            const body = await readErrorBody(response); throw new HttpError(`HTTP ${response.status} for ${config.method} ${config.url}`, { code: 'HTTP_STATUS_ERROR', status: response.status, response, request: config, body, retryable: response.status >= 500 || response.status === 408 || response.status === 429 });
          }
          const intercepted = await this.interceptors.response.run(response, { client: this, request: config, attempt });
          return config.parse ? parseResponse(intercepted, config.parse) : intercepted;
        } catch (error) {
          lastError = error instanceof HttpError ? error : new HttpError(error?.message || String(error), { cause: error, code: error?.name === 'AbortError' ? 'HTTP_ABORTED' : 'HTTP_NETWORK_ERROR', request: config, retryable: error?.name !== 'AbortError' });
          const retryable = shouldRetry(lastError, config, attempt);
          if (!retryable) throw await this._handleError(lastError, config, attempt);
          const retryAfter = Number(lastError.response?.headers?.get?.('retry-after')) * 1000;
          await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : config.retryDelayMs * 2 ** attempt, { signal: combined.signal });
        } finally { controller.abort(); signals.dispose(); }
      }
      throw lastError;
    } finally { combined.dispose(); }
  }
  async _handleError(error, request, attempt) { if (!this.interceptors.error.handlers.length) return error; const result = await this.interceptors.error.run(error, { client: this, request, attempt }); return result instanceof Error ? result : error; }
  close() { this.closed = true; this.inflight.clear(); this.interceptors.request.clear(); this.interceptors.response.clear(); this.interceptors.error.clear(); }
}

function normalizeRequest(baseUrl, defaults, input, options) {
  const source = typeof input === 'object' && !(input instanceof URL) ? { ...input, ...options } : { ...options, url: input };
  const url = new URL(String(source.url || input), baseUrl || (typeof document !== 'undefined' ? document.baseURI : 'http://rawnode.local')).href;
  const method = String(source.method || defaults.method || 'GET').toUpperCase(); const headers = new Headers(defaults.headers || {}); new Headers(source.headers || {}).forEach((value, key) => headers.set(key, value));
  let body = source.body;
  const isFormData = typeof globalThis.FormData === 'function' && body instanceof globalThis.FormData;
  const isBlob = typeof globalThis.Blob === 'function' && body instanceof globalThis.Blob;
  const isArrayBuffer = typeof globalThis.ArrayBuffer === 'function' && body instanceof globalThis.ArrayBuffer;
  const isUrlSearchParams = typeof globalThis.URLSearchParams === 'function' && body instanceof globalThis.URLSearchParams;
  const isReadableStream = typeof globalThis.ReadableStream === 'function' && body instanceof globalThis.ReadableStream;
  if (body != null && !isFormData && !isBlob && !isArrayBuffer && !ArrayBuffer.isView(body) && typeof body !== 'string' && !isUrlSearchParams && !isReadableStream) { body = JSON.stringify(body); if (!headers.has('content-type')) headers.set('content-type', 'application/json'); }
  return { ...defaults, ...source, url, method, headers, body, retries: Math.max(0, Number(source.retries ?? defaults.retries) || 0), timeoutMs: Number(source.timeoutMs ?? defaults.timeoutMs) || 0, retryDelayMs: Number(source.retryDelayMs ?? defaults.retryDelayMs) || 100, retryMethods: source.retryMethods || defaults.retryMethods, throwHttpErrors: source.throwHttpErrors ?? true };
}
function shouldRetry(error, config, attempt) { if (attempt >= config.retries || config.signal?.aborted) return false; if (!config.retryMethods.includes(config.method) && !config.idempotencyKey) return false; return error.retryable === true; }
async function readErrorBody(response) { try { const type = response.headers.get('content-type') || ''; return type.includes('json') ? await response.clone().json() : await response.clone().text(); } catch { return null; } }
async function parseResponse(response, mode) { if (typeof mode === 'function') return mode(response); if (mode === 'json') return response.json(); if (mode === 'text') return response.text(); if (mode === 'blob') return response.blob(); if (mode === 'arrayBuffer') return response.arrayBuffer(); if (mode === 'stream') return response.body; return response; }
