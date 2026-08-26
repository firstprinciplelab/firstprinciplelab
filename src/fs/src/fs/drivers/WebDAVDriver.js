'use strict';

import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey, normalizeVfsPath } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { assertSafeXml, blocks, textBetween } from '../utils/xml.js';
import { notFound, readOnly, badRequest, tooLarge } from '../errors.js';

function joinBase(baseUrl, objectPath = '') {
  const base = new URL(String(baseUrl));
  if (base.username || base.password) {
    throw badRequest('WebDAV credentials must be configured separately from baseUrl.');
  }
  const clean = normalizeObjectKey(objectPath);
  const basePath = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`;
  const encoded = clean.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  base.pathname = `${basePath}${encoded}`.replace(/\/{2,}/g, '/');
  base.search = '';
  base.hash = '';
  return base.toString();
}
function basicAuth(username, password) {
  if (!username) return null;
  return `Basic ${Buffer.from(`${username}:${password || ''}`, 'utf8').toString('base64')}`;
}
function propfindBody() {
  return '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop>' +
    '<d:getcontentlength/><d:getcontenttype/><d:getetag/><d:getlastmodified/>' +
    '<d:resourcetype/></d:prop></d:propfind>';
}
function safeDecode(value) {
  try { return decodeURIComponent(value); }
  catch { throw badRequest('WebDAV response contains a malformed encoded href.'); }
}
function parseMultiStatus(xml, basePath = '/', options = {}) {
  assertSafeXml(xml, options);
  const output = [];
  const maximum = Math.max(1, Number(options.maxItems) || 10_000);
  for (const block of blocks(xml, 'd:response').concat(blocks(xml, 'response'))) {
    if (output.length >= maximum) throw tooLarge('WebDAV multistatus exceeds the configured item limit.', { maximum });
    const href = textBetween(block, 'd:href') || textBetween(block, 'href');
    if (!href) continue;
    const isDirectory = /<(?:d:)?collection\s*\/?\s*>/i.test(block);
    const decoded = safeDecode(href).replace(/\/+$/, '');
    output.push({
      href,
      path: normalizeVfsPath(decoded || basePath),
      name: decoded.split('/').filter(Boolean).pop() || '/',
      type: isDirectory ? 'dir' : 'file',
      size: Number(textBetween(block, 'd:getcontentlength') || textBetween(block, 'getcontentlength') || 0),
      contentType: textBetween(block, 'd:getcontenttype') || textBetween(block, 'getcontenttype') || null,
      etag: (textBetween(block, 'd:getetag') || textBetween(block, 'getetag') || '').replace(/^"|"$/g, '') || null,
      lastModified: textBetween(block, 'd:getlastmodified') || textBetween(block, 'getlastmodified') || null,
    });
  }
  return output;
}

export class WebDAVDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'webdav',
      capabilities: [
        'read', 'range.read', 'write', 'remove', 'mkdir', 'stat', 'exists',
        'list', 'copy', 'move', 'conditional.write',
      ],
      capabilityDetails: {
        implementation: 'webdav-rfc4918',
        consistency: 'server-defined',
        atomicity: {
          write: 'server-defined',
          copy: 'server-defined',
          move: 'server-defined-same-server-only',
        },
        range: { read: true, serverDependent: true },
        cursor: { list: false },
        conditional: { ifMatch: true, ifNoneMatch: true },
      },
    });
    if (!options.baseUrl) throw new Error('[RNFS:WebDAVDriver] baseUrl is required');
    this.baseUrl = String(options.baseUrl);
    this.auth = {
      username: options.auth?.username ?? options.username ?? null,
      password: options.auth?.password ?? options.password ?? null,
    };
    this.readOnly = options.readOnly === true;
    this.maxXmlBytes = Math.max(1_024, Number(options.maxXmlBytes) || 2 * 1024 * 1024);
    this.maxListItems = Math.max(1, Number(options.maxListItems) || 10_000);
    this._ownsHttp = !options.http || typeof options.http.request !== 'function';
    this.http = this._ownsHttp
      ? new HttpClient({ ...(options.http || {}), network: options.network || options.http?.network })
      : options.http;
    // Validate once at construction so malformed/userinfo URLs fail before use.
    joinBase(this.baseUrl, '');
  }

  _headers(extra = {}) {
    const headers = { ...extra };
    const authorization = basicAuth(this.auth.username, this.auth.password);
    if (authorization) headers.authorization = authorization;
    return headers;
  }

  async read(input = {}) {
    const headers = this._headers();
    if (input.range) headers.range = input.range;
    const { res } = await this.http.request({
      url: joinBase(this.baseUrl, input.path),
      method: 'GET',
      headers,
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [200, 206] },
    });
    return res;
  }

  async write(input = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const headers = this._headers({ 'content-type': input.contentType || 'application/octet-stream' });
    if (Number.isSafeInteger(Number(input.contentLength)) && Number(input.contentLength) >= 0) {
      headers['content-length'] = String(Number(input.contentLength));
    }
    if (input.ifMatch != null) headers['if-match'] = String(input.ifMatch);
    if (input.ifNoneMatch != null) headers['if-none-match'] = String(input.ifNoneMatch);
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.path),
      method: 'PUT',
      headers,
      body: input.stream,
      signal: input.signal,
      operation: input.operation,
      idempotent: input.idempotent === true || input.ifNoneMatch === '*' || input.idempotencyKey != null,
      idempotencyKey: input.idempotencyKey,
      expect: { ok: [200, 201, 204] },
    });
    await drainStream(response.res, 0);
    return {
      ok: 1,
      etag: String(response.headers.etag || '').replace(/^"|"$/g, '') || null,
    };
  }

  async remove(input = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const headers = this._headers();
    if (input.ifMatch != null) headers['if-match'] = String(input.ifMatch);
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.path),
      method: 'DELETE',
      headers,
      signal: input.signal,
      operation: input.operation,
      idempotent: true,
      expect: { ok: [200, 202, 204, 404] },
    });
    await drainStream(response.res, 0);
    return { ok: 1 };
  }

  async mkdir(input = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.path),
      method: 'MKCOL',
      headers: this._headers(),
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [200, 201, 204, 405] },
    });
    await drainStream(response.res, 0);
    return { ok: 1 };
  }

  async stat(input = {}) {
    const body = propfindBody();
    try {
      const response = await this.http.request({
        url: joinBase(this.baseUrl, input.path),
        method: 'PROPFIND',
        headers: this._headers({
          depth: '0',
          'content-type': 'application/xml',
          'content-length': String(Buffer.byteLength(body)),
        }),
        body: Readable.from([body]),
        signal: input.signal,
        operation: input.operation,
        expect: { ok: [207] },
      });
      const xml = (await drainStream(response.res, this.maxXmlBytes)).toString('utf8');
      const first = parseMultiStatus(xml, input.path, {
        maxBytes: this.maxXmlBytes,
        maxItems: 2,
      })[0];
      if (!first) throw notFound('WebDAV path not found', { path: input.path });
      return first;
    } catch (error) {
      if (error?.status === 404 || error?.details?.statusCode === 404) {
        throw notFound('WebDAV path not found', { path: input.path });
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

  async list(input = {}) {
    const limit = Math.max(1, Math.min(this.maxListItems, Number(input.limit) || this.maxListItems));
    const body = propfindBody();
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.path || '/'),
      method: 'PROPFIND',
      headers: this._headers({
        depth: '1',
        'content-type': 'application/xml',
        'content-length': String(Buffer.byteLength(body)),
      }),
      body: Readable.from([body]),
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [207] },
    });
    const xml = (await drainStream(response.res, this.maxXmlBytes)).toString('utf8');
    const base = normalizeVfsPath(input.path || '/').replace(/\/+$/, '');
    const parsed = parseMultiStatus(xml, input.path || '/', {
      maxBytes: this.maxXmlBytes,
      maxItems: limit + 2,
    }).filter((item, index) => index !== 0 && item.path.replace(/\/+$/, '') !== base);
    return {
      items: parsed.slice(0, limit),
      nextCursor: null,
      truncated: parsed.length > limit,
    };
  }

  async copy(input = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.srcPath),
      method: 'COPY',
      headers: this._headers({
        destination: joinBase(this.baseUrl, input.dstPath),
        overwrite: input.overwrite === false ? 'F' : 'T',
      }),
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [200, 201, 204] },
    });
    await drainStream(response.res, 0);
    return { ok: 1, atomic: false, semantics: 'server-defined' };
  }

  async move(input = {}) {
    if (this.readOnly) throw readOnly('WebDAV mount is read-only');
    const response = await this.http.request({
      url: joinBase(this.baseUrl, input.srcPath),
      method: 'MOVE',
      headers: this._headers({
        destination: joinBase(this.baseUrl, input.dstPath),
        overwrite: input.overwrite === false ? 'F' : 'T',
      }),
      signal: input.signal,
      operation: input.operation,
      expect: { ok: [200, 201, 204] },
    });
    await drainStream(response.res, 0);
    return { ok: 1, atomic: null, semantics: 'server-defined-same-server' };
  }

  async close() {
    if (this._ownsHttp) await this.http.close?.();
    this.auth.password = null;
    await super.close();
  }
}

export default WebDAVDriver;
