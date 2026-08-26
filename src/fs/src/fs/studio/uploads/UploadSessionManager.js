'use strict';

import path from 'node:path';
import { readdir, readFile, rm } from 'node:fs/promises';
import UploadSession from './UploadSession.js';
import { atomicWrite, ensureInside, normalizeRelative, parseDuration, safeError } from '../support/index.js';
import { StorageStudioConfigurationError, StorageUploadStateError } from '../errors/StorageStudioError.js';

const ID_RE = /^[A-Za-z0-9_.:-]{8,200}$/;

export class UploadSessionManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = normalizeRelative(options.directory || 'storage/framework/storage/upload-sessions');
    this.ttlMs = parseDuration(options.ttlMs, 24 * 60 * 60 * 1000);
    this.maxSessions = Math.max(1, Number(options.maxSessions || 100_000));
    this.collection = options.collection || null;
  }

  async create(input = {}) {
    const expiresAt = input.expiresAt || (this.ttlMs > 0 ? new Date(Date.now() + this.ttlMs).toISOString() : null);
    const session = UploadSession.create({ ...input, expiresAt });
    if (!ID_RE.test(session.id)) throw new StorageStudioConfigurationError('Upload session ID is invalid.');
    await this.save(session, { createOnly: true });
    return session;
  }

  async save(input, options = {}) {
    const session = UploadSession.create(input);
    if (this.collection) {
      if (options.createOnly && typeof this.collection.insertOne === 'function') await this.collection.insertOne(session.toJSON());
      else if (typeof this.collection.updateOne === 'function') await this.collection.updateOne({ id: session.id }, { $set: session.toJSON() }, { upsert: true });
      return session;
    }
    const file = this.file(session.id);
    if (options.createOnly) {
      try { await readFile(file); throw new StorageUploadStateError(`Upload session [${session.id}] already exists.`); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    await atomicWrite(file, `${JSON.stringify(session.toJSON(), null, 2)}\n`, { root: this.root, mode: 0o600 });
    return session;
  }

  async get(id, options = {}) {
    this.assertId(id);
    let record = null;
    if (this.collection?.findOne) record = await this.collection.findOne({ id: String(id) });
    else {
      try { record = JSON.parse(await readFile(this.file(id), 'utf8')); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    if (!record) {
      if (options.required === false) return null;
      throw new StorageUploadStateError(`Upload session [${id}] was not found.`, { code: 'STORAGE_UPLOAD_NOT_FOUND', status: 404 });
    }
    let session = UploadSession.create(record);
    if (session.expired && !session.terminal) { session = session.transition('expired'); await this.save(session); }
    return session;
  }

  async transition(id, status, patch = {}) { const current = await this.get(id); const next = current.transition(status, patch); await this.save(next); return next; }
  async addPart(id, part) { const current = await this.get(id); const next = current.withPart(Object.freeze({ ...part })); await this.save(next); return next; }
  async complete(id, result = {}) {
    let current = await this.get(id);
    if (current.terminal) return current;
    if (current.status === 'created') current = current.transition('uploaded');
    else if (current.status === 'uploading') current = current.transition('uploaded');
    if (current.status === 'uploaded') current = current.transition('verifying');
    if (current.status === 'verifying') current = current.transition('completed', { result });
    else current = new UploadSession({ ...current.toJSON(), result, updatedAt: new Date().toISOString() });
    await this.save(current);
    return current;
  }
  async fail(id, error) { const current = await this.get(id); const next = current.terminal ? current : current.transition('failed', { error: safeError(error) }); await this.save(next); return next; }
  async abort(id, result = {}) { const current = await this.get(id); if (current.terminal) return current; const next = current.transition('aborted', { result }); await this.save(next); return next; }

  async list(options = {}) {
    const limit = Math.max(1, Math.min(10_000, Number(options.limit || 100)));
    let records = [];
    if (this.collection?.find) {
      const cursor = this.collection.find(options.status ? { status: options.status } : {}).sort?.({ createdAt: -1 }).limit?.(limit);
      records = await cursor?.toArray?.() || [];
    } else {
      const directory = ensureInside(this.root, path.join(this.root, this.directory), 'upload sessions');
      let names = [];
      try { names = await readdir(directory); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      for (const name of names.filter((item) => item.endsWith('.json')).sort().reverse()) {
        if (records.length >= limit) break;
        try { const item = JSON.parse(await readFile(path.join(directory, name), 'utf8')); if (!options.status || item.status === options.status) records.push(item); } catch {}
      }
    }
    return records.map((record) => UploadSession.create(record));
  }

  async expired(options = {}) { return (await this.list({ limit: options.limit || 10_000 })).filter((session) => session.expired || session.status === 'expired'); }

  async prune(options = {}) {
    const olderThanMs = parseDuration(options.olderThan, this.ttlMs || 86_400_000);
    const cutoff = Date.now() - olderThanMs;
    const candidates = (await this.list({ limit: options.limit || 10_000 })).filter((session) => session.terminal && Date.parse(session.updatedAt) <= cutoff);
    if (options.apply !== true) return { ok: true, dryRun: true, count: candidates.length, sessions: candidates.map((session) => session.id) };
    let removed = 0;
    for (const session of candidates) {
      if (this.collection?.deleteOne) await this.collection.deleteOne({ id: session.id });
      else await rm(this.file(session.id), { force: true });
      removed += 1;
    }
    return { ok: true, dryRun: false, count: removed };
  }

  file(id) { this.assertId(id); return ensureInside(this.root, path.join(this.root, this.directory, `${id}.json`), 'upload session file'); }
  assertId(id) { if (!ID_RE.test(String(id || ''))) throw new StorageStudioConfigurationError('Upload session ID is invalid.'); }
}

export default UploadSessionManager;
