'use strict';

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import mime from '../mime/index.js';
import { negotiateToken } from '../http/negotiation.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../errors/index.js';

const O_NOFOLLOW = fs.constants.O_NOFOLLOW || 0;

export class FileResponder {
  constructor(options = {}) {
    this.root = options.root ? path.resolve(options.root) : null;
    this.followSymlinks = options.followSymlinks === true;
    this.dotfiles = options.dotfiles || 'ignore'; // ignore | deny | allow
    this.precompressed = options.precompressed === true;
    this.cache = options.cache instanceof FileMetadataCache
      ? options.cache
      : new FileMetadataCache(options.metadataCache || {});
  }

  async send(req, res, filePath, options = {}) {
    const resolved = await this.resolve(filePath, options);
    const selected = await this.selectRepresentation(req, resolved, options);
    const opened = await this.open(selected.path, options);

    try {
      return await this.respond(req, res, {
        ...selected,
        handle: opened.handle,
        stat: opened.stat,
        originalPath: resolved,
      }, options);
    } catch (error) {
      try { await opened.handle.close(); } catch {}
      throw error;
    }
  }

  async resolve(filePath, options = {}) {
    const raw = String(filePath || '');
    if (!raw || raw.includes('\0')) throw new BadRequestError('Invalid file path', { code: 'HTTP_INVALID_FILE_PATH' });

    const root = options.root ? path.resolve(options.root) : this.root;
    let absolute;
    if (path.isAbsolute(raw)) {
      if (root && options.allowAbsolute !== true) {
        // Absolute paths are accepted only when they remain inside the configured root.
        absolute = path.resolve(raw);
      } else {
        absolute = path.resolve(raw);
      }
    } else if (root) {
      absolute = path.resolve(root, raw);
    } else {
      absolute = path.resolve(raw);
    }

    if (root && !isInside(absolute, root)) {
      throw new ForbiddenError('File path escapes configured root', { code: 'HTTP_FILE_OUTSIDE_ROOT' });
    }

    const relative = root ? path.relative(root, absolute) : path.basename(absolute);
    if (this.dotfiles !== 'allow' && containsDotfile(relative)) {
      if (this.dotfiles === 'deny') throw new ForbiddenError('Dotfiles are not allowed', { code: 'HTTP_DOTFILE_DENIED' });
      throw new NotFoundError('File not found', { code: 'HTTP_FILE_NOT_FOUND' });
    }

    if (root && !this.followSymlinks && options.followSymlinks !== true) {
      let realRoot;
      let realFile;
      try {
        [realRoot, realFile] = await Promise.all([fsp.realpath(root), fsp.realpath(absolute)]);
      } catch (error) {
        if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') throw new NotFoundError('File not found', { code: 'HTTP_FILE_NOT_FOUND', cause: error });
        throw error;
      }
      if (!isInside(realFile, realRoot)) {
        throw new ForbiddenError('Symlink escapes configured root', { code: 'HTTP_FILE_SYMLINK_ESCAPE' });
      }
      absolute = realFile;
    }

    return absolute;
  }

  async selectRepresentation(req, originalPath, options = {}) {
    if (!(options.precompressed ?? this.precompressed)) return { path: originalPath, encoding: null };
    const encoding = negotiateToken(req?.headers?.['accept-encoding'], ['br', 'gzip'], { defaultToken: null });
    const candidate = encoding === 'br' ? `${originalPath}.br` : encoding === 'gzip' ? `${originalPath}.gz` : null;
    if (!candidate) return { path: originalPath, encoding: null };
    try {
      const stat = await this.cache.stat(candidate);
      if (stat.isFile()) return { path: candidate, encoding };
    } catch {}
    return { path: originalPath, encoding: null };
  }

  async open(absolute, options = {}) {
    const noFollow = options.followSymlinks === true || this.followSymlinks ? 0 : O_NOFOLLOW;
    let handle;
    try {
      handle = await fsp.open(absolute, fs.constants.O_RDONLY | noFollow);
      const stat = await handle.stat();
      if (!stat.isFile()) {
        await handle.close();
        throw new NotFoundError('File not found', { code: 'HTTP_FILE_NOT_FOUND' });
      }
      return { handle, stat };
    } catch (error) {
      try { await handle?.close(); } catch {}
      if (error instanceof NotFoundError) throw error;
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') throw new NotFoundError('File not found', { code: 'HTTP_FILE_NOT_FOUND', cause: error });
      if (error?.code === 'EACCES' || error?.code === 'EPERM' || error?.code === 'ELOOP') {
        throw new ForbiddenError('File is not accessible', { code: 'HTTP_FILE_FORBIDDEN', cause: error });
      }
      throw error;
    }
  }

