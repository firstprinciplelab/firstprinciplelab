'use strict';

import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export class FrontendFileConflictError extends Error {
  constructor(file) {
    super(`Refusing to overwrite existing frontend file: ${file}`);
    this.name = 'FrontendFileConflictError';
    this.code = 'RAWNODE_FRONTEND_FILE_EXISTS';
    this.file = file;
  }
}

export class FrontendFilesystem {
  constructor({ root = process.cwd(), dryRun = false, force = false, logger = console } = {}) {
    this.root = path.resolve(root);
    this.dryRun = Boolean(dryRun);
    this.force = Boolean(force);
    this.logger = logger;
    this.operations = [];
  }

  resolve(relativePath) {
    const relative = String(relativePath).replace(/\\/g, '/').replace(/^\/+/, '');
    if (!relative || relative.split('/').some((segment) => segment === '..')) {
      throw new Error(`Unsafe frontend path: ${relativePath}`);
    }
    const absolute = path.resolve(this.root, relative);
    const prefix = `${this.root}${path.sep}`;
    if (absolute !== this.root && !absolute.startsWith(prefix)) {
      throw new Error(`Frontend path escaped project root: ${relativePath}`);
    }
    return absolute;
  }

  async exists(relativePath) {
    try { await stat(this.resolve(relativePath)); return true; }
    catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
  }

  async read(relativePath, fallback = null) {
    try { return await readFile(this.resolve(relativePath), 'utf8'); }
    catch (error) { if (error?.code === 'ENOENT') return fallback; throw error; }
  }

  async write(relativePath, content, { force = this.force, mode = 0o644 } = {}) {
    const normalized = String(content).replace(/\r\n/g, '\n');
    const absolute = this.resolve(relativePath);
    const existed = await this.exists(relativePath);
    if (existed && !force) throw new FrontendFileConflictError(relativePath);

    const operation = {
      type: existed ? 'replace' : 'create',
      path: relativePath,
      bytes: Buffer.byteLength(normalized),
      sha256: crypto.createHash('sha256').update(normalized).digest('hex'),
    };
    this.operations.push(operation);
    if (this.dryRun) return operation;

    await mkdir(path.dirname(absolute), { recursive: true });
    const temporary = `${absolute}.rawnode-${process.pid}-${crypto.randomUUID()}.tmp`;
    await writeFile(temporary, normalized, { encoding: 'utf8', mode });
    await rename(temporary, absolute);
    return operation;
  }

  async appendUnique(relativePath, marker, content) {
    const existing = await this.read(relativePath, '');
    if (existing.includes(marker)) return { type: 'skip', path: relativePath, reason: 'marker-exists' };
    const separator = existing && !existing.endsWith('\n') ? '\n' : '';
    return this.write(relativePath, `${existing}${separator}${content}`, { force: true });
  }

  async remove(relativePath) {
    const operation = { type: 'remove', path: relativePath };
    this.operations.push(operation);
    if (!this.dryRun) await rm(this.resolve(relativePath), { recursive: true, force: true });
    return operation;
  }

  snapshot() {
    return Object.freeze({
      root: this.root,
      dryRun: this.dryRun,
      force: this.force,
      operations: Object.freeze(this.operations.map((item) => Object.freeze({ ...item }))),
    });
  }
}
