'use strict';

import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { HttpClient } from '../http/HttpClient.js';
import { normalizeObjectKey } from '../utils/path.js';
import { drainStream, readStreamBuffer } from '../utils/stream.js';
import { assertSafeXml, parseObjectListXml, textBetween, escapeXml } from '../utils/xml.js';
import { notFound, RNFSError, readOnly, badRequest } from '../errors.js';

const SERVICE = 's3';
const EMPTY_SHA256 = crypto.createHash('sha256').update('').digest('hex');

function amzDate(date = new Date()) { return date.toISOString().replace(/[:-]|\.\d{3}/g, ''); }
function dateStamp(date = new Date()) { return date.toISOString().slice(0, 10).replace(/-/g, ''); }
function hmac(key, data, encoding) { return crypto.createHmac('sha256', key).update(data).digest(encoding); }
function sha256Hex(data) { return crypto.createHash('sha256').update(data).digest('hex'); }
function signingKey(secretAccessKey, date, region) {
  const dateKey = hmac(Buffer.from(`AWS4${secretAccessKey}`), date);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, SERVICE);
  return hmac(serviceKey, 'aws4_request');
}
function pct(value) { return encodeURIComponent(String(value)).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`); }
function canonicalQuery(params) {
  const entries = [];
  for (const [key, value] of params.entries()) entries.push([pct(key), pct(value)]);
  entries.sort((left, right) => left[0] === right[0] ? left[1].localeCompare(right[1]) : left[0].localeCompare(right[0]));
  return entries.map(([key, value]) => `${key}=${value}`).join('&');
}
function canonicalHeaders(headers) {
  const pairs = Object.entries(headers)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [key.toLowerCase(), String(value).trim().replace(/\s+/g, ' ')])
    .sort((left, right) => left[0].localeCompare(right[0]));
  return {
    canonical: pairs.map(([key, value]) => `${key}:${value}\n`).join(''),
    signed: pairs.map(([key]) => key).join(';'),
  };
}
function xmlCompleteMultipart(parts) {
  const body = ['<CompleteMultipartUpload>'];
  for (const part of parts.slice().sort((left, right) => Number(left.partNumber) - Number(right.partNumber))) {
    body.push(`<Part><PartNumber>${Number(part.partNumber)}</PartNumber><ETag>${escapeXml(part.etag || part.ETag)}</ETag></Part>`);
  }
  body.push('</CompleteMultipartUpload>');
  return body.join('');
}
function assertS3XmlSuccess(xml, operation) {
  assertSafeXml(xml, { maxBytes: 2 * 1024 * 1024 });
  if (!/<Error(?:\s|>)/i.test(xml)) return;
  const code = textBetween(xml, 'Code') || 'S3Error';
  const message = textBetween(xml, 'Message') || `S3 ${operation} failed`;
  throw new RNFSError(message, {
    code: `RNFS_S3_${String(code).replace(/[^a-z0-9]+/gi, '_').toUpperCase()}`,
    status: 502,
    details: { providerCode: code, operation },
  });
}

export class S3Driver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'S3Driver',
      capabilities: [
        'read', 'range.read', 'write', 'remove', 'stat', 'exists', 'list',
        'presign', 'multipart', 'copy', 'copy.serverSide', 'conditional.read',
        'conditional.write', 'metadata.native', 'checksum',
      ],
      capabilityDetails: {
        read: { consistency: 'strong-per-key', atomicity: 'object-version' },
        'range.read': { range: 'single-byte-range' },
        write: { consistency: 'strong-per-key', atomicity: 'whole-object' },
        copy: { implementation: 'native', atomicity: 'destination-object-only' },
        move: { supported: false },
        list: { cursor: 'opaque-continuation-token', consistency: 'provider-defined' },
        multipart: { atomicity: 'visible-on-complete', notes: 'Parts remain provider-owned until complete or abort.' },
        checksum: { checksum: 'provider headers; ETag is not universally a content hash' },
      },
    });
    const credentials = options.credentials || options;
    if (!options.bucket || !options.region || !credentials.accessKeyId || !credentials.secretAccessKey) {
      throw new Error('[RNFS:S3Driver] bucket, region, accessKeyId, and secretAccessKey are required');
    }
    this.bucket = options.bucket;
    this.region = options.region;
    const endpointRaw = String(options.endpoint || `s3.${this.region}.amazonaws.com`).trim();
    const protocolMatch = /^(https?):\/\//i.exec(endpointRaw);
    this.protocol = (options.protocol || (protocolMatch ? protocolMatch[1] : (options.secure === false ? 'http' : 'https'))).replace(/:$/, '');
    this.endpoint = endpointRaw.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    this.forcePathStyle = options.forcePathStyle === true;
    this.accessKeyId = credentials.accessKeyId;
    this.secretAccessKey = credentials.secretAccessKey;
    this.sessionToken = credentials.sessionToken || null;
    this.readOnly = options.readOnly === true;
    this.requireContentLength = options.requireContentLength === true;
    this._ownsHttp = !options.http || typeof options.http.request !== 'function';
    this.http = this._ownsHttp ? new HttpClient({
      ...(options.httpOptions || (options.http && typeof options.http === 'object' ? options.http : {}) || {}),
      networkPolicy: options.networkPolicy || options.network || options.httpOptions?.networkPolicy || options.http?.networkPolicy,
      network: options.network || options.httpOptions?.network || options.http?.network,
    }) : options.http;
  }

  _hostAndUri(key = '') {
    const clean = normalizeObjectKey(key);
    if (this.forcePathStyle) {
      return { host: this.endpoint, uri: `/${pct(this.bucket)}${clean ? `/${clean.split('/').map(pct).join('/')}` : ''}` };
    }
    return { host: `${this.bucket}.${this.endpoint}`, uri: clean ? `/${clean.split('/').map(pct).join('/')}` : '/' };
  }

  _url(host, uri, query = new URLSearchParams()) {
    const string = query.toString();
    return `${this.protocol}://${host}${uri}${string ? `?${string}` : ''}`;
  }

  _signedHeaders(method, uri, query, headers = {}, payloadHash = 'UNSIGNED-PAYLOAD') {
    const now = new Date();
    const amz = amzDate(now);
    const date = dateStamp(now);
    const signedHeaders = { ...headers, 'x-amz-date': amz, 'x-amz-content-sha256': payloadHash };
    if (this.sessionToken) signedHeaders['x-amz-security-token'] = this.sessionToken;
    const normalized = canonicalHeaders(signedHeaders);
    const canonicalRequest = [method, uri, canonicalQuery(query), normalized.canonical, normalized.signed, payloadHash].join('\n');
    const scope = `${date}/${this.region}/${SERVICE}/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amz, scope, sha256Hex(canonicalRequest)].join('\n');
    const signature = hmac(signingKey(this.secretAccessKey, date, this.region), stringToSign, 'hex');
    signedHeaders.authorization = `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${scope}, SignedHeaders=${normalized.signed}, Signature=${signature}`;
    return signedHeaders;
  }

  presign({ method = 'GET', key = '', expiresIn = 900, headers = {}, query = {} } = {}) {
    const { host, uri } = this._hostAndUri(key);
    const now = new Date();
    const date = dateStamp(now);
    const amz = amzDate(now);
    const params = new URLSearchParams(query);
    const scope = `${date}/${this.region}/${SERVICE}/aws4_request`;
    params.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256');
    params.set('X-Amz-Credential', `${this.accessKeyId}/${scope}`);
    params.set('X-Amz-Date', amz);
    params.set('X-Amz-Expires', String(Math.max(1, Math.min(604800, Number(expiresIn) || 900))));
    params.set('X-Amz-SignedHeaders', 'host');
    if (this.sessionToken) params.set('X-Amz-Security-Token', this.sessionToken);
    const canonicalRequest = [method, uri, canonicalQuery(params), `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const stringToSign = ['AWS4-HMAC-SHA256', amz, scope, sha256Hex(canonicalRequest)].join('\n');
    params.set('X-Amz-Signature', hmac(signingKey(this.secretAccessKey, date, this.region), stringToSign, 'hex'));
    return { url: this._url(host, uri, params), headers };
  }

  async read(input = {}) {
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams();
    const headers = { host };
    if (input.range) headers.range = input.range;
    if (input.ifMatch) headers['if-match'] = input.ifMatch;
    if (input.ifNoneMatch) headers['if-none-match'] = input.ifNoneMatch;
    const signed = this._signedHeaders('GET', uri, query, headers);
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'GET', headers: signed,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      expect: { ok: [200, 206] },
    });
    return res;
  }

  async write(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    if (this.requireContentLength && !Number.isFinite(Number(input.contentLength))) {
      throw badRequest('S3 single-object write requires contentLength on this mount; use multipart for unknown-length streams', {
        code: 'RNFS_CONTENT_LENGTH_REQUIRED',
      });
    }
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams();
    const headers = { host, 'content-type': input.contentType || 'application/octet-stream' };
    if (Number.isFinite(Number(input.contentLength))) headers['content-length'] = String(Number(input.contentLength));
    if (input.ifMatch) headers['if-match'] = input.ifMatch;
    if (input.ifNoneMatch) headers['if-none-match'] = input.ifNoneMatch;
    for (const [key, value] of Object.entries(input.metadata || {})) {
      if (value != null && /^[a-z0-9_-]+$/i.test(key)) headers[`x-amz-meta-${key.toLowerCase()}`] = String(value).slice(0, 2048);
    }
    const signed = this._signedHeaders('PUT', uri, query, headers);
    const { res, headers: responseHeaders } = await this.http.request({
      url: this._url(host, uri, query), method: 'PUT', headers: signed, body: input.stream,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotencyKey: input.idempotencyKey, idempotent: Boolean(input.ifNoneMatch || input.ifMatch),
      expect: { ok: [200, 201] },
    });
    await drainStream(res, 0, { signal: input.signal });
    return {
      ok: 1,
      etag: String(responseHeaders.etag || '').replace(/^"|"$/g, '') || null,
      versionId: responseHeaders['x-amz-version-id'] || null,
    };
  }

  async remove(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams();
    const base = { host };
    if (input.ifMatch) base['if-match'] = input.ifMatch;
    const headers = this._signedHeaders('DELETE', uri, query, base);
    const { res, headers: responseHeaders } = await this.http.request({
      url: this._url(host, uri, query), method: 'DELETE', headers,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotent: true, expect: { ok: [200, 202, 204] },
    });
    await drainStream(res, 0, { signal: input.signal });
    return { ok: 1, versionId: responseHeaders['x-amz-version-id'] || null };
  }

  async stat(input = {}) {
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams();
    const base = { host };
    if (input.ifMatch) base['if-match'] = input.ifMatch;
    if (input.ifNoneMatch) base['if-none-match'] = input.ifNoneMatch;
    const headers = this._signedHeaders('HEAD', uri, query, base);
    try {
      const { headers: responseHeaders } = await this.http.request({
        url: this._url(host, uri, query), method: 'HEAD', headers,
        signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
        expect: { ok: [200, 304] },
      });
      return {
        type: 'file',
        size: Number(responseHeaders['content-length'] || 0),
        contentType: responseHeaders['content-type'] || null,
        etag: String(responseHeaders.etag || '').replace(/^"|"$/g, '') || null,
        versionId: responseHeaders['x-amz-version-id'] || null,
        lastModified: responseHeaders['last-modified'] || null,
        metadata: Object.fromEntries(Object.entries(responseHeaders).filter(([key]) => key.startsWith('x-amz-meta-')).map(([key, value]) => [key.slice(11), value])),
      };
    } catch (error) {
      if (error?.status === 404 || error?.details?.statusCode === 404) throw notFound('S3 object not found', { key: input.key });
      throw error;
    }
  }

  async exists(input = {}) {
    try { await this.stat(input); return true; }
    catch (error) { if (error?.code === 'RNFS_NOT_FOUND' || error?.status === 404) return false; throw error; }
  }

  async list(input = {}) {
    const { host, uri } = this._hostAndUri('');
    const query = new URLSearchParams();
    query.set('list-type', '2');
    if (input.prefix) query.set('prefix', normalizeObjectKey(input.prefix));
    if (input.delimiter !== null && input.delimiter !== undefined) query.set('delimiter', input.delimiter || '/');
    query.set('max-keys', String(Math.max(1, Math.min(1000, Number(input.limit) || 1000))));
    if (input.cursor) query.set('continuation-token', String(input.cursor));
    const headers = this._signedHeaders('GET', uri, query, { host });
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'GET', headers,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      expect: { ok: [200] },
    });
    const xml = (await readStreamBuffer(res, 2 * 1024 * 1024, { signal: input.signal })).toString('utf8');
    assertS3XmlSuccess(xml, 'list');
    return parseObjectListXml(xml, {
      maxBytes: 2 * 1024 * 1024,
      maxItems: Math.max(1, Math.min(1_001, Number(input.limit) || 1_000)),
    });
  }

  async copy(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(input.dstKey);
    const query = new URLSearchParams();
    const source = `/${this.bucket}/${normalizeObjectKey(input.srcKey).split('/').map(pct).join('/')}`;
    const base = { host, 'x-amz-copy-source': source };
    if (input.contentType) base['content-type'] = input.contentType;
    if (input.ifMatch) base['x-amz-copy-source-if-match'] = input.ifMatch;
    if (input.ifNoneMatch) base['if-none-match'] = input.ifNoneMatch;
    const headers = this._signedHeaders('PUT', uri, query, base);
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'PUT', headers,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotent: Boolean(input.ifNoneMatch), expect: { ok: [200] },
    });
    const xml = (await readStreamBuffer(res, 1024 * 1024, { signal: input.signal })).toString('utf8');
    assertS3XmlSuccess(xml, 'copy');
    return { ok: 1, etag: textBetween(xml, 'ETag').replace(/^"|"$/g, '') || null };
  }

  async createMultipart(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams([['uploads', '']]);
    const headers = this._signedHeaders('POST', uri, query, { host, 'content-type': input.contentType || 'application/octet-stream' }, EMPTY_SHA256);
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'POST', headers,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotencyKey: input.idempotencyKey, expect: { ok: [200] },
    });
    const xml = (await readStreamBuffer(res, 1024 * 1024, { signal: input.signal })).toString('utf8');
    assertS3XmlSuccess(xml, 'create-multipart');
    const uploadId = textBetween(xml, 'UploadId');
    if (!uploadId) throw new RNFSError('S3 did not return UploadId', { code: 'RNFS_S3_MULTIPART' });
    return { uploadId, key: normalizeObjectKey(input.key) };
  }

  async uploadPart(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const partNumber = Number(input.partNumber);
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10_000) throw badRequest('S3 partNumber must be between 1 and 10000');
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams([['partNumber', String(partNumber)], ['uploadId', String(input.uploadId)]]);
    const base = { host };
    if (Number.isFinite(Number(input.contentLength))) base['content-length'] = String(Number(input.contentLength));
    const headers = this._signedHeaders('PUT', uri, query, base);
    const { res, headers: responseHeaders } = await this.http.request({
      url: this._url(host, uri, query), method: 'PUT', headers, body: input.stream,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      expect: { ok: [200] },
    });
    await drainStream(res, 0, { signal: input.signal });
    return { partNumber, etag: String(responseHeaders.etag || '').replace(/^"|"$/g, '') };
  }

  async completeMultipart(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    if (!Array.isArray(input.parts) || input.parts.length === 0 || input.parts.length > 10_000) {
      throw badRequest('S3 completeMultipart requires 1..10000 parts');
    }
    const seen = new Set();
    for (const part of input.parts) {
      const number = Number(part?.partNumber);
      if (!Number.isInteger(number) || number < 1 || number > 10_000 || !part?.etag || seen.has(number)) {
        throw badRequest('S3 completeMultipart contains an invalid or duplicate part');
      }
      seen.add(number);
    }
    const body = xmlCompleteMultipart(input.parts);
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams([['uploadId', String(input.uploadId)]]);
    const headers = this._signedHeaders('POST', uri, query, { host, 'content-type': 'application/xml', 'content-length': Buffer.byteLength(body) }, sha256Hex(body));
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'POST', headers, body: Readable.from([body]),
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotencyKey: input.idempotencyKey, expect: { ok: [200] },
    });
    const xml = (await readStreamBuffer(res, 1024 * 1024, { signal: input.signal })).toString('utf8');
    assertS3XmlSuccess(xml, 'complete-multipart');
    return { ok: 1, etag: textBetween(xml, 'ETag').replace(/^"|"$/g, '') || null };
  }

  async abortMultipart(input = {}) {
    if (this.readOnly) throw readOnly('S3 mount is read-only');
    const { host, uri } = this._hostAndUri(input.key);
    const query = new URLSearchParams([['uploadId', String(input.uploadId)]]);
    const headers = this._signedHeaders('DELETE', uri, query, { host });
    const { res } = await this.http.request({
      url: this._url(host, uri, query), method: 'DELETE', headers,
      signal: input.signal, timeoutMs: input.timeoutMs, operation: input.operation,
      idempotent: true, expect: { ok: [200, 202, 204] },
    });
    await drainStream(res, 0, { signal: input.signal });
    return { ok: 1 };
  }

  async close() {
    if (this._ownsHttp) await this.http.close?.();
    await super.close();
  }
}

export default S3Driver;
