'use strict';

import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { parseObjectListXml, escapeXml } from '../utils/xml.js';
import { notFound, readOnly, badRequest } from '../errors.js';

function isoNoMs(date) { return date.toISOString().replace(/\.\d{3}Z$/, 'Z'); }
function addMinutes(date, minutes) { return new Date(date.getTime() + minutes * 60_000); }
function encodePathPart(key) { return normalizeObjectKey(key).split('/').map(encodeURIComponent).join('/'); }
function blockId(uploadId, partNumber) {
  return Buffer.from(`${uploadId}:${String(partNumber).padStart(6, '0')}`, 'utf8').toString('base64');
}
function normalizeEtag(value) { return String(value || '').replace(/^"|"$/g, '') || null; }

export class AzureBlobDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'azure-blob',
      capabilities: [
        'read', 'range.read', 'write', 'remove', 'stat', 'exists', 'list',
        'presign', 'conditional.write', 'multipart.create',
        'multipart.uploadPart', 'multipart.complete', 'multipart.abort',
        'versioning.provider',
      ],
      capabilityDetails: {
        implementation: 'azure-blob-rest',
        consistency: 'provider-defined-strong',
        atomicity: { write: 'single-blob-provider-atomic', move: 'unsupported' },
        range: { read: true, suffix: true },
        cursor: { list: 'marker' },
        checksum: { etagIsContentHash: false },
        conditional: { ifMatch: true, ifNoneMatch: true, versionId: true },
        multipart: { kind: 'azure-uncommitted-blocks', maximumParts: 50_000 },
      },
    });
    if (!options.account || !options.container || !options.accountKey) {
      throw new Error('[RNFS:AzureBlobDriver] account, container, and accountKey are required');
    }
    this.account = String(options.account);
    this.container = String(options.container);
    this.accountKey = String(options.accountKey);
    this.endpoint = String(options.endpoint || `${this.account}.blob.core.windows.net`);
    this.apiVersion = String(options.apiVersion || '2023-11-03');
    this.readOnly = options.readOnly === true;
    this._ownsHttp = !options.http || typeof options.http.request !== 'function';
    this.http = this._ownsHttp
      ? new HttpClient({ ...(options.http || {}), network: options.network || options.http?.network })
      : options.http;
  }

  _path(key = '') {
    const clean = encodePathPart(key);
    return `/${encodeURIComponent(this.container)}${clean ? `/${clean}` : ''}`;
  }

  _sas({ permissions = 'r', key = '', minutes = 15, resource = 'b', extra = {} } = {}) {
    const now = new Date();
    const starts = isoNoMs(addMinutes(now, -5));
    const expires = isoNoMs(addMinutes(now, Math.max(1, minutes)));
    const protocol = 'https';
    const canonicalizedResource = `/blob/${this.account}/${this.container}${key ? `/${normalizeObjectKey(key)}` : ''}`;
    const stringToSign = [
      permissions, starts, expires, canonicalizedResource,
      '', '', protocol, this.apiVersion, resource,
      '', '', '', '', '', '', '',
    ].join('\n');
    const signature = crypto
      .createHmac('sha256', Buffer.from(this.accountKey, 'base64'))
      .update(stringToSign, 'utf8')
      .digest('base64');
    return new URLSearchParams({
      sv: this.apiVersion,
      spr: protocol,
      st: starts,
      se: expires,
      sr: resource,
      sp: permissions,
      sig: signature,
      ...extra,
    });
  }

  presign({ method = 'GET', key = '', expiresIn = 900, permissions = undefined, query = {} } = {}) {
    const normalizedMethod = String(method).toUpperCase();
    const value = permissions || (normalizedMethod === 'PUT' ? 'cw' : normalizedMethod === 'DELETE' ? 'd' : 'r');
    const params = this._sas({
      permissions: value,
      key,
      minutes: Math.ceil(Number(expiresIn || 900) / 60),
      resource: key ? 'b' : 'c',
      extra: query,
    });
    return { url: `https://${this.endpoint}${this._path(key)}?${params.toString()}` };
  }

  async read(input = {}) {
    const { url } = this.presign({ method: 'GET', key: input.key, permissions: 'r' });
    const headers = { 'x-ms-version': this.apiVersion };
    if (input.range) headers.range = input.range;
    if (input.versionId) headers['x-ms-version-id'] = String(input.versionId);
    const { res } = await this.http.request({
      url, method: 'GET', headers, signal: input.signal, operation: input.operation,
      expect: { ok: [200, 206] },
    });
    return res;
  }

  async write(input = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    const { url } = this.presign({ method: 'PUT', key: input.key, permissions: 'cw' });
    const headers = {
      'x-ms-version': this.apiVersion,
      'x-ms-blob-type': 'BlockBlob',
      'content-type': input.contentType || 'application/octet-stream',
    };
    if (Number.isSafeInteger(Number(input.contentLength)) && Number(input.contentLength) >= 0) {
      headers['content-length'] = String(Number(input.contentLength));
    }
    if (input.ifMatch != null) headers['if-match'] = String(input.ifMatch);
    if (input.ifNoneMatch != null) headers['if-none-match'] = String(input.ifNoneMatch);
    const response = await this.http.request({
      url, method: 'PUT', headers, body: input.stream,
      signal: input.signal, operation: input.operation,
      idempotent: input.idempotent === true || input.ifNoneMatch === '*' || input.idempotencyKey != null,
      idempotencyKey: input.idempotencyKey,
      expect: { ok: [201] },
    });
    await drainStream(response.res, 0);
    return {
      ok: 1,
      etag: normalizeEtag(response.headers.etag),
      versionId: response.headers['x-ms-version-id'] || null,
      requestId: response.headers['x-ms-request-id'] || null,
    };
  }

  async remove(input = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    const { url } = this.presign({ method: 'DELETE', key: input.key, permissions: 'd' });
    const headers = { 'x-ms-version': this.apiVersion };
    if (input.ifMatch != null) headers['if-match'] = String(input.ifMatch);
    if (input.versionId) headers['x-ms-version-id'] = String(input.versionId);
    const response = await this.http.request({
      url, method: 'DELETE', headers,
      signal: input.signal, operation: input.operation,
      idempotent: true,
      expect: { ok: [202, 204] },
    });
    await drainStream(response.res, 0);
    return { ok: 1, requestId: response.headers['x-ms-request-id'] || null };
  }

  async stat(input = {}) {
    const { url } = this.presign({ method: 'HEAD', key: input.key, permissions: 'r' });
    const headers = { 'x-ms-version': this.apiVersion };
    if (input.versionId) headers['x-ms-version-id'] = String(input.versionId);
    try {
      const response = await this.http.request({
        url, method: 'HEAD', headers,
        signal: input.signal, operation: input.operation,
        expect: { ok: [200] },
      });
      const values = response.headers;
      return {
        type: 'file',
        size: Number(values['content-length'] || 0),
        contentType: values['content-type'] || null,
        etag: normalizeEtag(values.etag),
        lastModified: values['last-modified'] || null,
        versionId: values['x-ms-version-id'] || null,
        creationTime: values['x-ms-creation-time'] || null,
      };
    } catch (error) {
      if (error?.status === 404 || error?.details?.statusCode === 404) {
        throw notFound('Azure blob not found', { key: input.key });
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
    const limit = Math.max(1, Math.min(5_000, Number(input.limit) || 5_000));
    const query = { restype: 'container', comp: 'list', maxresults: String(limit) };
    if (input.prefix) query.prefix = normalizeObjectKey(input.prefix);
    if (input.delimiter) query.delimiter = input.delimiter;
    if (input.cursor) query.marker = String(input.cursor);
    const params = this._sas({ permissions: 'rl', key: '', resource: 'c', extra: query });
    const url = `https://${this.endpoint}/${encodeURIComponent(this.container)}?${params.toString()}`;
    const { res } = await this.http.request({
      url, method: 'GET', headers: { 'x-ms-version': this.apiVersion },
      signal: input.signal, operation: input.operation,
      expect: { ok: [200] },
    });
    const maxXmlBytes = Number(input.maxXmlBytes) || 2 * 1024 * 1024;
    const xml = (await drainStream(res, maxXmlBytes)).toString('utf8');
    return parseObjectListXml(xml, { maxBytes: maxXmlBytes, maxItems: limit + 1 });
  }

  async createMultipart(input = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    return {
      key: normalizeObjectKey(input.key),
      uploadId: input.uploadId || crypto.randomUUID(),
      driver: 'azure-block-blob',
      resumable: true,
    };
  }

  async uploadPart(input = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    const partNumber = Number(input.partNumber);
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 50_000) {
      throw badRequest('Azure block partNumber must be between 1 and 50000');
    }
    if (!input.uploadId) throw badRequest('Azure multipart uploadId is required');
    const id = blockId(input.uploadId, partNumber);
    const { url } = this.presign({
      method: 'PUT', key: input.key, permissions: 'cw',
      query: { comp: 'block', blockid: id },
    });
    const headers = { 'x-ms-version': this.apiVersion };
    if (Number.isSafeInteger(Number(input.contentLength)) && Number(input.contentLength) >= 0) {
      headers['content-length'] = String(Number(input.contentLength));
    }
    const response = await this.http.request({
      url, method: 'PUT', headers, body: input.stream,
      signal: input.signal, operation: input.operation,
      idempotent: true,
      expect: { ok: [201] },
    });
    await drainStream(response.res, 0);
    return {
      partNumber,
      blockId: id,
      etag: normalizeEtag(response.headers.etag),
      requestId: response.headers['x-ms-request-id'] || null,
    };
  }

  async completeMultipart(input = {}) {
    if (this.readOnly) throw readOnly('Azure Blob mount is read-only');
    if (!Array.isArray(input.parts) || input.parts.length === 0 || input.parts.length > 50_000) {
      throw badRequest('Azure multipart completion requires 1..50000 parts');
    }
    const ordered = input.parts.slice().sort((left, right) => left.partNumber - right.partNumber);
    const seen = new Set();
    for (const part of ordered) {
      if (!Number.isInteger(Number(part.partNumber)) || !part.blockId || seen.has(Number(part.partNumber))) {
        throw badRequest('Azure multipart completion contains an invalid or duplicate part');
      }
      seen.add(Number(part.partNumber));
    }
    const body = `<?xml version="1.0" encoding="utf-8"?><BlockList>${ordered
      .map((part) => `<Latest>${escapeXml(part.blockId)}</Latest>`)
      .join('')}</BlockList>`;
    const { url } = this.presign({
      method: 'PUT', key: input.key, permissions: 'cw', query: { comp: 'blocklist' },
    });
    const response = await this.http.request({
      url,
      method: 'PUT',
      headers: {
        'x-ms-version': this.apiVersion,
        'content-type': 'application/xml',
        'content-length': String(Buffer.byteLength(body)),
      },
      body: Readable.from([body]),
      signal: input.signal,
      operation: input.operation,
      idempotent: true,
      expect: { ok: [201] },
    });
    await drainStream(response.res, 0);
    return {
      ok: 1,
      etag: normalizeEtag(response.headers.etag),
      versionId: response.headers['x-ms-version-id'] || null,
    };
  }

  async abortMultipart() {
    // Azure has no explicit abort for uncommitted blocks. They remain invisible
    // and are garbage-collected by the provider. The result states that exact
    // guarantee rather than pretending a remote delete occurred.
    return {
      ok: 1,
      aborted: false,
      cleanup: 'provider-expiration',
      note: 'Azure uncommitted blocks expire automatically',
    };
  }

  async close() {
    if (this._ownsHttp) await this.http.close?.();
    this.accountKey = '';
    await super.close();
  }
}

export default AzureBlobDriver;
