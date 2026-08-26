'use strict';

import http from 'node:http';
import https from 'node:https';
import { Buffer } from 'node:buffer';

function abortError(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error(signal?.reason ? String(signal.reason) : 'Request aborted.');
  error.name = 'AbortError';
  error.code = 'COLORS_DATA_SOURCE_ABORTED';
  return error;
}

function requestBody(value) {
  if (value == null) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  return Buffer.from(String(value));
}

function isRedirect(status) {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

/**
 * Small primitive Node HTTP client for data-source plugins that cannot or do
 * not want to rely on global fetch. Responses are bounded before buffering.
 */
export class HttpDataSource {
  constructor(options = {}) {
    this.timeoutMs = Math.max(1, Number(options.timeoutMs ?? 5000));
    this.maxBytes = Math.max(1, Number(options.maxBytes ?? 1024 * 1024));
    this.maxRequestBytes = Math.max(1, Number(options.maxRequestBytes ?? this.maxBytes));
    this.maxRedirects = Math.max(0, Math.trunc(Number(options.maxRedirects ?? 3)));
    this.followRedirects = options.followRedirects !== false;
    this.headers = Object.freeze({
      'user-agent': 'rawnode-colors/1.1',
      'accept-encoding': 'identity',
      ...(options.headers || {}),
    });
  }

  request(url, options = {}) {
    return this._request(url, options, 0);
  }

  _request(url, options, redirectCount) {
    let target;
    try { target = url instanceof URL ? new URL(url) : new URL(String(url)); }
    catch (cause) {
      const error = new TypeError(`Invalid data-source URL: ${url}`, { cause });
      error.code = 'COLORS_DATA_SOURCE_INVALID_URL';
      return Promise.reject(error);
    }

    const transport = target.protocol === 'https:' ? https : target.protocol === 'http:' ? http : null;
    if (!transport) {
      const error = new Error(`Unsupported protocol '${target.protocol}'.`);
      error.code = 'COLORS_DATA_SOURCE_PROTOCOL';
      return Promise.reject(error);
    }

    const timeoutMs = Math.max(1, Number(options.timeoutMs ?? this.timeoutMs));
    const maxBytes = Math.max(1, Number(options.maxBytes ?? this.maxBytes));
    const maxRequestBytes = Math.max(1, Number(options.maxRequestBytes ?? this.maxRequestBytes));
    const maxRedirects = Math.max(0, Math.trunc(Number(options.maxRedirects ?? this.maxRedirects)));
    const followRedirects = options.followRedirects ?? this.followRedirects;
    const signal = options.signal || null;
    const body = requestBody(options.body);

    if (body && body.length > maxRequestBytes) {
      const error = new Error(`Request body exceeds ${maxRequestBytes} bytes.`);
      error.code = 'COLORS_DATA_SOURCE_REQUEST_TOO_LARGE';
      return Promise.reject(error);
    }
    if (signal?.aborted) return Promise.reject(abortError(signal));

    return new Promise((resolve, reject) => {
      let settled = false;
      let req = null;
      let response = null;
      let timer = null;

      const cleanup = () => {
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const settle = (callback, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        callback(value);
      };
      const fail = (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        // Mark the operation settled before destroying streams. Node may emit
        // `aborted`/`error` synchronously during destroy(), and those secondary
        // events must never replace the original, more specific failure.
        try { response?.destroy?.(); } catch {}
        try { req?.destroy?.(); } catch {}
        reject(error);
      };
      const onAbort = () => fail(abortError(signal));

      if (signal) signal.addEventListener('abort', onAbort, { once: true });

      const headers = { ...this.headers, ...(options.headers || {}) };
      if (body && headers['content-length'] == null && headers['Content-Length'] == null) {
        headers['content-length'] = String(body.length);
      }

      req = transport.request(target, {
        method: options.method || 'GET',
        headers,
        agent: options.agent,
      }, (res) => {
        response = res;
        const status = res.statusCode || 0;
        const declaredLength = Number(res.headers['content-length']) || 0;

        if (declaredLength > maxBytes) {
          const error = new Error(`Response exceeded ${maxBytes} bytes.`);
          error.code = 'COLORS_DATA_SOURCE_RESPONSE_TOO_LARGE';
          error.statusCode = status;
          fail(error);
          return;
        }

        if (followRedirects && isRedirect(status) && res.headers.location) {
          if (redirectCount >= maxRedirects) {
            const error = new Error(`HTTP redirect limit (${maxRedirects}) exceeded.`);
            error.code = 'COLORS_DATA_SOURCE_REDIRECT_LIMIT';
            error.statusCode = status;
            fail(error);
            return;
          }

          const next = new URL(res.headers.location, target);
          res.resume();
          settle(resolve, this._request(next, {
            ...options,
            method: status === 303 ? 'GET' : options.method,
            body: status === 303 ? undefined : options.body,
          }, redirectCount + 1));
          return;
        }

        let received = 0;
        const chunks = [];

        res.on('data', (chunk) => {
          if (settled) return;
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          received += buffer.length;
          if (received > maxBytes) {
            const error = new Error(`Response exceeded ${maxBytes} bytes.`);
            error.code = 'COLORS_DATA_SOURCE_RESPONSE_TOO_LARGE';
            error.statusCode = status;
            fail(error);
            return;
          }
          chunks.push(buffer);
        });
        res.once('aborted', () => {
          const error = new Error('HTTP response was aborted before completion.');
          error.code = 'COLORS_DATA_SOURCE_RESPONSE_ABORTED';
          fail(error);
        });
        res.once('error', fail);
        res.once('end', () => {
          if (settled) return;
          const payload = Buffer.concat(chunks, received);
          if (status < 200 || status >= 300) {
            const error = new Error(`HTTP ${status} from ${target.host}.`);
            error.code = 'COLORS_DATA_SOURCE_HTTP_ERROR';
            error.statusCode = status;
            error.body = payload.toString('utf8', 0, Math.min(payload.length, 4096));
            settle(reject, error);
            return;
          }
          settle(resolve, {
            statusCode: status,
            headers: res.headers,
            body: payload,
            bytes: received,
            url: target.toString(),
            redirects: redirectCount,
          });
        });
      });

      req.once('error', fail);
      timer = setTimeout(() => {
        const error = new Error(`Request timed out after ${timeoutMs}ms.`);
        error.code = 'COLORS_DATA_SOURCE_TIMEOUT';
        fail(error);
      }, timeoutMs);
      timer.unref?.();

      if (body) req.end(body);
      else req.end();
    }).then((value) => value);
  }

  async json(url, options = {}) {
    const response = await this.request(url, options);
    try {
      return JSON.parse(response.body.toString(options.encoding || 'utf8'), options.reviver);
    } catch (cause) {
      const error = new SyntaxError(`Invalid JSON response: ${cause?.message || String(cause)}`, { cause });
      error.code = 'COLORS_DATA_SOURCE_INVALID_JSON';
      throw error;
    }
  }
}

export default HttpDataSource;
