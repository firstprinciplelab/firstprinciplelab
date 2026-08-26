'use strict';

import crypto from 'node:crypto';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { drainStream } from '../utils/stream.js';
import { parseObjectListXml } from '../utils/xml.js';
import { notFound, readOnly } from '../errors.js';

function pct(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
function gcsDate(date = new Date()) { return date.toISOString().replace(/[:-]|\.\d{3}/g, ''); }
function dateStamp(date = new Date()) { return date.toISOString().slice(0, 10).replace(/-/g, ''); }
function sha256Hex(input) { return crypto.createHash('sha256').update(input).digest('hex'); }
function canonicalQuery(params) {
  const entries = [];
  for (const [key, value] of params.entries()) entries.push([pct(key), pct(value)]);
  entries.sort((left, right) => left[0] === right[0]
    ? left[1].localeCompare(right[1])
    : left[0].localeCompare(right[0]));
  return entries.map(([key, value]) => `${key}=${value}`).join('&');
}
function normalizeEtag(value) { return String(value || '').replace(/^"|"$/g, '') || null; }
function asyncRsaSign(data, privateKey) {
  return new Promise((resolve, reject) => {
    crypto.sign('RSA-SHA256', Buffer.from(data, 'utf8'), privateKey, (error, signature) => {
      if (error) reject(error);
      else resolve(signature.toString('hex'));
    });
  });
}

export class GCSDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'gcs',
      capabilities: [
        'read', 'range.read', 'write', 'remove', 'stat', 'exists', 'list',
        'presign', 'conditional.write', 'versioning.provider',
      ],
      capabilityDetails: {
        implementation: 'google-cloud-storage-xml-api',
        consistency: 'provider-defined-strong',
        atomicity: { write: 'single-object-provider-atomic', move: 'unsupported' },
        range: { read: true, suffix: true },
        cursor: { list: 'marker' },
        checksum: { etagIsContentHash: false },
        conditional: { ifMatch: true, ifNoneMatch: true, generation: true },
      },
    });
    if (!options.bucket || !options.clientEmail || !options.privateKey) {
      throw new Error('[RNFS:GCSDriver] bucket, clientEmail, and privateKey are required');
    }
    this.bucket = String(options.bucket);
    this.clientEmail = String(options.clientEmail);
    this.privateKey = String(options.privateKey).replace(/\\n/g, '\n');
    this.endpoint = String(options.endpoint || 'storage.googleapis.com');
    this.readOnly = options.readOnly === true;
    this._ownsHttp = !options.http || typeof options.http.request !== 'function';
    this.http = this._ownsHttp
      ? new HttpClient({ ...(options.http || {}), network: options.network || options.http?.network })
      : options.http;
  }

  _uri(key = '') {
    const clean = normalizeObjectKey(key);
    return `/${pct(this.bucket)}${clean ? `/${clean.split('/').map(pct).join('/')}` : ''}`;
  }

  _url(uri, query) {
    const serialized = query.toString();
    return `https://${this.endpoint}${uri}${serialized ? `?${serialized}` : ''}`;
  }

  _signingInput({ method = 'GET', key = '', expiresIn = 900, headers = {}, query = {} } = {}) {
    const now = new Date();
    const date = dateStamp(now);
    const timestamp = gcsDate(now);
    const uri = this._uri(key);
    const params = new URLSearchParams(query);
    const scope = `${date}/auto/storage/goog4_request`;
    params.set('X-Goog-Algorithm', 'GOOG4-RSA-SHA256');
    params.set('X-Goog-Credential', `${this.clientEmail}/${scope}`);
    params.set('X-Goog-Date', timestamp);
    params.set('X-Goog-Expires', String(Math.max(1, Math.min(604_800, Number(expiresIn) || 900))));
    params.set('X-Goog-SignedHeaders', 'host');
    const canonicalRequest = [
      String(method).toUpperCase(),
      uri,
      canonicalQuery(params),
      `host:${this.endpoint}\n`,
      'host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');
    const stringToSign = [
      'GOOG4-RSA-SHA256',
      timestamp,
      scope,
      sha256Hex(canonicalRequest),
    ].join('\n');
    return { headers: { ...headers }, params, stringToSign, uri };
  }

  /**
   * Compatibility-preserving synchronous signer. RNFS itself prefers
   * `presignAsync()` so request hot paths use the crypto thread pool.
   */
  presign(options = {}) {
    const input = this._signingInput(options);
    const signature = crypto.createSign('RSA-SHA256')
      .update(input.stringToSign)
      .sign(this.privateKey)
      .toString('hex');
    input.params.set('X-Goog-Signature', signature);
    return { url: this._url(input.uri, input.params), headers: input.headers };
  }

  async presignAsync(options = {}) {
    const input = this._signingInput(options);
    input.params.set('X-Goog-Signature', await asyncRsaSign(input.stringToSign, this.privateKey));
    return { url: this._url(input.uri, input.params), headers: input.headers };
  }

  async read({ key, range = null, signal = undefined, operation = null } = {}) {
    const { url, headers } = await this.presignAsync({ method: 'GET', key });
    if (range) headers.range = range;
    const { res } = await this.http.request({
      url, method: 'GET', headers, signal, operation,
      expect: { ok: [200, 206] },
    });
    return res;
  }

  async write(input = {}) {
    if (this.readOnly) throw readOnly('GCS mount is read-only');
    const headers = { 'content-type': input.contentType || 'application/octet-stream' };
    if (Number.isSafeInteger(Number(input.contentLength)) && Number(input.contentLength) >= 0) {
      headers['content-length'] = String(Number(input.contentLength));
    }
    if (input.ifMatch != null) headers['if-match'] = String(input.ifMatch);
    if (input.ifNoneMatch != null) headers['if-none-match'] = String(input.ifNoneMatch);
    const query = {};
    if (input.ifGenerationMatch != null) query.ifGenerationMatch = String(input.ifGenerationMatch);
    if (input.ifGenerationNotMatch != null) query.ifGenerationNotMatch = String(input.ifGenerationNotMatch);
    const signed = await this.presignAsync({ method: 'PUT', key: input.key, headers, query });
    const { res, headers: responseHeaders } = await this.http.request({
      url: signed.url,
      method: 'PUT',
      headers,
      body: input.stream,
      signal: input.signal,
      operation: input.operation,
      contentLength: input.contentLength,
      idempotent: input.idempotent === true || input.ifNoneMatch === '*' || input.idempotencyKey != null,
      idempotencyKey: input.idempotencyKey,
      expect: { ok: [200, 201] },
    });
    await drainStream(res, 0);
    return {
      ok: 1,
      etag: normalizeEtag(responseHeaders.etag),
      generation: responseHeaders['x-goog-generation'] || null,
      metageneration: responseHeaders['x-goog-metageneration'] || null,
    };
  }

  async remove(input = {}) {
    if (this.readOnly) throw readOnly('GCS mount is read-only');
    const query = {};
    if (input.ifGenerationMatch != null) query.ifGenerationMatch = String(input.ifGenerationMatch);
    const { url, headers } = await this.presignAsync({ method: 'DELETE', key: input.key, query });
    const response = await this.http.request({
      url, method: 'DELETE', headers, signal: input.signal, operation: input.operation,
      idempotent: true,
      expect: { ok: [200, 202, 204] },
    });
    await drainStream(response.res, 0);
    return { ok: 1 };
  }

  async stat(input = {}) {
    const { url, headers } = await this.presignAsync({ method: 'HEAD', key: input.key });
    try {
      const response = await this.http.request({
        url, method: 'HEAD', headers, signal: input.signal, operation: input.operation,
        expect: { ok: [200] },
      });
      const values = response.headers;
      return {
        type: 'file',
        size: Number(values['content-length'] || 0),
        contentType: values['content-type'] || null,
        etag: normalizeEtag(values.etag),
        lastModified: values['last-modified'] || null,
        generation: values['x-goog-generation'] || null,
        metageneration: values['x-goog-metageneration'] || null,
      };
    } catch (error) {
      if (error?.status === 404 || error?.details?.statusCode === 404) {
        throw notFound('GCS object not found', { key: input.key });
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
    const query = { 'max-keys': String(Math.max(1, Math.min(1_000, Number(input.limit) || 1_000))) };
    if (input.prefix) query.prefix = normalizeObjectKey(input.prefix);
    if (input.delimiter) query.delimiter = input.delimiter;
    if (input.cursor) query.marker = String(input.cursor);
    const { url, headers } = await this.presignAsync({ method: 'GET', key: '', query });
    const { res } = await this.http.request({
      url, method: 'GET', headers, signal: input.signal, operation: input.operation,
      expect: { ok: [200] },
    });
    const xml = (await drainStream(res, Number(input.maxXmlBytes) || 2 * 1024 * 1024)).toString('utf8');
    return parseObjectListXml(xml, {
      maxBytes: Number(input.maxXmlBytes) || 2 * 1024 * 1024,
      maxItems: Math.max(1, Math.min(1_001, Number(input.limit) || 1_000)),
    });
  }

  async close() {
    if (this._ownsHttp) await this.http.close?.();
    this.privateKey = '';
    await super.close();
  }
}

export default GCSDriver;