  async respond(req, res, file, options = {}) {
    const { handle, stat, path: selectedPath, originalPath, encoding } = file;
    const method = String(req?.method || 'GET').toUpperCase();
    const etag = options.etag === false ? null : (typeof options.etag === 'function' ? options.etag(stat, originalPath) : weakEtag(stat));
    const lastModified = options.lastModified === false ? null : stat.mtime.toUTCString();

    if (!res.getHeader('Content-Type')) {
      const detected = options.contentType || mime.lookup(originalPath);
      const type = detected ? (mime.contentType(detected) || detected) : 'application/octet-stream';
      res.setHeader('Content-Type', type);
    }
    if (encoding) {
      res.setHeader('Content-Encoding', encoding);
      res.vary?.('Accept-Encoding');
    }
    if (etag) res.setHeader('ETag', etag);
    if (lastModified) res.setHeader('Last-Modified', lastModified);
    if (options.acceptRanges !== false) res.setHeader('Accept-Ranges', 'bytes');
    applyCacheControl(res, options);
    if (options.headers) {
      const headers = typeof options.headers === 'function' ? await options.headers({ req, res, stat, path: originalPath }) : options.headers;
      if (headers) for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    }

    const precondition = checkPreconditions(req, etag, stat.mtimeMs);
    if (precondition === 304) {
      res.statusCode = 304;
      stripEntityHeaders(res);
      await handle.close();
      res.end();
      return { status: 304, path: selectedPath, stat };
    }
    if (precondition === 412) {
      res.statusCode = 412;
      res.setHeader('Content-Length', '0');
      await handle.close();
      res.end();
      return { status: 412, path: selectedPath, stat };
    }

    let start = 0;
    let end = Math.max(0, stat.size - 1);
    let length = stat.size;
    const rangeHeader = req?.headers?.range;
    if (rangeHeader && options.acceptRanges !== false && ifRangeAllows(req?.headers?.['if-range'], etag, stat.mtimeMs)) {
      const ranges = parseRanges(rangeHeader, stat.size);
      if (ranges === null || ranges.length !== 1) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${stat.size}`);
        res.setHeader('Content-Length', '0');
        await handle.close();
        res.end();
        return { status: 416, path: selectedPath, stat };
      }
      [{ start, end }] = ranges;
      length = end - start + 1;
      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    }

    res.setHeader('Content-Length', String(length));
    if (method === 'HEAD' || stat.size === 0) {
      await handle.close();
      res.end();
      return { status: res.statusCode || 200, path: selectedPath, stat, start, end };
    }

    const stream = handle.createReadStream({ start, end, autoClose: true });
    const signal = options.signal || req?.signal;
    if (signal) await pipeline(stream, res, { signal });
    else await pipeline(stream, res);
    return { status: res.statusCode || 200, path: selectedPath, stat, start, end };
  }
}

export class FileMetadataCache {
  constructor(options = {}) {
    this.maxItems = Math.max(0, Number(options.maxItems || 0));
    this.ttlMs = Math.max(0, Number(options.ttlMs || 1_000));
    this.map = new Map();
  }

  async stat(filePath) {
    if (!this.maxItems) return fsp.stat(filePath);
    const now = Date.now();
    const current = this.map.get(filePath);
    if (current && current.expiresAt > now) {
      this.map.delete(filePath);
      this.map.set(filePath, current);
      return current.stat;
    }
    const stat = await fsp.stat(filePath);
    this.map.set(filePath, { stat, expiresAt: now + this.ttlMs });
    if (this.map.size > this.maxItems) this.map.delete(this.map.keys().next().value);
    return stat;
  }

  clear() { this.map.clear(); }
}

export function contentDisposition(filename, type = 'attachment') {
  const name = String(filename || 'download').replace(/[\r\n]/g, '').replace(/["\\]/g, '_');
  const ascii = name.replace(/[^\x20-\x7E]/g, '_');
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

function checkPreconditions(req, etag, mtimeMs) {
  const ifMatch = req?.headers?.['if-match'];
  if (ifMatch && etag && !etagMatches(ifMatch, etag, false)) return 412;
  const unmodified = req?.headers?.['if-unmodified-since'];
  if (unmodified) {
    const value = Date.parse(unmodified);
    if (Number.isFinite(value) && mtimeMs > value + 999) return 412;
  }
  const noneMatch = req?.headers?.['if-none-match'];
  if (noneMatch && etag && etagMatches(noneMatch, etag, true)) {
    return ['GET', 'HEAD'].includes(String(req.method).toUpperCase()) ? 304 : 412;
  }
  if (!noneMatch) {
    const modified = req?.headers?.['if-modified-since'];
    if (modified && ['GET', 'HEAD'].includes(String(req?.method).toUpperCase())) {
      const value = Date.parse(modified);
      if (Number.isFinite(value) && mtimeMs <= value + 999) return 304;
    }
  }
  return 200;
}

function etagMatches(header, etag, weak) {
  if (header.trim() === '*') return true;
  const target = weak ? stripWeak(etag) : etag;
  return header.split(',').some((value) => {
    const candidate = value.trim();
    return (weak ? stripWeak(candidate) : candidate) === target;
  });
}

function stripWeak(value) { return String(value).replace(/^W\//, ''); }

function ifRangeAllows(value, etag, mtimeMs) {
  if (!value) return true;
  if (value.includes('"')) return !!etag && stripWeak(value.trim()) === stripWeak(etag);
  const date = Date.parse(value);
  return Number.isFinite(date) && mtimeMs <= date + 999;
}

function parseRanges(header, size) {
  if (typeof header !== 'string' || !header.startsWith('bytes=')) return null;
  const ranges = [];
  for (const raw of header.slice(6).split(',')) {
    const [a, b] = raw.trim().split('-');
    let start;
    let end;
    if (a === '') {
      const suffix = Number(b);
      if (!Number.isInteger(suffix) || suffix <= 0) return null;
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = Number(a);
      end = b === '' ? size - 1 : Number(b);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= size) return null;
      end = Math.min(end, size - 1);
    }
    ranges.push({ start, end });
  }
  return ranges;
}

function weakEtag(stat) {
  return `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
}

function applyCacheControl(res, options) {
  if (options.cacheControl === false) return;
  if (typeof options.cacheControl === 'string') {
    res.setHeader('Cache-Control', options.cacheControl);
    return;
  }
  const maxAge = normalizeMaxAge(options.maxAge || 0);
  const parts = [options.private ? 'private' : 'public', `max-age=${Math.floor(maxAge / 1000)}`];
  if (options.immutable) parts.push('immutable');
  if (options.staleWhileRevalidate) parts.push(`stale-while-revalidate=${Math.floor(normalizeMaxAge(options.staleWhileRevalidate) / 1000)}`);
  res.setHeader('Cache-Control', parts.join(', '));
}

function normalizeMaxAge(value) {
  if (typeof value === 'number') return Math.max(0, value);
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/i.exec(String(value || '0').trim());
  if (!match) return 0;
  const amount = Number(match[1]);
  const unit = (match[2] || 'ms').toLowerCase();
  const factor = unit === 'd' ? 86_400_000 : unit === 'h' ? 3_600_000 : unit === 'm' ? 60_000 : unit === 's' ? 1_000 : 1;
  return amount * factor;
}

function stripEntityHeaders(res) {
  res.removeHeader('Content-Length');
  res.removeHeader('Content-Type');
  res.removeHeader('Content-Encoding');
  res.removeHeader('Content-Range');
}

function isInside(candidate, root) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function containsDotfile(relative) {
  return String(relative).split(path.sep).some((segment) => segment.startsWith('.') && segment !== '.' && segment !== '..');
}

export async function sendFile(req, res, filePath, options = {}) {
  const responder = options.responder instanceof FileResponder ? options.responder : new FileResponder(options);
  return responder.send(req, res, filePath, options);
}

export const formatContentDisposition = contentDisposition;
