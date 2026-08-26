'use strict';

import { mkdir, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { sha256, stableStringify } from '../support/index.js';

export class FrontendSnapshotManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.directory = path.resolve(this.root, options.directory || 'storage/framework/frontend/snapshots');
  }
  async compare(subject, story, value, options = {}) {
    const file = this.path(subject, story);
    const normalized = normalize(value);
    const serialized = `${stableStringify(normalized, 2)}\n`;
    let current = null;
    try { current = await readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (options.update === true || current == null) {
      await mkdir(path.dirname(file), { recursive: true });
      await import('node:fs/promises').then(({ writeFile }) => writeFile(file, serialized));
      return Object.freeze({ ok: true, updated: true, created: current == null, file: relative(this.root, file), sha256: sha256(serialized) });
    }
    return Object.freeze({ ok: current === serialized, updated: false, file: relative(this.root, file), expectedSha256: sha256(current), actualSha256: sha256(serialized) });
  }
  async list() {
    const output = [];
    const walk = async (directory) => { let entries; try { entries = await readdir(directory, { withFileTypes: true }); } catch (error) { if (error.code === 'ENOENT') return; throw error; } for (const entry of entries) { const absolute = path.join(directory, entry.name); if (entry.isDirectory()) await walk(absolute); else if (entry.isFile() && entry.name.endsWith('.json')) output.push(relative(this.root, absolute)); } };
    await walk(this.directory); return output.sort();
  }
  async clear() { await rm(this.directory, { recursive: true, force: true }); return { ok: true, cleared: relative(this.root, this.directory) }; }
  path(subject, story) { return path.join(this.directory, safe(subject), `${safe(story || 'default')}.json`); }
}
function normalize(value) {
  const clone = JSON.parse(stableStringify(value));
  const scrub = (item) => { if (Array.isArray(item)) return item.map(scrub); if (!item || typeof item !== 'object') return item; const output = {}; for (const [key, child] of Object.entries(item)) { if (/generatedAt|timestamp|durationMs|buildId|transactionId|requestId|correlationId/i.test(key)) continue; output[key] = scrub(child); } return output; };
  return scrub(clone);
}
function safe(value) { return String(value || 'snapshot').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'snapshot'; }
function relative(root, file) { return path.relative(root, file).split(path.sep).join('/'); }
export default FrontendSnapshotManager;
