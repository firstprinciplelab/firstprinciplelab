'use strict';

import { Buffer } from 'node:buffer';
import { DataSource, throwIfAborted } from './DataSource.js';

function createAbortError(message, code = 'COLORS_DATA_SOURCE_ABORTED', cause = undefined) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.name = 'AbortError';
  error.code = code;
  return error;
}

function combineAbortSignals(signals = []) {
  const active = signals.filter(Boolean);
  const controller = new AbortController();
  const listeners = [];

  const abortFrom = (signal) => {
    if (controller.signal.aborted) return;
    const reason = signal?.reason instanceof Error
      ? signal.reason
      : createAbortError(signal?.reason ? String(signal.reason) : 'Data source aborted.');
    controller.abort(reason);
  };

  for (const signal of active) {
    if (signal.aborted) {
      abortFrom(signal);
      break;
    }
    const listener = () => abortFrom(signal);
    signal.addEventListener('abort', listener, { once: true });
    listeners.push([signal, listener]);
  }

  return {
    signal: controller.signal,
    abort: (reason) => {
      if (!controller.signal.aborted) controller.abort(reason);
    },
    cleanup() {
      for (const [signal, listener] of listeners) {
        try { signal.removeEventListener('abort', listener); } catch {}
      }
      listeners.length = 0;
    },
  };
}

async function readBodyLimited(response, maxBytes, abort) {
  const declaredLength = Number(response.headers?.get?.('content-length')) || 0;
  if (declaredLength > maxBytes) {
    const error = new Error(`Response exceeds ${maxBytes} bytes.`);
    error.code = 'COLORS_DATA_SOURCE_RESPONSE_TOO_LARGE';
    abort(error);
    throw error;
  }

  if (!response.body) return Buffer.alloc(0);

  const chunks = [];
  let total = 0;

  // Node's fetch response body and standards-compliant ReadableStreams are
  // async iterable in supported RawNode versions. Fall back to arrayBuffer()
  // for injected fetch implementations that expose no iterator.
  if (typeof response.body[Symbol.asyncIterator] === 'function') {
    for await (const chunk of response.body) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.length;
      if (total > maxBytes) {
        const error = new Error(`Response exceeds ${maxBytes} bytes.`);
        error.code = 'COLORS_DATA_SOURCE_RESPONSE_TOO_LARGE';
        abort(error);
        throw error;
      }
      chunks.push(buffer);
    }
    return Buffer.concat(chunks, total);
  }

  const arrayBuffer = await response.arrayBuffer();
  const body = Buffer.from(arrayBuffer);
  if (body.length > maxBytes) {
    const error = new Error(`Response exceeds ${maxBytes} bytes.`);
    error.code = 'COLORS_DATA_SOURCE_RESPONSE_TOO_LARGE';
    abort(error);
    throw error;
  }
  return body;
}

export class HttpJsonDataSource extends DataSource {
  constructor(options = {}) {
    super(options);
    this.fetch = options.fetch || globalThis.fetch;
    this.url = options.url || null;
    this.timeoutMs = Math.max(1, Number(options.timeoutMs) || 5000);
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 1024 * 1024);
    this.headers = Object.freeze({
      accept: 'application/json',
      ...(options.headers || {}),
    });
    this.requireJsonContentType = options.requireJsonContentType === true;
    this.reviver = typeof options.reviver === 'function' ? options.reviver : undefined;
  }

  async read(context = {}) {
    if (typeof this.fetch !== 'function') {
      const error = new Error('fetch() is unavailable. Provide options.fetch on Node versions without global fetch.');
      error.code = 'COLORS_DATA_SOURCE_FETCH_UNAVAILABLE';
      throw error;
    }

    const url = context.url || this.url;
    if (!url) {
      const error = new TypeError('HttpJsonDataSource requires a URL.');
      error.code = 'COLORS_DATA_SOURCE_URL_REQUIRED';
      throw error;
    }

    throwIfAborted(context.signal);

    const timeoutMs = Math.max(1, Number(context.timeoutMs ?? this.timeoutMs) || this.timeoutMs);
    const maxBytes = Math.max(1, Number(context.maxBytes ?? this.maxBytes) || this.maxBytes);
    const timeoutController = new AbortController();
    const combined = combineAbortSignals([context.signal, timeoutController.signal]);
    const timeout = setTimeout(() => {
      timeoutController.abort(createAbortError(
        `Data source timed out after ${timeoutMs}ms.`,
        'COLORS_DATA_SOURCE_TIMEOUT',
      ));
    }, timeoutMs);
    timeout.unref?.();

    try {
      const fetchOptions = {
        ...(context.fetchOptions || {}),
        method: context.method || context.fetchOptions?.method || 'GET',
        headers: {
          ...this.headers,
          ...(context.headers || {}),
          ...(context.fetchOptions?.headers || {}),
        },
        signal: combined.signal,
      };
      if (context.body !== undefined) fetchOptions.body = context.body;

      const response = await this.fetch(url, fetchOptions);
      if (!response || typeof response.ok !== 'boolean') {
        const error = new TypeError('Injected fetch() returned an invalid response object.');
        error.code = 'COLORS_DATA_SOURCE_INVALID_RESPONSE';
        throw error;
      }
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`);
        error.code = 'COLORS_DATA_SOURCE_HTTP_ERROR';
        error.statusCode = response.status;
        throw error;
      }

      const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
      if ((context.requireJsonContentType ?? this.requireJsonContentType) && !/(?:^|[;/+])json(?:[;+]|$)/.test(contentType)) {
        const error = new Error(`Expected a JSON response but received '${contentType || 'unknown'}'.`);
        error.code = 'COLORS_DATA_SOURCE_CONTENT_TYPE';
        throw error;
      }

      const body = await readBodyLimited(response, maxBytes, combined.abort);
      const text = body.toString(context.encoding || 'utf8');
      let value;
      try {
        value = text ? JSON.parse(text, context.reviver || this.reviver) : null;
      } catch (cause) {
        const error = new SyntaxError(`Invalid JSON response: ${cause?.message || String(cause)}`, { cause });
        error.code = 'COLORS_DATA_SOURCE_INVALID_JSON';
        throw error;
      }

      if (context.includeResponse === true) {
        return {
          value,
          statusCode: response.status,
          headers: Object.fromEntries(response.headers?.entries?.() || []),
          bytes: body.length,
          url: response.url || String(url),
        };
      }

      return value;
    } catch (error) {
      if (combined.signal.aborted) {
        const reason = combined.signal.reason;
        if (reason instanceof Error) throw reason;
        throw createAbortError(reason ? String(reason) : 'Data source aborted.');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      combined.cleanup();
    }
  }
}

export default HttpJsonDataSource;
