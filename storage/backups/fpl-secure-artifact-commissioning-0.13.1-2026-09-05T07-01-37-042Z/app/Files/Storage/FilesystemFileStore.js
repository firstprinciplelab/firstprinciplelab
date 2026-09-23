'use strict';

import path from 'node:path';
import { constants } from 'node:fs';
import { createReadStream } from 'node:fs';
import {
  access, copyFile, link, lstat, mkdir, open, realpath, rename, unlink,
} from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import FileStore from './FileStore.js';
import HashingFileSink from './HashingFileSink.js';
import { FileConflictError, FileNotFoundError, FilePersistenceError } from '../Errors/FileErrors.js';

function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function safeKey(value) {
  const key = String(value || '').replaceAll('\\', '/');
  if (!key || key.startsWith('/') || key.includes('\0') || key.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new FilePersistenceError('Unsafe file storage key.');
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(key)) throw new FilePersistenceError('File storage key contains unsupported characters.');
  return key;
}

async function exists(file) { try { await access(file); return true; } catch { return false; } }

export class FilesystemFileStore extends FileStore {
  constructor(options = {}) {
    super();
    this.root = path.resolve(options.root || 'storage/files');
    this.quarantineRoot = path.resolve(options.quarantineRoot || 'storage/file-quarantine');
    this.fileMode = options.fileMode ?? 0o600;
    this.directoryMode = options.directoryMode ?? 0o700;
    this.fsync = options.fsync === true;
    this.readyPromise = null;
  }

  async ready() {
    if (!this.readyPromise) {
      this.readyPromise = (async () => {
        await mkdir(this.root, { recursive: true, mode: this.directoryMode });
        await mkdir(this.quarantineRoot, { recursive: true, mode: this.directoryMode });
        this.root = await realpath(this.root);
        this.quarantineRoot = await realpath(this.quarantineRoot);
      })();
    }
    return this.readyPromise;
  }

  async resolve(root, key, createParent = false) {
    await this.ready();
    const normalized = safeKey(key);
    const target = path.resolve(root, normalized);
    if (!inside(root, target)) throw new FilePersistenceError('File storage path escaped its root.');
    if (createParent) {
      await mkdir(path.dirname(target), { recursive: true, mode: this.directoryMode });
      const parent = await realpath(path.dirname(target));
      if (!inside(root, parent)) throw new FilePersistenceError('File storage parent escaped its root.');
    }
    return target;
  }

  async beginQuarantineWrite(versionId) {
    const key = `uploads/${String(versionId)}/${randomUUID()}.part`;
    const filePath = await this.resolve(this.quarantineRoot, key, true);
    const stream = new HashingFileSink(filePath, { mode: this.fileMode });
    return Object.freeze({ key, stream, tempPath: filePath, result: () => stream.result() });
  }

  async commitQuarantine(handle) {
    const result = handle.result();
    if (this.fsync) {
      const descriptor = await open(result.path, 'r');
      try { await descriptor.sync(); } finally { await descriptor.close(); }
    }
    return Object.freeze({ bytes: result.bytes, sha256: result.sha256, quarantineKey: handle.key });
  }

  async openQuarantineRead(key) {
    const filePath = await this.resolve(this.quarantineRoot, key);
    const information = await lstat(filePath).catch(() => null);
    if (!information?.isFile() || information.isSymbolicLink()) throw new FileNotFoundError('Quarantined file bytes were not found.');
    return createReadStream(filePath, { flags: 'r' });
  }

  async promote(quarantineKey, storageKey) {
    const source = await this.resolve(this.quarantineRoot, quarantineKey);
    const target = await this.resolve(this.root, storageKey, true);
    if (await exists(target)) throw new FileConflictError('File storage key already exists.');
    try {
      await link(source, target);
      await unlink(source);
    } catch (error) {
      if (error?.code === 'EXDEV' || error?.code === 'EPERM') {
        await copyFile(source, target, constants.COPYFILE_EXCL);
        await unlink(source);
      } else throw error;
    }
    return storageKey;
  }

  async openRead(key) {
    const filePath = await this.resolve(this.root, key);
    const information = await lstat(filePath).catch(() => null);
    if (!information?.isFile() || information.isSymbolicLink()) throw new FileNotFoundError();
    return createReadStream(filePath, { flags: 'r' });
  }

  async stat(key) {
    const filePath = await this.resolve(this.root, key);
    const information = await lstat(filePath).catch(() => null);
    if (!information?.isFile() || information.isSymbolicLink()) throw new FileNotFoundError();
    return Object.freeze({ key: String(key), bytes: information.size, modifiedAt: information.mtime.toISOString() });
  }

  async delete(key) {
    const filePath = await this.resolve(this.root, key);
    try { await unlink(filePath); return true; } catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
  }

  async deleteQuarantine(key) {
    const filePath = await this.resolve(this.quarantineRoot, key);
    try { await unlink(filePath); return true; } catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
  }

  async listKeys(prefix = '') {
    await this.ready();
    const output = [];
    const walk = async (directory, relative = '') => {
      const entries = await (await import('node:fs/promises')).readdir(directory, { withFileTypes: true });
      for (const entry of entries) {
        const nextRelative = relative ? `${relative}/${entry.name}` : entry.name;
        const absolute = path.join(directory, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) await walk(absolute, nextRelative);
        else if (entry.isFile() && nextRelative.startsWith(prefix)) output.push(nextRelative);
      }
    };
    await walk(this.root);
    return output.sort();
  }
}

export default FilesystemFileStore;
