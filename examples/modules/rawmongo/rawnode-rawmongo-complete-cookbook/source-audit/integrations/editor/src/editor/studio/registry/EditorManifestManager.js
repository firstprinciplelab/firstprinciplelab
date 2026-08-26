'use strict';

import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import EditorManifestCompiler from '../compiler/EditorManifestCompiler.js';
import { atomicWrite, sha256, stableStringify, walkFiles } from '../support/index.js';
import { EditorManifestError } from '../errors/EditorStudioError.js';

export class EditorManifestManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.path = path.resolve(this.root, options.path || 'storage/framework/editor/manifests/editor-manifest.json');
    this.registry = options.registry;
    this.stories = options.stories;
    this.compiler = options.compiler;
    this.logger = options.logger || console;
  }

  async build(options = {}) {
    await this.registry?.discover?.({ refresh: options.refresh === true });
    const definitions = this.registry?.classes?.().map((Definition) => new Definition()) || [];
    const compiler = new EditorManifestCompiler({ compiler: this.compiler });
    const manifest = compiler.compile(definitions, { generatedAt: new Date().toISOString(), strictClient: options.strictClient === true });
    const sources = await this.sourceChecksums();
    const complete = { ...manifest, sources, stories: options.includeStories === false ? [] : await this.storyChecksums(), packageFingerprint: sha256(stableStringify({ definitions: manifest.definitions, sources })) };
    if (options.write !== false) await atomicWrite(this.path, `${stableStringify(complete, 2)}\n`);
    return Object.freeze(complete);
  }

  async load(options = {}) {
    try { return JSON.parse(await readFile(this.path, 'utf8')); }
    catch (error) { if (error?.code === 'ENOENT' && options.required !== true) return null; throw new EditorManifestError(`Editor Studio manifest is unavailable at [${this.path}].`, { code: 'EDITOR_MANIFEST_MISSING', cause: error }); }
  }

  async verify(options = {}) {
    const expected = await this.load({ required: options.required === true });
    if (!expected) return { ok: options.required !== true, missing: true, path: this.path, mismatches: [] };
    const current = await this.build({ write: false, includeStories: expected.stories?.length > 0, refresh: options.refresh === true });
    const mismatches = [];
    if (expected.packageFingerprint !== current.packageFingerprint) mismatches.push({ field: 'packageFingerprint', expected: expected.packageFingerprint, actual: current.packageFingerprint });
    const byPath = new Map((expected.sources || []).map((entry) => [entry.path, entry.sha256]));
    for (const entry of current.sources || []) if (byPath.get(entry.path) !== entry.sha256) mismatches.push({ field: 'source', path: entry.path, expected: byPath.get(entry.path) || null, actual: entry.sha256 });
    return Object.freeze({ ok: mismatches.length === 0, path: this.path, fingerprint: current.packageFingerprint, mismatches: Object.freeze(mismatches), expected, current });
  }

  async sourceChecksums() {
    const roots = [this.registry?.directory].filter(Boolean);
    const output = [];
    for (const root of roots) for (const file of await walkFiles(root, { extensions: ['.js', '.mjs'] })) {
      const bytes = await readFile(file);
      const info = await stat(file);
      output.push(Object.freeze({ path: path.relative(this.root, file).split(path.sep).join('/'), sha256: sha256(bytes), bytes: bytes.length, mtimeMs: Math.trunc(info.mtimeMs) }));
    }
    return Object.freeze(output.sort((a, b) => a.path.localeCompare(b.path)));
  }

  async storyChecksums() {
    const entries = await this.stories?.list?.() || [];
    const output = [];
    for (const entry of entries) {
      const file = path.resolve(this.root, this.stories.directory, entry.path);
      const bytes = await readFile(file);
      output.push(Object.freeze({ definition: entry.definition, name: entry.name, path: path.relative(this.root, file).split(path.sep).join('/'), sha256: sha256(bytes), bytes: bytes.length }));
    }
    return Object.freeze(output.sort((a, b) => a.path.localeCompare(b.path)));
  }
}
export default EditorManifestManager;
