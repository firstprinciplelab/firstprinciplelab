'use strict';

import { randomUUID } from 'node:crypto';
import FileStore from './FileStore.js';
import { FileConflictError, FileNotFoundError, FilePersistenceError } from '../Errors/FileErrors.js';

function safeKey(value) {
  const key = String(value || '').replaceAll('\\', '/');
  if (!key || key.startsWith('/') || key.includes('\0') || key.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new FilePersistenceError('Unsafe object-storage key.');
  }
  return key;
}

export class ObjectStorageFileStore extends FileStore {
  constructor(adapter, options = {}) {
    super();
    if (!adapter) throw new TypeError('ObjectStorageFileStore requires an object-store adapter.');
    this.adapter = adapter;
    this.namespace = String(options.namespace || 'fpl/files').replace(/\/+$/, '');
    this.quarantineNamespace = String(options.quarantineNamespace || 'fpl/quarantine').replace(/\/+$/, '');
  }

  key(namespace, value) { return `${namespace}/${safeKey(value)}`; }
  async ready() { await this.adapter.ready?.(); return this; }

  async beginQuarantineWrite(versionId) {
    const relative = `uploads/${String(versionId)}/${randomUUID()}.part`;
    const key = this.key(this.quarantineNamespace, relative);
    const handle = await this.adapter.createWrite(key, { exclusive: true, classification: 'quarantine' });
    if (!handle?.stream || typeof handle.result !== 'function') {
      throw new FilePersistenceError('Object-store write handle must expose stream and result().');
    }
    return Object.freeze({ key: relative, objectKey: key, stream: handle.stream, result: handle.result });
  }

  async commitQuarantine(handle) {
    const result = await this.adapter.commitWrite(handle.objectKey || this.key(this.quarantineNamespace, handle.key), handle);
    return Object.freeze({
      bytes: Number(result?.bytes ?? handle.result().bytes),
      sha256: result?.sha256 ?? handle.result().sha256,
      quarantineKey: handle.key,
    });
  }

  async openQuarantineRead(key) {
    const stream = await this.adapter.openRead(this.key(this.quarantineNamespace, key));
    if (!stream) throw new FileNotFoundError('Quarantined object was not found.');
    return stream;
  }

  async promote(quarantineKey, storageKey) {
    const source = this.key(this.quarantineNamespace, quarantineKey);
    const target = this.key(this.namespace, storageKey);
    const existing = await this.adapter.stat(target).catch(() => null);
    if (existing) throw new FileConflictError('Object-storage key already exists.');
    await this.adapter.copy(source, target, { exclusive: true });
    await this.adapter.delete(source);
    return storageKey;
  }

  async openRead(key) {
    const stream = await this.adapter.openRead(this.key(this.namespace, key));
    if (!stream) throw new FileNotFoundError();
    return stream;
  }
  async stat(key) { return this.adapter.stat(this.key(this.namespace, key)); }
  async statQuarantine(key) { return this.adapter.stat(this.key(this.quarantineNamespace, key)); }
  async delete(key) { return this.adapter.delete(this.key(this.namespace, key)); }
  async deleteQuarantine(key) { return this.adapter.delete(this.key(this.quarantineNamespace, key)); }

  async listKeys(prefix = '', options = {}) {
    const values = await this.adapter.list(`${this.namespace}/${String(prefix || '')}`, options);
    return values.map((item) => String(item.key || item).slice(this.namespace.length + 1));
  }
  async listQuarantineKeys(prefix = '', options = {}) {
    const values = await this.adapter.list(`${this.quarantineNamespace}/${String(prefix || '')}`, options);
    return values.map((item) => String(item.key || item).slice(this.quarantineNamespace.length + 1));
  }
  async capacity() { return this.adapter.capacity(); }
  async probe() { return this.adapter.probe(); }
}

export default ObjectStorageFileStore;
