'use strict';

import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { notFound, readOnly, badRequest } from '../errors.js';

const FORBIDDEN_HEADER = new Set(['host', 'connection', 'content-length', 'transfer-encoding']);
const SECRET_HEADER = /^(?:authorization|proxy-authorization|cookie|x-api-key)$/i;

function joinBase(baseUrl, key = '') {
  const base = new URL(String(baseUrl));
  if (!['http:', 'https:'].includes(base.protocol)) throw badRequest('HTTP mount baseUrl must use http or https.');
  if (base.username || base.password) throw badRequest('HTTP mount credentials must not be embedded in baseUrl.');
  const clean = normalizeObjectKey(key);
  const basePath = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`;
  const encoded = clean.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  base.pathname = `${basePath}${encoded}`.replace(/\/{2,}/g, '/');
  base.search = '';
  base.hash = '';
  return base.toString();
}

function cleanHeaders(headers = {}) {
  const output = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (value == null) continue;
    const name = String(key).trim().toLowerCase();
    const text = String(value);
    if (!name || FORBIDDEN_HEADER.has(name)) throw badRequest(`HTTP mount header '${name}' is not configurable.`);
    if (/\r|\n/.test(name) || /\r|\n/.test(text)) throw badRequest('HTTP mount headers must not contain CR/LF characters.');
    output[name] = text;
  }
  return output;
}

function redactedHeaders(headers) {
  return Object.fromEntries(Object.entries(headers).map(([key, value]) => [
    key,
    SECRET_HEADER.test(key) ? '[redacted]' : value,
  ]));
}

/**
 * Canonical HTTP read-only driver implementation.
 *
 * Both public class names are exported from this one physical file. This
 * avoids case-fold collisions on default macOS and Windows filesystems.
 */
export class HttpReadonlyDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'http-readonly',
      readOnly: true,
      capabilities: ['read', 'range.read', 'stat', 'exists', 'presign'],
      capabilityDetails: {
        implementation: 'http-readonly',
        consistency: 'origin-defined',
        atomicity: { write: 'unsupported', move: 'unsupported' },
        range: { read: true, serverDependent: true },
        checksum: { etagIsContentHash: false },
      },
    });
    if (!options.baseUrl) throw new Error('[RNFS:HttpReadonlyDriver] baseUrl is required');
    this.baseUrl = String(options.baseUrl);
    this.headers = cleanHeaders(options.headers || {});
    this.presignEnabled = options.presign !== false && options.allowPresign !== false;
    this._ownsHttp = !options.http || typeof options.http.request !== 'function';
    this.http = this._ownsHttp
      ? new HttpClient({ ...(options.http || {}), network: options.network || options.http?.network })
      : options.http;
    joinBase(this.baseUrl, '');
  }

  async read(input = {}) {
    const headers = { ...this.headers };
    if (input.range) headers.range = input.range;
    const { res } = await this.http.request({
      url: joinBase(this.baseUrl, input.key ?? input.path),
      method: 'GET',
      headers,
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [200, 206] },
    });
    return res;
  }

  async stat(input = {}) {
    try {
      const response = await this.http.request({
        url: joinBase(this.baseUrl, input.key ?? input.path),
        method: 'HEAD',
        headers: this.headers,
        signal: input.signal,
        operation: input.operation,
        expect: { ok: [200] },
      });
      const headers = response.headers;
      return {
        type: 'file',
        size: Number(headers['content-length'] || 0),
        contentType: headers['content-type'] || null,
        etag: String(headers.etag || '').replace(/^"|"$/g, '') || null,
        lastModified: headers['last-modified'] || null,
        cacheControl: headers['cache-control'] || null,
      };
    } catch (error) {
      if (error?.status === 404 || error?.details?.statusCode === 404) {
        throw notFound('HTTP object not found', { key: input.key ?? input.path });
      }
      throw error;
    }
  }

  async exists(input = {}) {
    try { await this.stat(input); return true; }
    catch (error) {
      if (error?.code === 'RNFS_NOT_FOUND' || error?.status === 404) return false;
      throw error;
    }
  }

  presign(input = {}) {
    if (!this.presignEnabled) throw readOnly('HTTP mount URL exposure is disabled by policy');
    return {
      url: joinBase(this.baseUrl, input.key ?? input.path),
      headers: { ...this.headers },
      redactedHeaders: redactedHeaders(this.headers),
      method: 'GET',
      expiresAt: null,
    };
  }

  async write() { throw readOnly('HTTP mount is read-only'); }
  async append() { throw readOnly('HTTP mount is read-only'); }
  async remove() { throw readOnly('HTTP mount is read-only'); }
  async mkdir() { throw readOnly('HTTP mount is read-only'); }
  async copy() { throw readOnly('HTTP mount is read-only'); }
  async move() { throw readOnly('HTTP mount is read-only'); }

  async close() {
    if (this._ownsHttp) await this.http.close?.();
    for (const key of Object.keys(this.headers)) this.headers[key] = '[redacted]';
    await super.close();
  }
}

export { HttpReadonlyDriver as HttpReadOnlyDriver };
export default HttpReadonlyDriver;
