'use strict';

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createReadStream, createWriteStream } from 'node:fs';
import { BaseDriver } from './BaseDriver.js';
import { safeJoin, normalizeVfsPath } from '../utils/path.js';
import { parseRangeHeader } from '../utils/range.js';
import { pipeline } from '../utils/stream.js';
import { StorageCapability } from '../contracts/capabilities.js';
import {
  readOnly,
  notFound,
  conflict,
  badRequest,
  notImplemented,
  RNFSSecurityError,
} from '../errors.js';
import { randomId } from '../utils/crypto.js';

async function fsyncFile(filePath) {
  const handle = await fsp.open(filePath, 'r');
  try { await handle.sync(); } finally { await handle.close(); }
}

async function fsyncDir(dirPath) {
  let handle;
  try {
    handle = await fsp.open(dirPath, 'r');
    await handle.sync();
  } catch {
    // Directory fsync is unavailable on some platforms and filesystems.
  } finally {
    try { await handle?.close?.(); } catch {}
  }
}

function throwIfAborted(signal, phase) {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw Object.assign(new Error(`Filesystem operation aborted during ${phase}.`), { name: 'AbortError', code: 'ABORT_ERR' });
}

function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export class LocalDriver extends BaseDriver {
  constructor(options = {}) {
    super({
      ...options,
      capabilities: [
        StorageCapability.READ,
        StorageCapability.RANGE_READ,
        StorageCapability.WRITE,
        StorageCapability.APPEND,
        StorageCapability.REMOVE,
        StorageCapability.MKDIR,
        StorageCapability.STAT,
        StorageCapability.EXISTS,
        StorageCapability.LIST,
        StorageCapability.COPY,
        StorageCapability.MOVE,
        StorageCapability.ATOMIC_REPLACE,
        StorageCapability.ATOMIC_MOVE,
        StorageCapability.CONDITIONAL_WRITE,
      ],
    });
    if (!options.root) throw new Error('[RNFS:LocalDriver] root is required');
    this.root = path.resolve(String(options.root));
    this.realRoot = null;
    this.readOnly = options.readOnly === true;
    this.fsync = options.fsync !== false;
    this.followSymlinks = options.followSymlinks === true;
    this.mode = Number.isInteger(options.mode) ? options.mode : 0o644;
    this.dirMode = Number.isInteger(options.dirMode) ? options.dirMode : 0o755;
    this.allowRootDelete = options.allowRootDelete === true;
  }

  resolve(relPath = '/') {
    return safeJoin(this.root, relPath);
  }

  async boot() {
    await fsp.mkdir(this.root, { recursive: true, mode: this.dirMode });
    this.realRoot = await fsp.realpath(this.root);
  }

  async stat({ path: relPath = '/', signal = undefined } = {}) {
    throwIfAborted(signal, 'stat');
    const abs = await this._securePath(relPath, { mustExist: true, signal });
    try {
      const stat = this.followSymlinks ? await fsp.stat(abs) : await fsp.lstat(abs);
      if (stat.isSymbolicLink() && !this.followSymlinks) this._symlinkError(relPath);
      return {
        type: stat.isDirectory() ? 'dir' : 'file',
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        ctimeMs: stat.ctimeMs,
        atimeMs: stat.atimeMs,
        birthtimeMs: stat.birthtimeMs,
        mode: stat.mode,
        inode: stat.ino,
      };
    } catch (error) {
      if (error?.code === 'ENOENT') throw notFound('Local path not found', { path: relPath });
      throw error;
    }
  }

  async exists({ path: relPath = '/', signal = undefined } = {}) {
    throwIfAborted(signal, 'exists');
    try {
      await this._securePath(relPath, { mustExist: true, signal });
      return true;
    } catch (error) {
      if (error?.code === 'RNFS_NOT_FOUND' || error?.code === 'ENOENT') return false;
      throw error;
    }
  }

  async mkdir({ path: relPath = '/', signal = undefined } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'mkdir');
    const abs = await this._securePath(relPath, { mustExist: false, signal });
    await fsp.mkdir(abs, { recursive: true, mode: this.dirMode });
    await this._securePath(relPath, { mustExist: true, signal });
    if (this.fsync) await fsyncDir(path.dirname(abs));
    return { ok: 1 };
  }

  async read({ path: relPath = '/', range = null, signal = undefined } = {}) {
    throwIfAborted(signal, 'read');
    const abs = await this._securePath(relPath, { mustExist: true, signal });
    const stat = await this.stat({ path: relPath, signal });
    if (stat.type !== 'file') throw badRequest('Cannot read a directory as a file');
    const parsedRange = parseRangeHeader(range, stat.size);
    if (parsedRange?.unsatisfiable) throw badRequest('Requested range is not satisfiable', parsedRange);
    const options = {
      ...(parsedRange ? { start: parsedRange.start, end: parsedRange.end } : {}),
      ...(signal ? { signal } : {}),
    };
    const stream = createReadStream(abs, options);
    stream.rnfs = { size: stat.size, range: parsedRange || null };
    return stream;
  }

  async write({ path: relPath = '/', stream, overwrite = true, ifNoneMatch = undefined, ifMatch = undefined, signal = undefined } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'write');
    if (ifMatch != null) {
      throw notImplemented('Local conditional writes currently support ifNoneMatch="*" only.', {
        code: 'RNFS_PRECONDITION_UNSUPPORTED',
        path: relPath,
        precondition: 'ifMatch',
      });
    }
    if (ifNoneMatch != null && ifNoneMatch !== '*') {
      throw badRequest('Local ifNoneMatch only supports the wildcard value "*".', { path: relPath });
    }
    const abs = await this._securePath(relPath, { mustExist: false, signal });
    return this._writeAtomic(abs, relPath, stream, { overwrite: ifNoneMatch === '*' ? false : overwrite, signal });
  }

  async append({ path: relPath = '/', stream, signal = undefined } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'append');
    const abs = await this._securePath(relPath, { mustExist: false, signal });
    await fsp.mkdir(path.dirname(abs), { recursive: true, mode: this.dirMode });
    await this._securePath(normalizeVfsPath(path.dirname(relPath)), { mustExist: true, signal });
    const output = createWriteStream(abs, { flags: 'a', mode: this.mode, ...(signal ? { signal } : {}) });
    await (signal ? pipeline(stream, output, { signal }) : pipeline(stream, output));
    if (this.fsync) await fsyncFile(abs);
    const stat = await fsp.stat(abs);
    return { ok: 1, path: normalizeVfsPath(relPath), size: stat.size, atomic: false };
  }

  async remove({ path: relPath = '/', recursive = false, signal = undefined, allowRoot = false } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'remove');
    const normalized = normalizeVfsPath(relPath);
    if (normalized === '/' && !(allowRoot || this.allowRootDelete)) {
      throw badRequest('Removing the filesystem mount root requires allowRoot=true.');
    }
    const abs = await this._securePath(relPath, { mustExist: false, signal });
    await fsp.rm(abs, { recursive, force: true });
    if (this.fsync) await fsyncDir(path.dirname(abs));
    return { ok: 1 };
  }

  async list({ path: relPath = '/', recursive = false, limit = 1000, cursor = 0, signal = undefined } = {}) {
    throwIfAborted(signal, 'list');
    const root = await this._securePath(relPath, { mustExist: true, signal });
    const maximum = Math.max(1, Math.min(100_000, Number(limit) || 1000));
    const startIndex = Math.max(0, Number(cursor) || 0);
    const output = [];
    const stack = [{ absolute: root, prefix: normalizeVfsPath(relPath) }];
    let index = 0;
    let nextCursor = null;

    while (stack.length && output.length < maximum) {
      throwIfAborted(signal, 'list');
      const current = stack.pop();
      let directory;
      try { directory = await fsp.opendir(current.absolute); }
      catch (error) {
        if (error?.code === 'ENOENT') throw notFound('Local directory not found', { path: relPath });
        throw error;
      }
      const childDirectories = [];
      try {
        for await (const entry of directory) {
          throwIfAborted(signal, 'list');
          const absolute = path.join(current.absolute, entry.name);
          const relative = normalizeVfsPath(path.posix.join(current.prefix.replace(/\\/g, '/'), entry.name));
          if (entry.isSymbolicLink()) {
            if (!this.followSymlinks) continue;
            await this._securePath(relative, { mustExist: true, signal });
          }
          const stat = this.followSymlinks ? await fsp.stat(absolute) : await fsp.lstat(absolute);
          const rowIndex = index++;
          if (rowIndex >= startIndex) {
            output.push({
              name: entry.name,
              path: relative,
              type: stat.isDirectory() ? 'dir' : 'file',
              size: stat.size,
              mtimeMs: stat.mtimeMs,
            });
          }
          if (recursive && stat.isDirectory()) childDirectories.push({ absolute, prefix: relative });
          if (output.length >= maximum) {
            nextCursor = index;
            break;
          }
        }
      } finally {
        try { await directory.close(); } catch {}
      }
      for (let child = childDirectories.length - 1; child >= 0; child--) stack.push(childDirectories[child]);
    }

    return { items: output, nextCursor, truncated: nextCursor !== null };
  }

  async copy({ srcPath, dstPath, overwrite = true, signal = undefined } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'copy');
    const source = await this._securePath(srcPath, { mustExist: true, signal });
    const destination = await this._securePath(dstPath, { mustExist: false, signal });
    const sourceStat = await fsp.stat(source);
    if (!sourceStat.isFile()) throw badRequest('Local copy currently supports files only.');
    const input = createReadStream(source, signal ? { signal } : undefined);
    const result = await this._writeAtomic(destination, dstPath, input, { overwrite, signal });
    return { ...result, copied: true, atomic: true };
  }

  async move({ srcPath, dstPath, overwrite = true, signal = undefined } = {}) {
    this._assertWritable();
    throwIfAborted(signal, 'move');
    const source = await this._securePath(srcPath, { mustExist: true, signal });
    const destination = await this._securePath(dstPath, { mustExist: false, signal });
    await fsp.mkdir(path.dirname(destination), { recursive: true, mode: this.dirMode });
    await this._securePath(normalizeVfsPath(path.dirname(dstPath)), { mustExist: true, signal });
    if (!overwrite && await this.exists({ path: dstPath, signal })) throw conflict('Destination exists', { path: dstPath });
    try {
      await fsp.rename(source, destination);
    } catch (error) {
      if (error?.code === 'EXDEV') throw notImplemented('Cross-device local move requires the RNFS transfer fallback.', {
        srcPath,
        dstPath,
      });
      throw error;
    }
    if (this.fsync) {
      await fsyncDir(path.dirname(source));
      if (path.dirname(source) !== path.dirname(destination)) await fsyncDir(path.dirname(destination));
    }
    return { ok: 1, atomic: true };
  }

  async _writeAtomic(abs, relPath, stream, { overwrite, signal }) {
    const directory = path.dirname(abs);
    await fsp.mkdir(directory, { recursive: true, mode: this.dirMode });
    await this._securePath(normalizeVfsPath(path.dirname(relPath)), { mustExist: true, signal });
    const temporary = path.join(directory, `.rnfs.${process.pid}.${Date.now()}.${randomId(8)}.tmp`);
    const output = createWriteStream(temporary, { flags: 'wx', mode: this.mode, ...(signal ? { signal } : {}) });
    try {
      await (signal ? pipeline(stream, output, { signal }) : pipeline(stream, output));
      if (this.fsync) await fsyncFile(temporary);
      throwIfAborted(signal, 'commit');
      if (overwrite) {
        await fsp.rename(temporary, abs);
      } else {
        try {
          await fsp.link(temporary, abs);
        } catch (error) {
          if (error?.code === 'EEXIST') throw conflict('Local file already exists', { path: relPath });
          throw error;
        }
        await fsp.unlink(temporary);
      }
      if (this.fsync) await fsyncDir(directory);
      const stat = await fsp.stat(abs);
      return {
        ok: 1,
        path: normalizeVfsPath(relPath),
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        atomic: true,
        durability: this.fsync ? 'file+directory-fsync' : 'rename',
      };
    } catch (error) {
      try { await fsp.rm(temporary, { force: true }); } catch {}
      throw error;
    }
  }

  async _securePath(relPath, options = {}) {
    if (!this.realRoot) await this.boot();
    throwIfAborted(options.signal, 'path-resolution');
    const absolute = this.resolve(relPath);
    const relative = path.relative(this.root, absolute);
    const segments = relative === '' ? [] : relative.split(path.sep).filter(Boolean);
    let current = this.root;

    for (const segment of segments) {
      current = path.join(current, segment);
      let stat;
      try { stat = await fsp.lstat(current); }
      catch (error) {
        if (error?.code === 'ENOENT') {
          if (options.mustExist) throw notFound('Local path not found', { path: relPath });
          break;
        }
        throw error;
      }
      if (stat.isSymbolicLink() && !this.followSymlinks) this._symlinkError(relPath, current);
      const resolved = await fsp.realpath(current);
      if (!inside(this.realRoot, resolved)) {
        throw new RNFSSecurityError('Local path resolves outside the configured mount root.', {
          code: 'RNFS_LOCAL_MOUNT_ESCAPE',
          details: { path: relPath },
        });
      }
    }

    if (options.mustExist) {
      try {
        const resolved = await fsp.realpath(absolute);
        if (!inside(this.realRoot, resolved)) {
          throw new RNFSSecurityError('Local path resolves outside the configured mount root.', {
            code: 'RNFS_LOCAL_MOUNT_ESCAPE',
            details: { path: relPath },
          });
        }
      } catch (error) {
        if (error?.code === 'ENOENT') throw notFound('Local path not found', { path: relPath });
        throw error;
      }
    }
    return absolute;
  }

  _symlinkError(relPath, absolute = null) {
    throw new RNFSSecurityError('Symlinks are disabled for this filesystem mount.', {
      code: 'RNFS_LOCAL_SYMLINK_DENIED',
      details: { path: relPath, component: absolute ? path.basename(absolute) : null },
    });
  }

  _assertWritable() {
    if (this.readOnly) throw readOnly('Local mount is read-only');
  }
}
