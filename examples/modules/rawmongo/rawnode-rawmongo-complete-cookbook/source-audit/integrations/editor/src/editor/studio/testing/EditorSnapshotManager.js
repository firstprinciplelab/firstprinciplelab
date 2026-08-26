'use strict';

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { atomicWrite, sha256, stableStringify } from '../support/index.js';

export class EditorSnapshotManager {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); this.directory = path.resolve(this.root, options.directory || 'tests/Editor/__snapshots__'); }
  file(definition, story = 'default') { return path.join(this.directory, `${slug(definition)}.${slug(story)}.json`); }
  normalize(rendered) {
    const value = rendered?.toJSON?.() || rendered || {};
    return { definition: value.definition, story: value.story, document: normalizeDocument(value.document), formats: value.formats, manifest: value.manifest ? { id: value.manifest.id, version: value.manifest.version, fingerprint: value.manifest.fingerprint } : null, report: value.report, bytes: value.bytes };
  }
  async compare(definition, story, rendered, options = {}) {
    const file = this.file(definition, story);
    const current = this.normalize(rendered);
    const content = `${stableStringify(current, 2)}\n`;
    let expected = null;
    try { expected = await readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (options.update === true || expected == null) { await atomicWrite(file, content); return { ok: true, updated: true, file: path.relative(this.root, file).split(path.sep).join('/'), sha256: sha256(content) }; }
    return { ok: expected === content, updated: false, file: path.relative(this.root, file).split(path.sep).join('/'), expectedSha256: sha256(expected), actualSha256: sha256(content) };
  }
}
function normalizeDocument(document = {}) { const { createdAt, updatedAt, ...stable } = document; return stable; }
function slug(value) { return String(value || '').replace(/Editor$/, '').replace(/([a-z])([A-Z])/g, '$1-$2').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase(); }
export default EditorSnapshotManager;
