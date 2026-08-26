'use strict';

import path from 'node:path';
import { createReadStream } from 'node:fs';
import { stat as fileStat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { ensureInside, formatBytes, isStorageUri, redact, safeError, streamToBuffer } from '../support/index.js';
import { StorageStudioConfigurationError, StorageStudioValidationError } from '../errors/StorageStudioError.js';

export class StorageOperations {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.engineResolver = options.engineResolver || (() => options.engine || null);
    this.storageResolver = options.storageResolver || (() => options.storage || null);
    this.configResolver = options.configResolver || (() => options.config || {});
    this.guard = options.guard || null;
    this.events = options.events || null;
  }

  engine() { const engine = this.engineResolver(); if (!engine) throw new StorageStudioConfigurationError('RNFS engine is unavailable.'); return engine; }
  uri(value, disk = null) {
    const text = String(value || '');
    if (isStorageUri(text)) return text;
    const config = this.configResolver() || {};
    const mount = disk || config.default || 'local';
    return `${mount}://${mount}/${text.replace(/^\/+/, '')}`;
  }

  async doctor(options = {}) {
    const engine = this.engine();
    const [health, capabilities, execution, reconciliation] = await Promise.all([
      Promise.resolve(engine.health?.({ deep: options.deep === true })),
      Promise.resolve(engine.capabilities?.()),
      Promise.resolve(engine.executionSnapshot?.()),
      Promise.resolve(engine.reconciliationStatus?.({ limit: 100 })),
    ]);
    return { ok: health?.ok !== false, health, capabilities, execution, reconciliation, config: redact(this.configResolver() || {}) };
  }
  health(options = {}) { return this.engine().health?.(options); }
  metrics(options = {}) { return options.prometheus ? this.engine().prometheusMetrics?.(options) : this.engine().snapshotMetrics?.(); }
  mounts() { const capabilities = this.engine().capabilities?.(); return Array.isArray(capabilities) ? capabilities : Object.entries(capabilities || {}).map(([name, value]) => ({ name, ...value })); }
  drivers() { return this.mounts().map((mount) => ({ mount: mount.name || mount.mount || null, driver: mount.driver || mount.details?.driver || null, readOnly: mount.readOnly === true, capabilities: mount.capabilities || [] })); }
  capabilities(name = null) { return this.engine().capabilities?.(name); }
  config() { return redact(this.configResolver() || {}); }

  list(uri, options = {}) { return this.engine().list(this.uri(uri, options.disk), options, options.context || {}); }
  stat(uri, options = {}) { return this.engine().stat(this.uri(uri, options.disk), options, options.context || {}); }
  async cat(uri, options = {}) {
    const stream = await this.engine().read(this.uri(uri, options.disk), { signal: options.signal, range: options.range }, options.context || {});
    if (options.output && typeof options.output.write === 'function') { await pipeline(stream, options.output); return { ok: true, streamed: true }; }
    const buffer = await streamToBuffer(stream, { maxBytes: options.maxBytes || 4 * 1024 * 1024, signal: options.signal });
    return { ok: true, bytes: buffer.length, encoding: options.encoding || 'utf8', content: options.binary ? buffer.toString('base64') : buffer.toString(options.encoding || 'utf8') };
  }
  async put(source, destination, options = {}) {
    this.guard?.assert?.('put', options);
    const absolute = ensureInside(this.root, path.resolve(this.root, source), 'storage upload source');
    const info = await fileStat(absolute);
    if (!info.isFile()) throw new StorageStudioValidationError('Storage put source must be a file.');
    return this.engine().write(this.uri(destination, options.disk), createReadStream(absolute), { contentLength: info.size, contentType: options.contentType, metadata: options.metadata, overwrite: options.overwrite === true, signal: options.signal }, options.context || {});
  }
  copy(source, destination, options = {}) { this.guard?.assert?.('copy', options); return this.engine().copy(this.uri(source, options.sourceDisk || options.disk), this.uri(destination, options.destinationDisk || options.disk), options, options.context || {}); }
  move(source, destination, options = {}) { this.guard?.assert?.('move', options); return this.engine().move(this.uri(source, options.sourceDisk || options.disk), this.uri(destination, options.destinationDisk || options.disk), options, options.context || {}); }
  remove(uri, options = {}) { this.guard?.assert?.('remove', options); return this.engine().remove(this.uri(uri, options.disk), options, options.context || {}); }
  verify(uri, options = {}) { return this.engine().verify(this.uri(uri, options.disk), options, options.context || {}); }
  url(uri, options = {}) { return this.engine().presign(this.uri(uri, options.disk), { method: options.method || 'GET', expiresIn: options.expiresIn || options.ttl || 900, contentType: options.contentType }, options.context || {}); }
  metadata(uri, options = {}) { return this.engine().getMetadata(this.uri(uri, options.disk), options, options.context || {}); }
  setMetadata(uri, patch, options = {}) { this.guard?.assert?.('metadata:set', options); return this.engine().setMetadata(this.uri(uri, options.disk), patch, options, options.context || {}); }
  search(filter = {}, options = {}) { return this.engine().search(filter, options, options.context || {}); }
  permissions(uri, options = {}) { return this.engine().getPermissions(this.uri(uri, options.disk), options, options.context || {}); }
  setPermissions(uri, acl, options = {}) { this.guard?.assert?.('acl:set', options); return this.engine().setPermissions(this.uri(uri, options.disk), acl, options, options.context || {}); }

  async tree(uri, options = {}) {
    const root = this.uri(uri || '', options.disk);
    const maxDepth = Math.max(0, Math.min(32, Number(options.depth) || 5));
    const maxItems = Math.max(1, Math.min(20_000, Number(options.limit) || 2_000));
    const output = [];
    const walk = async (current, depth) => {
      if (output.length >= maxItems || depth > maxDepth) return;
      const result = await this.engine().list(current, { limit: Math.min(1000, maxItems - output.length) }, options.context || {});
      const items = Array.isArray(result) ? result : result?.items || [];
      for (const item of items) {
        output.push({ depth, uri: item.uri || null, path: item.path || item.name || null, type: item.type || (item.directory ? 'directory' : 'file'), size: item.size ?? null, displaySize: item.size == null ? null : formatBytes(item.size) });
        if ((item.type === 'directory' || item.directory === true) && depth < maxDepth) await walk(item.uri || `${current.replace(/\/$/, '')}/${item.path || item.name}`, depth + 1);
        if (output.length >= maxItems) break;
      }
    };
    await walk(root, 0);
    return { ok: true, root, count: output.length, truncated: output.length >= maxItems, items: output };
  }

  async safe(fn) { try { return await fn(); } catch (error) { return { ok: false, error: safeError(error) }; } }
}

export default StorageOperations;
