'use strict';

import path from 'node:path';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import PublishedDocumentSnapshot from '../contracts/PublishedDocumentSnapshot.js';
import { atomicWrite, kebab, safeError, stableStringify } from '../support/index.js';
import { EditorPublicationError } from '../errors/EditorStudioError.js';

export class EditorPublicationRepository {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = path.resolve(this.root, options.directory || 'storage/framework/editor/publications');
    this.collectionResolver = options.collectionResolver || (() => null);
    this.collectionName = options.collection || 'editor_publications';
    this.requireDurable = options.requireDurable === true;
    this.memory = new Map();
  }

  collection() {
    try { return this.collectionResolver?.(this.collectionName) || null; } catch { return null; }
  }

  async save(snapshotInput, options = {}) {
    const snapshot = PublishedDocumentSnapshot.create(snapshotInput);
    const collection = this.collection();
    if (collection) {
      const record = snapshot.toJSON();
      if (typeof collection.updateOne === 'function') {
        await collection.updateOne({ id: record.id, tenant_id: record.tenantId }, { $set: record }, { upsert: true, session: options.session });
        return snapshot;
      }
      if (typeof collection.insertOne === 'function') { await collection.insertOne(record, { session: options.session }); return snapshot; }
    }
    if (this.requireDurable && options.allowFilesystem !== true) throw new EditorPublicationError('A durable publication repository is required.', { code: 'EDITOR_PUBLICATION_DURABLE_STORE_REQUIRED' });
    this.memory.set(snapshot.id, snapshot);
    const file = this.fileFor(snapshot);
    await mkdir(path.dirname(file), { recursive: true });
    await atomicWrite(file, `${stableStringify(snapshot.toJSON(), 2)}\n`, { mode: 0o600 });
    return snapshot;
  }

  async find(id, options = {}) {
    const collection = this.collection();
    if (collection?.findOne) {
      const record = await collection.findOne({ id: String(id), ...(options.tenantId ? { tenantId: options.tenantId } : {}) });
      return record ? PublishedDocumentSnapshot.create(record) : null;
    }
    if (this.memory.has(String(id))) return this.memory.get(String(id));
    for (const file of await this.files()) {
      try { const record = JSON.parse(await readFile(file, 'utf8')); if (record.id === String(id)) return PublishedDocumentSnapshot.create(record); }
      catch {}
    }
    return null;
  }

  async list(options = {}) {
    const collection = this.collection();
    if (collection?.find) {
      const cursor = collection.find(filter(options)).sort?.({ publishedAt: -1 }).limit?.(Math.min(Number(options.limit) || 100, 10_000));
      const records = await cursor.toArray?.() || [];
      return records.map(PublishedDocumentSnapshot.create);
    }
    const output = [];
    for (const file of await this.files()) {
      try {
        const record = JSON.parse(await readFile(file, 'utf8'));
        if (matches(record, options)) output.push(PublishedDocumentSnapshot.create(record));
      } catch {}
    }
    output.sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
    return output.slice(0, Math.min(Number(options.limit) || 100, 10_000));
  }

  async latest(documentId, options = {}) { return (await this.list({ ...options, documentId, limit: 1 }))[0] || null; }
  async setStatus(id, status, options = {}) {
    const current = await this.find(id, options);
    if (!current) return null;
    const next = new PublishedDocumentSnapshot({ ...current.toJSON(), status: String(status), metadata: { ...current.metadata, statusChangedAt: new Date().toISOString(), statusReason: options.reason || null } });
    return this.save(next, { ...options, allowFilesystem: true });
  }
  async health() { const collection = this.collection(); return { ok: !!collection || !this.requireDurable, driver: collection ? 'rawmongo' : 'filesystem', directory: this.directory, memoryEntries: this.memory.size }; }

  fileFor(snapshot) { return path.join(this.directory, kebab(snapshot.documentId), `${snapshot.publishedAt.replace(/[:.]/g, '-')}-${kebab(snapshot.id)}.json`); }
  async files() { const output = []; async function walk(directory) { let entries; try { entries = await readdir(directory, { withFileTypes: true }); } catch (error) { if (error.code === 'ENOENT') return; throw error; } for (const entry of entries) { const absolute = path.join(directory, entry.name); if (entry.isDirectory()) await walk(absolute); else if (entry.isFile() && entry.name.endsWith('.json')) output.push(absolute); } } await walk(this.directory); return output; }
}
function filter(options) { return Object.fromEntries(Object.entries({ documentId: options.documentId, definitionId: options.definitionId, status: options.status, tenantId: options.tenantId, workspaceId: options.workspaceId }).filter(([, value]) => value != null)); }
function matches(record, options) { return Object.entries(filter(options)).every(([key, value]) => String(record[key]) === String(value)); }
export default EditorPublicationRepository;
