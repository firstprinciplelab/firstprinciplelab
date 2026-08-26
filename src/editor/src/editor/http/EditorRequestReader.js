'use strict';

import {
  EditorInputError,
  EditorPayloadTooLargeError,
  EditorUnsupportedMediaError,
} from '../core/EditorError.js';
import { assertBytes, utf8Bytes } from '../core/Limits.js';

function header(req, name) {
  if (typeof req?.header === 'function') return req.header(name);
  return req?.headers?.[String(name).toLowerCase()] ?? req?.headers?.[name];
}

export class EditorRequestReader {
  constructor(options = {}) {
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 2 * 1024 * 1024);
    this.requireJson = options.requireJson !== false;
  }

  async json(req, options = {}) {
    const maxBytes = Math.max(1, Number(options.maxBytes) || this.maxBytes);
    const method = String(req?.method || '').toUpperCase();
    const contentType = String(header(req, 'content-type') || '').toLowerCase();

    if (this.requireJson && !['GET', 'HEAD', 'OPTIONS'].includes(method) && contentType && !contentType.includes('application/json') && !contentType.includes('+json')) {
      throw new EditorUnsupportedMediaError('Editor endpoints require a JSON request body.');
    }

    if (req?.body && typeof req.body === 'object') {
      assertBytes(req.body, maxBytes, 'editor request body');
      return req.body;
    }
    if (typeof req?.json === 'function') {
      const value = await req.json({ limit: maxBytes, signal: options.signal });
      assertBytes(value, maxBytes, 'editor request body');
      return value || {};
    }

    const chunks = [];
    let bytes = 0;
    for await (const chunk of req || []) {
      if (options.signal?.aborted) throw options.signal.reason || new Error('Editor request aborted.');
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      bytes += buffer.length;
      if (bytes > maxBytes) {
        throw new EditorPayloadTooLargeError('Editor request body exceeds the configured size limit.', {
          details: { bytes, maxBytes },
        });
      }
      chunks.push(buffer);
    }

    if (!chunks.length) return {};
    const text = Buffer.concat(chunks, bytes).toString('utf8').trim();
    if (!text) return {};
    if (utf8Bytes(text) > maxBytes) throw new EditorPayloadTooLargeError('Editor request body exceeds the configured size limit.');

    try {
      return JSON.parse(text);
    } catch (error) {
      throw new EditorInputError('Editor request body contains invalid JSON.', {
        code: 'EDITOR_JSON_INVALID',
        cause: error,
      });
    }
  }
}

export function requestHeader(req, name) {
  return header(req, name);
}
