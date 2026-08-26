'use strict';

import { basename } from 'node:path';
import ConditionalRequestEvaluator from './ConditionalRequestEvaluator.js';
import RangeResponsePlanner from './RangeResponsePlanner.js';
import DownloadAuthorization from './DownloadAuthorization.js';
import { safeFilename } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class DownloadService {
  constructor(options = {}) {
    this.engineResolver = options.engineResolver || (() => options.engine || null);
    this.conditionals = options.conditionals || new ConditionalRequestEvaluator();
    this.ranges = options.ranges || new RangeResponsePlanner(options);
    this.authorization = options.authorization || new DownloadAuthorization(options);
    this.events = options.events || null;
  }

  async prepare(uri, request = {}, options = {}) {
    const engine = this.engineResolver();
    if (!engine) throw new StorageStudioConfigurationError('RNFS engine is required for downloads.');
    const stat = await engine.stat(uri, { signal: options.signal }, options.context || {});
    const metadata = await engine.getMetadata?.(uri, { signal: options.signal }, options.context || {}).catch?.(() => null) || stat?.metadata || null;
    await this.authorization.authorize(uri, { ...options, metadata });
    const conditional = this.conditionals.evaluate(request, { ...stat, ...metadata, ...(metadata?.customMeta || {}) });
    const baseHeaders = this.headers(uri, stat, metadata, options);
    if (!conditional.allowed) return { ok: true, status: conditional.status, headers: baseHeaders, stream: null, metadata, stat, conditional };
    const range = this.ranges.plan(request.headers?.range || request.headers?.Range, Number(stat?.size ?? metadata?.size ?? 0));
    const readOptions = { signal: options.signal };
    if (range.partial) readOptions.range = `bytes=${range.start}-${range.end}`;
    const stream = String(request.method || 'GET').toUpperCase() === 'HEAD' ? null : await engine.read(uri, readOptions, options.context || {});
    const headers = { ...baseHeaders, 'content-length': String(range.length) };
    if (range.partial) headers['content-range'] = range.contentRange;
    await this.events?.dispatch?.('storage:download:started', { uri, range: range.partial ? { start: range.start, end: range.end } : null, bytes: range.length, tenantId: options.tenantId || null }).catch?.(() => {});
    return { ok: true, status: range.status, headers, stream, metadata, stat, range, conditional };
  }

  headers(uri, stat = {}, metadata = {}, options = {}) {
    const contentType = options.contentType || metadata?.contentType || metadata?.customMeta?.contentType || stat?.contentType || 'application/octet-stream';
    const filename = safeFilename(options.filename || metadata?.customMeta?.filename || metadata?.filename || basename(String(uri).split('?')[0]));
    const disposition = options.inline === true ? 'inline' : (options.disposition || (String(contentType).startsWith('image/') || String(contentType).startsWith('video/') ? 'inline' : 'attachment'));
    const headers = {
      'content-type': contentType,
      'content-disposition': `${disposition}; filename="${filename.replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'accept-ranges': 'bytes',
      'cache-control': options.cacheControl || (metadata?.visibility === 'public' ? 'public, max-age=3600' : 'private, no-store'),
      'x-content-type-options': 'nosniff',
    };
    const etag = metadata?.etag || stat?.etag || metadata?.sha256 || metadata?.checksum || stat?.sha256 || stat?.checksum || metadata?.hashes?.sha256 || metadata?.customMeta?.sha256;
    if (etag) headers.etag = String(etag).startsWith('"') ? String(etag) : `"${etag}"`;
    const modified = metadata?.updatedAt || stat?.updatedAt || stat?.mtime || stat?.lastModified;
    if (modified && Number.isFinite(new Date(modified).getTime())) headers['last-modified'] = new Date(modified).toUTCString();
    return headers;
  }
}

export default DownloadService;
