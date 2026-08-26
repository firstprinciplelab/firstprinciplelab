'use strict';

import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { BaseDriver } from './BaseDriver.js';
import { normalizeObjectKey, normalizeVfsPath } from '../utils/path.js';
import { parseRangeHeader } from '../utils/range.js';
import { notFound, readOnly, conflict, tooLarge, aborted } from '../errors.js';
import { parseBytes } from '../utils/bytes.js';

function nowMs() { return Date.now(); }
function toKey(input = {}) { return normalizeObjectKey(input.key ?? input.path ?? '/'); }
function etag(buffer) { return crypto.createHash('md5').update(buffer).digest('hex'); }
function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  throw signal.reason instanceof Error ? signal.reason : aborted();
}

async function readAll(stream, options = {}) {
  const maxBytes = Math.max(0, Number(options.maxBytes || 0));
  const signal = options.signal || null;
  const chunks = [];
  let total = 0;
  throwIfAborted(signal);
  for await (const chunk of stream) {
    throwIfAborted(signal);
    const buffer = Buffer.isBuffer(chunk) ? Buffer.from(chunk) : Buffer.from(chunk);
    total += buffer.length;
    if (maxBytes > 0 && total > maxBytes) {
      throw tooLarge(`Memory object exceeded maxBytes=${maxBytes}`, { maxBytes, observedBytes: total });
    }
    chunks.push(buffer);
  }
  throwIfAborted(signal);
  return Buffer.concat(chunks, total);
}

function rangeSlice(buffer, header) {
  if (!header) return { body: buffer, range: null };
  const range = parseRangeHeader(header, buffer.length);
  if (range?.unsatisfiable) {
    throw Object.assign(conflict('Requested byte range is not satisfiable', {
      range: header,
      size: buffer.length,
    }), { code: 'RNFS_RANGE_NOT_SATISFIABLE', status: 416 });
  }
  return {
    body: buffer.subarray(range.start, range.end + 1),
    range,
  };
}

