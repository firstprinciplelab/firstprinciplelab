'use strict';

import path from 'node:path';
import { readFile, readdir } from 'node:fs/promises';
import EditorCommentThread from './EditorCommentThread.js';
import { atomicWrite, stableStringify } from '../support/index.js';
import { EditorCommentError } from '../errors/EditorStudioError.js';

export class EditorCommentRepository {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = path.resolve(this.root, options.directory || 'storage/framework/editor/comments');
    this.collectionResolver = options.collectionResolver || (() => null);
    this.collectionName = options.collection || 'editor_comments';
    this.requireDurable = options.requireDurable === true;
    this.memory = new Map();
  }
  collection() { try { return this.collectionResolver?.(this.collectionName) || null; } catch { return null; } }
  async save(input, options = {}) {
    const thread = EditorCommentThread.create(input);
    const collection = this.collection();
    if (collection?.updateOne) { await collection.updateOne({ id: thread.id, tenantId: thread.tenantId }, { $set: thread.toJSON() }, { upsert: true, session: options.session }); return thread; }
    if (this.requireDurable && options.allowFilesystem !== true) throw new EditorCommentError('A durable editor comment repository is required.', { code: 'EDITOR_COMMENT_DURABLE_STORE_REQUIRED' });
    this.memory.set(thread.id, thread);
    await atomicWrite(this.fileFor(thread.id), `${stableStringify(thread.toJSON(), 2)}\n`, { mode: 0o600 });
    return thread;
  }
  async find(id, options = {}) {
    const collection = this.collection();
    if (collection?.findOne) { const record = await collection.findOne({ id: String(id), ...(options.tenantId ? { tenantId: options.tenantId } : {}) }); return record ? EditorCommentThread.create(record) : null; }
    if (this.memory.has(String(id))) return this.memory.get(String(id));
    try { return EditorCommentThread.create(JSON.parse(await readFile(this.fileFor(id), 'utf8'))); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  async list(documentId, options = {}) {
    const collection = this.collection();
    if (collection?.find) { const cursor = collection.find({ documentId: String(documentId), ...(options.state ? { state: options.state } : {}), ...(options.tenantId ? { tenantId: options.tenantId } : {}) }).sort?.({ updatedAt: -1 }).limit?.(Math.min(Number(options.limit) || 1000, 10_000)); return (await cursor.toArray?.() || []).map(EditorCommentThread.create); }
    const output = [];
    for (const thread of this.memory.values()) if (thread.documentId === String(documentId) && (!options.state || thread.state === options.state)) output.push(thread);
    for (const file of await this.files()) { try { const thread = EditorCommentThread.create(JSON.parse(await readFile(file, 'utf8'))); if (thread.documentId === String(documentId) && (!options.state || thread.state === options.state) && !output.some((item) => item.id === thread.id)) output.push(thread); } catch {} }
    return output.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, Math.min(Number(options.limit) || 1000, 10_000));
  }
  fileFor(id) { return path.join(this.directory, `${String(id).replace(/[^a-zA-Z0-9._-]/g, '_')}.json`); }
  async files() { try { return (await readdir(this.directory, { withFileTypes: true })).filter((entry) => entry.isFile() && entry.name.endsWith('.json')).map((entry) => path.join(this.directory, entry.name)); } catch (error) { if (error.code === 'ENOENT') return []; throw error; } }
  async health() { const collection = this.collection(); return { ok: !!collection || !this.requireDurable, driver: collection ? 'rawmongo' : 'filesystem', count: this.memory.size }; }
}
export default EditorCommentRepository;
