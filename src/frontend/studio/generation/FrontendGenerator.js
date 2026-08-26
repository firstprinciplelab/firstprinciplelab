'use strict';

import { mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  applicationFiles,
  artifactFile,
  featureFiles,
  iconFiles,
  patternFiles,
  presetFiles,
  storyFiles,
  themeFiles,
  tokenFiles,
  uiComponentFiles,
  uiLibraryFiles,
} from './FrontendTemplates.js';
import { assertNoSymlinkEscape, frontendError, normalizeIdentifier, safeResolve } from '../support/index.js';

export class FrontendGenerator {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || this.app?.rootPath || this.app?.basePath || process.cwd());
    this.manager = options.manager || null;
    this.config = options.config || {};
  }

  async install(options = {}) {
    const name = options.name || 'Main';
    return this.makeApplication(name, { mode: options.mode || this.config.mode || 'spa', preset: options.preset || 'blank', basePath: options.basePath || this.config.basePath || '/app', uiLibrary: options.uiLibrary !== false, auth: options.auth === true, realtime: options.realtime || 'none', ...options });
  }
  async makeApplication(name, options = {}) { return this._write(`frontend-app:${normalizeIdentifier(name)}`, applicationFiles(name, options), options, { artifact: 'frontend-application', name }); }
  async makeFeature(name, options = {}) { return this._write(`frontend-feature:${normalizeIdentifier(name)}`, featureFiles(name, options), options, { artifact: 'frontend-feature', name }); }
  async makeArtifact(kind, name, options = {}) { const selected = artifactFile(kind, name, options); return this._write(`frontend-${kind}:${normalizeIdentifier(name)}`, { [selected.file]: selected.content }, options, { artifact: kind, name }); }
  async makeUiLibrary(name, options = {}) { return this._write(`frontend-ui-library:${normalizeIdentifier(name)}`, uiLibraryFiles(name, options), options, { artifact: 'ui-library', name }); }
  async makeUiComponent(name, options = {}) { return this._write(`frontend-ui-component:${normalizeIdentifier(name)}`, uiComponentFiles(name, options), options, { artifact: 'ui-component', name }); }
  async makeTheme(name, options = {}) { return this._write(`frontend-theme:${normalizeIdentifier(name)}`, themeFiles(name), options, { artifact: 'theme', name }); }
  async makeToken(name, options = {}) { return this._write(`frontend-token:${normalizeIdentifier(name.replace(/\./g, '-'))}`, tokenFiles(name, options.value), options, { artifact: 'token', name }); }
  async makePattern(name, options = {}) { return this._write(`frontend-pattern:${normalizeIdentifier(name)}`, patternFiles(name), options, { artifact: 'pattern', name }); }
  async makeIcon(name, options = {}) { return this._write(`frontend-icon:${normalizeIdentifier(name)}`, iconFiles(name), options, { artifact: 'icon', name }); }
  async makePreset(name, options = {}) { return this._write(`frontend-preset:${normalizeIdentifier(name)}`, presetFiles(name, options), options, { artifact: 'preset', name }); }
  async makeStory(subject, story = 'default', options = {}) { return this._write(`frontend-story:${normalizeIdentifier(subject)}:${normalizeIdentifier(story)}`, storyFiles(subject, story, options), options, { artifact: 'story', subject, story }); }

  async _write(planName, files, options = {}, metadata = {}) {
    if (!files || Object.keys(files).length === 0) throw frontendError('Frontend generator produced no files.', 'FRONTEND_GENERATION_EMPTY', metadata);
    const manager = this._manager();
    const plan = manager.plan({
      name: planName,
      metadata: { generator: 'rawnode.frontend.studio', schemaVersion: 1, ...metadata },
    });
    for (const [relative, content] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
      await assertNoSymlinkEscape(this.root, path.join(this.root, relative));
      manager.write(plan, relative, content, { overwrite: options.force === true, mode: 0o644 });
    }
    const result = await plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
    return Object.freeze({ ...result, artifact: metadata.artifact || null, generated: Object.keys(files).sort() });
  }

  _manager() {
    if (this.manager) return this.manager;
    this.manager = safeResolve(this.app, 'console.generation') || safeResolve(this.app, 'generation.manager') || new PrimitiveGenerationManager({ root: this.root });
    return this.manager;
  }
}

class PrimitiveGenerationManager {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); }
  plan(options = {}) { return new PrimitivePlan({ root: this.root, ...options }); }
  write(plan, relative, content, options = {}) { plan.write(relative, content, options); return plan; }
}
class PrimitivePlan {
  constructor(options = {}) { this.root = options.root; this.name = options.name || 'frontend-generation'; this.metadata = options.metadata || {}; this.operations = []; }
  write(relative, content, options = {}) {
    const target = path.resolve(this.root, relative);
    const rel = path.relative(this.root, target);
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw frontendError('Generation target escapes application root.', 'FRONTEND_PATH_ESCAPE', { relative });
    const first = rel.split(path.sep)[0];
    if (!['app', 'src', 'config', 'resources', 'routes', 'database', 'storage', 'tests'].includes(first)) throw frontendError(`Generation root [${first}] is not allowed.`, 'FRONTEND_GENERATION_ROOT_DENIED');
    this.operations.push({ type: 'write', target, relative: rel.split(path.sep).join('/'), content: String(content), options });
  }
  async execute(options = {}) {
    const inspected = [];
    for (const operation of this.operations) {
      let before = null;
      try { before = await readFile(operation.target, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      if (before != null && before !== operation.content && operation.options.overwrite !== true) throw frontendError(`Frontend target already exists: ${operation.relative}`, 'FRONTEND_TARGET_EXISTS');
      inspected.push({ type: 'write', relative: operation.relative, action: before == null ? 'create' : before === operation.content ? 'unchanged' : 'replace', bytes: Buffer.byteLength(operation.content) });
    }
    if (options.dryRun === true) return Object.freeze({ ok: true, dryRun: true, name: this.name, metadata: this.metadata, count: inspected.length, operations: Object.freeze(inspected.map(Object.freeze)) });
    const completed = [];
    try {
      for (const operation of this.operations) {
        const entry = inspected.find((item) => item.relative === operation.relative);
        if (entry.action === 'unchanged') continue;
        const before = await readFile(operation.target).catch((error) => error.code === 'ENOENT' ? null : Promise.reject(error));
        await atomicWrite(operation.target, operation.content);
        completed.push({ ...operation, before });
      }
    } catch (error) {
      for (const operation of completed.reverse()) {
        if (operation.before == null) await rm(operation.target, { force: true });
        else await atomicWrite(operation.target, operation.before);
      }
      throw error;
    }
    return Object.freeze({ ok: true, dryRun: false, name: this.name, metadata: this.metadata, count: inspected.length, operations: Object.freeze(inspected.map(Object.freeze)), transactionId: `primitive-${Date.now()}-${randomUUID().slice(0, 8)}` });
  }
}
async function atomicWrite(target, content) {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx', 0o644);
  try { await handle.writeFile(content); await handle.sync(); } finally { await handle.close(); }
  await rename(temporary, target);
}

export default FrontendGenerator;