export class MemoryDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      name: options.name || 'memory',
      capabilities: [
        'read', 'range.read', 'write', 'append', 'remove', 'mkdir', 'stat',
        'exists', 'list', 'copy', 'move', 'checksum', 'conditional.write',
      ],
    });
    this.readOnly = options.readOnly === true;
    this.maxBytes = parseBytes(options.maxBytes, 0);
    this.maxTotalBytes = parseBytes(options.maxTotalBytes ?? options.memoryBudgetBytes, 0);
    this.maxScan = Math.max(1, Number(options.maxScan || 100_000));
    this.objects = new Map();
    this.directories = new Set(['']);
    this.usedBytes = 0;
  }

  async read(input = {}) {
    throwIfAborted(input.signal);
    const key = toKey(input);
    const object = this.objects.get(key);
    if (!object) throw notFound('Memory object not found', { key });
    const selected = rangeSlice(object.body, input.range);
    const stream = Readable.from([selected.body], { objectMode: false });
    stream.rnfsRange = selected.range;
    stream.rnfsSize = object.size;
    return stream;
  }

  async write(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const key = toKey(input);
    const current = this.objects.get(key);
    if (current && input.overwrite === false) throw conflict('Memory destination exists', { key });
    if (input.ifNoneMatch === '*' && current) {
      throw Object.assign(conflict('Memory object already exists', { key }), {
        code: 'RNFS_PRECONDITION_FAILED',
        status: 412,
      });
    }
    if (input.ifMatch != null && (!current || String(current.etag) !== String(input.ifMatch).replace(/^"|"$/g, ''))) {
      throw Object.assign(conflict('Memory object ETag precondition failed', { key }), {
        code: 'RNFS_PRECONDITION_FAILED',
        status: 412,
      });
    }

    const body = await readAll(input.stream, { maxBytes: this.maxBytes, signal: input.signal });
    this._reserve(body.length - (current?.size || 0), key);
    this._rememberParents(key);
    const record = {
      body,
      type: 'file',
      size: body.length,
      contentType: input.contentType || 'application/octet-stream',
      metadata: structuredCloneSafe(input.metadata || {}),
      etag: etag(body),
      mtimeMs: nowMs(),
    };
    this.objects.set(key, record);
    return { ok: 1, size: record.size, etag: record.etag, contentType: record.contentType };
  }

  async append(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const key = toKey(input);
    const existing = this.objects.get(key);
    const incomingLimit = this.maxBytes > 0
      ? Math.max(0, this.maxBytes - (existing?.size || 0))
      : 0;
    if (this.maxBytes > 0 && incomingLimit === 0 && existing?.size >= this.maxBytes) {
      throw tooLarge(`Memory object exceeded maxBytes=${this.maxBytes}`, { key, maxBytes: this.maxBytes });
    }
    const incoming = await readAll(input.stream, { maxBytes: incomingLimit, signal: input.signal });
    const body = existing ? Buffer.concat([existing.body, incoming], existing.size + incoming.length) : incoming;
    if (this.maxBytes > 0 && body.length > this.maxBytes) {
      throw tooLarge(`Memory object exceeded maxBytes=${this.maxBytes}`, { key, maxBytes: this.maxBytes, observedBytes: body.length });
    }
    this._reserve(incoming.length, key);
    this._rememberParents(key);
    const record = {
      body,
      type: 'file',
      size: body.length,
      contentType: existing?.contentType || input.contentType || 'application/octet-stream',
      metadata: structuredCloneSafe(existing?.metadata || input.metadata || {}),
      etag: etag(body),
      mtimeMs: nowMs(),
    };
    this.objects.set(key, record);
    return { ok: 1, size: record.size, etag: record.etag };
  }

  async mkdir(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const key = toKey(input);
    this._rememberParents(key);
    this.directories.add(key);
    return { ok: 1 };
  }

  async remove(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const key = toKey(input);
    if (!key && input.allowRoot !== true) throw conflict('Refusing to remove the memory mount root', { key });
    const recursive = input.recursive !== false;
    if (this.objects.has(key)) {
      const object = this.objects.get(key);
      this.objects.delete(key);
      this.usedBytes = Math.max(0, this.usedBytes - object.size);
      return { ok: 1 };
    }
    const prefix = key ? `${key}/` : '';
    const children = [...this.objects.keys()].filter((entry) => entry.startsWith(prefix));
    if (children.length && !recursive) throw conflict('Memory directory is not empty', { key });
    for (const entry of children) {
      const object = this.objects.get(entry);
      this.objects.delete(entry);
      this.usedBytes = Math.max(0, this.usedBytes - (object?.size || 0));
    }
    for (const directory of [...this.directories]) {
      if (directory === key || directory.startsWith(prefix)) this.directories.delete(directory);
    }
    return { ok: 1, removed: children.length };
  }

  async stat(input = {}) {
    throwIfAborted(input.signal);
    const key = toKey(input);
    const object = this.objects.get(key);
    if (object) {
      return {
        type: 'file',
        size: object.size,
        contentType: object.contentType,
        etag: object.etag,
        mtimeMs: object.mtimeMs,
        metadata: structuredCloneSafe(object.metadata || {}),
      };
    }
    if (this.directories.has(key)) return { type: 'dir', size: 0, mtimeMs: null };
    throw notFound('Memory object not found', { key });
  }

  async exists(input = {}) {
    throwIfAborted(input.signal);
    const key = toKey(input);
    return this.objects.has(key) || this.directories.has(key);
  }

  async list(input = {}) {
    throwIfAborted(input.signal);
    const prefix = toKey({ key: input.prefix ?? input.key ?? input.path ?? '' }).replace(/\/+$/, '');
    const recursive = input.recursive === true;
    const limit = Math.max(1, Math.min(10_000, Number(input.limit) || 1000));
    const cursor = Math.max(0, Number(input.cursor) || 0);
    const base = prefix ? `${prefix}/` : '';
    const seenDirectories = new Set();
    const rows = [];
    let scanned = 0;

    for (const [key, object] of this.objects) {
      throwIfAborted(input.signal);
      if (++scanned > this.maxScan) {
        throw tooLarge('Memory listing exceeded the configured scan budget', {
          maxScan: this.maxScan,
          prefix,
        });
      }
      if (prefix && key !== prefix && !key.startsWith(base)) continue;
      if (key === prefix) continue;
      const rest = prefix ? key.slice(base.length) : key;
      if (!recursive && rest.includes('/')) {
        const directoryName = rest.split('/')[0];
        const directoryPath = base + directoryName;
        if (!seenDirectories.has(directoryPath)) {
          seenDirectories.add(directoryPath);
          rows.push({ name: directoryName, path: normalizeVfsPath(`/${directoryPath}`), type: 'dir', size: 0, mtimeMs: null });
        }
        continue;
      }
      rows.push({
        name: key.split('/').pop() || key,
        path: normalizeVfsPath(`/${key}`),
        type: 'file',
        size: object.size,
        mtimeMs: object.mtimeMs,
        contentType: object.contentType,
        etag: object.etag,
      });
    }

    rows.sort((left, right) => left.path.localeCompare(right.path));
    const items = rows.slice(cursor, cursor + limit);
    const nextCursor = cursor + limit < rows.length ? cursor + limit : null;
    return { items, nextCursor, truncated: nextCursor !== null };
  }

  async copy(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const sourceKey = normalizeObjectKey(input.srcKey ?? input.srcPath);
    const destinationKey = normalizeObjectKey(input.dstKey ?? input.dstPath);
    const source = this.objects.get(sourceKey);
    if (!source) throw notFound('Memory source not found', { key: sourceKey });
    const destination = this.objects.get(destinationKey);
    if (!input.overwrite && destination) throw conflict('Memory destination exists', { key: destinationKey });
    this._reserve(source.size - (destination?.size || 0), destinationKey);
    const body = Buffer.from(source.body);
    this._rememberParents(destinationKey);
    const record = { ...source, body, metadata: structuredCloneSafe(source.metadata), etag: etag(body), mtimeMs: nowMs() };
    this.objects.set(destinationKey, record);
    return { ok: 1, size: body.length, etag: record.etag };
  }

  async move(input = {}) {
    this._assertWritable();
    throwIfAborted(input.signal);
    const sourceKey = normalizeObjectKey(input.srcKey ?? input.srcPath);
    const destinationKey = normalizeObjectKey(input.dstKey ?? input.dstPath);
    if (sourceKey === destinationKey) return { ok: 1, size: this.objects.get(sourceKey)?.size || 0 };
    const copied = await this.copy(input);
    const source = this.objects.get(sourceKey);
    this.objects.delete(sourceKey);
    this.usedBytes = Math.max(0, this.usedBytes - (source?.size || 0));
    return copied;
  }

  health() {
    return {
      ok: true,
      state: this.readOnly ? 'read-only' : 'ready',
      readOnly: this.readOnly,
      objects: this.objects.size,
      directories: this.directories.size,
      usedBytes: this.usedBytes,
      maxTotalBytes: this.maxTotalBytes || null,
    };
  }

  _reserve(delta, key) {
    const change = Number(delta) || 0;
    if (change <= 0) {
      this.usedBytes = Math.max(0, this.usedBytes + change);
      return;
    }
    if (this.maxTotalBytes > 0 && this.usedBytes + change > this.maxTotalBytes) {
      throw tooLarge('Memory mount byte budget exceeded', {
        key,
        usedBytes: this.usedBytes,
        requestedBytes: change,
        maxTotalBytes: this.maxTotalBytes,
      });
    }
    this.usedBytes += change;
  }

  _rememberParents(key) {
    const parts = normalizeObjectKey(key).split('/').filter(Boolean);
    let current = '';
    for (let index = 0; index < parts.length - 1; index++) {
      current = current ? `${current}/${parts[index]}` : parts[index];
      this.directories.add(current);
    }
  }

  _assertWritable() {
    if (this.readOnly) throw readOnly('Memory mount is read-only');
  }
}

function structuredCloneSafe(value) {
  try { return structuredClone(value); }
  catch { return JSON.parse(JSON.stringify(value || {})); }
}
