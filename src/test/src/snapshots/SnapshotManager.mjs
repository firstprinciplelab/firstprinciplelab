'use strict';

import path from 'node:path';
import { mkdir, readFile, open, rename, rm } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { ensureWithin } from '../internal/paths.mjs';

function parseLegacyText(text) {
  const records = Object.create(null);
  for (const chunk of String(text || '').split('\n---\n')) {
    const lines = chunk.split('\n');
    const head = lines.shift();
    if (head?.startsWith('> ')) records[head.slice(2)] = lines.join('\n');
  }
  return records;
}

function parseDocument(text) {
  if (!text) return { schemaVersion: 1, snapshots: Object.create(null) };
  try {
    const value = JSON.parse(text);
    if (value && value.schemaVersion === 1 && value.snapshots && typeof value.snapshots === 'object') return value;
    if (value && typeof value === 'object' && !Array.isArray(value)) return { schemaVersion: 1, snapshots: value };
  } catch {}
  return { schemaVersion: 1, snapshots: parseLegacyText(text) };
}

async function atomicWrite(file, content) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  const handle = await open(temporary, 'w', 0o600);
  try {
    await handle.writeFile(content, 'utf8');
    await handle.sync();
  } finally { await handle.close(); }
  try {
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

export class SnapshotManager {
  constructor(configuration) {
    this.config = configuration.snapshots;
    this.security = configuration.security;
    this.cache = new Map();
    this.stats = { matched: 0, added: 0, updated: 0, failed: 0, pruned: 0 };
  }

  pathFor(testFile) {
    const root = path.dirname(path.resolve(testFile));
    const extension = String(this.config.extension || '.snap.json');
    if (!extension || extension.includes('/') || extension.includes('\\') || extension.includes('\0')) {
      const error = new Error('Snapshot extension must be a file extension without path separators.');
      error.code = 'RNT_SNAPSHOT_PATH_INVALID';
      throw error;
    }
    const directory = path.resolve(root, String(this.config.directory || '__snapshots__'));
    const file = path.join(directory, `${path.basename(testFile)}${extension}`);
    return ensureWithin(root, file);
  }

  async load(testFile) {
    const file = this.pathFor(testFile);
    if (this.cache.has(file)) return this.cache.get(file);
    let text = '';
    try { text = await readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    let document = parseDocument(text);
    if (!Object.keys(document.snapshots || {}).length && this.config.legacyRead !== false) {
      const legacy = path.join(path.dirname(testFile), '__snapshots__', `${path.basename(testFile)}.snap`);
      try { document = { schemaVersion: 1, snapshots: parseLegacyText(await readFile(legacy, 'utf8')) }; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    const loaded = { file, document };
    this.cache.set(file, loaded);
    return loaded;
  }

  async prepare(testFile) {
    const loaded = await this.load(testFile);
    return {
      file: loaded.file,
      records: loaded.document.snapshots,
      update: this.config.update === true,
      maxBytes: this.security.maxSnapshotBytes,
    };
  }

  async commit(transaction) {
    if (!transaction) return;
    for (const key of Object.keys(this.stats)) this.stats[key] += transaction.stats?.[key] || 0;
    if (!this.config.update && !this.config.prune) return;
    let loaded = transaction.file ? this.cache.get(transaction.file) : null;
    if (!loaded && transaction.testFile) loaded = await this.load(transaction.testFile);
    if (!loaded && transaction.file) {
      let text = '';
      try { text = await readFile(transaction.file, 'utf8'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      loaded = { file: transaction.file, document: parseDocument(text) };
      this.cache.set(transaction.file, loaded);
    }
    if (!loaded) throw new Error('Snapshot transaction is missing both file and testFile.');
    const records = { ...(transaction.records || {}) };
    if (this.config.prune) {
      const used = new Set(transaction.used || []);
      for (const key of Object.keys(records)) {
        if (!used.has(key)) { delete records[key]; this.stats.pruned++; }
      }
    }
    loaded.document = {
      schemaVersion: 1,
      generatedBy: 'rawnode-test',
      snapshots: Object.fromEntries(Object.entries(records).sort(([a], [b]) => a.localeCompare(b))),
    };
    if (Object.keys(records).length === 0 && this.config.prune) {
      await rm(loaded.file, { force: true });
      return;
    }
    await atomicWrite(loaded.file, `${JSON.stringify(loaded.document, null, 2)}\n`);
  }
}
