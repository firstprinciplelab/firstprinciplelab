'use strict';

import path from 'node:path';
import { readFile, rm } from 'node:fs/promises';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';
import { assertNoSymlinkEscape, atomicWrite, ensureInside, fileExists, kebab, normalizeRelative, pascal, title } from '../support/index.js';

export class StorageGenerator {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.generation = options.generation || null;
    this.paths = Object.freeze({
      assets: options.assetsPath || 'app/Storage/Assets',
      collections: options.collectionsPath || 'app/Storage/Collections',
      drivers: options.driversPath || 'app/Storage/Drivers',
      policies: options.policiesPath || 'app/Storage/Policies',
      pipelines: options.pipelinesPath || 'app/Storage/Pipelines',
      listeners: options.listenersPath || 'app/Storage/Listeners',
      controllers: options.controllersPath || 'app/Http/Controllers/Storage',
      views: options.viewsPath || 'resources/views/storage',
      stories: options.storiesPath || 'resources/storage/stories',
      tests: options.testsPath || 'tests/Storage',
    });
  }

  async makeAsset(name, options = {}) {
    const n = normalizeAssetName(name, options);
    const all = options.all === true;
    const writes = [[`${this.paths.assets}/${n.typeDirectory}/${n.relativeClass}.js`, assetTemplate(n, options)]];
    if (all || options.policy) writes.push([`${this.paths.policies}/${n.policyClass}.js`, policyTemplate(n)]);
    if (all || options.pipeline) writes.push([`${this.paths.pipelines}/${n.pipelineClass}.js`, pipelineTemplate(n)]);
    if (all || options.listener) writes.push([`${this.paths.listeners}/Handle${n.className}Admitted.js`, listenerTemplate(n)]);
    if (all || options.view) writes.push(...await this.assetViewWrites(n));
    if (all || options.story) for (const story of ['default', 'oversized', 'invalid-content-type', 'duplicate-content']) writes.push([`${this.paths.stories}/${n.slug}/${story}.js`, storyTemplate(n, story)]);
    if (all || options.test) writes.push([`${this.paths.tests}/${n.className}.test.js`, testTemplate(n)]);
    return this.execute(`make:storage-asset:${n.className}`, writes, options);
  }

  async makeCollection(name, options = {}) {
    const className = suffix(pascal(name), 'Collection');
    const slug = kebab(className.replace(/Collection$/, ''));
    return this.execute(`make:storage-collection:${className}`, [[`${this.paths.collections}/${className}.js`, collectionTemplate(className, slug, options)]], options);
  }
  async makeDriver(name, options = {}) {
    const className = suffix(pascal(name), 'Driver');
    return this.execute(`make:storage-driver:${className}`, [[`${this.paths.drivers}/${className}.js`, driverTemplate(className, options)]], options);
  }
  async makePolicy(name, options = {}) {
    const className = suffix(pascal(name), 'Policy');
    const n = normalizeAssetName(className.replace(/Policy$/, ''), options);
    n.policyClass = className;
    return this.execute(`make:storage-policy:${className}`, [[`${this.paths.policies}/${className}.js`, policyTemplate(n)]], options);
  }
  async makePipeline(name, options = {}) {
    const className = suffix(pascal(name), 'Pipeline');
    const n = normalizeAssetName(className.replace(/Pipeline$/, ''), options);
    n.pipelineClass = className;
    return this.execute(`make:storage-pipeline:${className}`, [[`${this.paths.pipelines}/${className}.js`, pipelineTemplate(n)]], options);
  }
  async makeView(name, options = {}) {
    const slug = kebab(name);
    if (!slug) throw new StorageStudioConfigurationError('Storage view name is required.');
    const format = String(options.format || 'asset').toLowerCase();
    const supported = new Set(['asset', 'browser', 'upload', 'report', 'markdown']);
    if (!supported.has(format)) throw new StorageStudioConfigurationError(`Unsupported storage view format [${format}].`);
    const ext = format === 'markdown' ? 'md' : 'rnv';
    const folder = format === 'asset' ? 'assets' : format === 'upload' ? 'uploads' : format === 'markdown' || format === 'report' ? 'reports' : 'browser';
    return this.execute(`make:storage-view:${slug}`, [[`${this.paths.views}/${folder}/${slug}.${ext}`, storageViewTemplate(slug, format)]], options);
  }
  async makeLayout(name = 'asset', options = {}) {
    const slug = kebab(name);
    return this.execute(`make:storage-layout:${slug}`, [[`${this.paths.views}/layouts/${slug}.rnv`, layoutTemplate(slug)]], options);
  }
  async makeComponent(name, options = {}) {
    const slug = kebab(name);
    if (!slug) throw new StorageStudioConfigurationError('Storage component name is required.');
    return this.execute(`make:storage-component:${slug}`, [[`${this.paths.views}/components/${slug}.rnv`, componentTemplate(slug)]], options);
  }
  async makeStory(definition, story = 'default', options = {}) {
    const n = normalizeAssetName(definition, options);
    const id = kebab(story || 'default');
    return this.execute(`make:storage-story:${n.slug}:${id}`, [[`${this.paths.stories}/${n.slug}/${id}.js`, storyTemplate(n, id)]], options);
  }
  async makeController(name, options = {}) {
    const className = suffix(pascal(name), 'Controller');
    return this.execute(`make:storage-controller:${className}`, [[`${this.paths.controllers}/${className}.js`, controllerTemplate(className)]], options);
  }
  async makeListener(name, options = {}) {
    const className = suffix(pascal(name), 'Listener');
    return this.execute(`make:storage-listener:${className}`, [[`${this.paths.listeners}/${className}.js`, genericListenerTemplate(className, options.event || 'storage:asset:admitted')]], options);
  }

  async assetViewWrites(n) {
    const writes = [
      [`${this.paths.views}/assets/${n.slug}.rnv`, storageViewTemplate(n.slug, 'asset')],
      [`${this.paths.views}/reports/${n.slug}.md`, storageViewTemplate(n.slug, 'markdown')],
    ];
    const layout = `${this.paths.views}/layouts/asset.rnv`;
    const absolute = ensureInside(this.root, path.join(this.root, layout), 'storage layout');
    if (!await fileExists(absolute)) writes.unshift([layout, layoutTemplate('asset')]);
    return writes;
  }

  async execute(label, writes, options = {}) {
    const normalized = [];
    for (const [relative, content] of writes) {
      const target = normalizeRelative(relative);
      const absolute = ensureInside(this.root, path.join(this.root, target), 'generated storage file');
      await assertNoSymlinkEscape(this.root, absolute);
      normalized.push([target, String(content)]);
    }
    if (this.generation?.plan && typeof this.generation.write === 'function') {
      const plan = this.generation.plan(label, { metadata: { generator: label.split(':').slice(0, 2).join(':'), module: 'storage.studio' } });
      for (const [relative, content] of normalized) this.generation.write(plan, relative, content, { overwrite: options.force === true, force: options.force === true, mode: 0o644 });
      return plan.execute({ dryRun: options.dryRun === true, diff: options.diff !== false });
    }
    return executeLocalPlan(this.root, label, normalized, options);
  }
}

export function normalizeAssetName(name, options = {}) {
  const rawName = String(name || '').replace(/\\/g, '/').trim();
  if (!rawName || rawName.includes('\0') || path.posix.isAbsolute(rawName)) throw new StorageStudioConfigurationError('Storage asset name is invalid.', { code: 'STORAGE_GENERATION_NAME_INVALID' });
  const parts = rawName.split('/');
  if (parts.some((part) => part === '.' || part === '..')) throw new StorageStudioConfigurationError('Storage asset name may not contain traversal segments.', { code: 'STORAGE_GENERATION_PATH_TRAVERSAL' });
  const base = pascal(parts.pop());
  const type = String(options.type || inferType(base)).toLowerCase();
  const suffixName = type === 'image' ? 'Image' : type === 'video' ? 'Video' : type === 'document' ? 'Document' : type === 'audio' ? 'Audio' : 'File';
  const className = base.endsWith(suffixName) || /(?:Asset|Image|Video|Document|File)$/.test(base) ? base : `${base}${suffixName}`;
  const namespaces = parts.filter(Boolean).map(pascal);
  const slug = kebab(className);
  return { className, relativeClass: [...namespaces, className].join('/'), namespaces, slug, human: title(slug), type, typeDirectory: type === 'image' ? 'Images' : type === 'video' ? 'Videos' : type === 'document' ? 'Documents' : type === 'audio' ? 'Audio' : 'Files', policyClass: `${className}Policy`, pipelineClass: `${className}AdmissionPipeline`, disk: options.disk || (type === 'document' ? 'private' : 'public'), visibility: options.visibility || (type === 'document' ? 'private' : 'public') };
}
function inferType(value) { if (/Image$/i.test(value)) return 'image'; if (/Video$/i.test(value)) return 'video'; if (/Document|Pdf$/i.test(value)) return 'document'; if (/Audio$/i.test(value)) return 'audio'; return 'file'; }
function suffix(value, ending) { return value.endsWith(ending) ? value : `${value}${ending}`; }

async function executeLocalPlan(root, label, writes, options) {
  const changes = [];
  for (const [relative, content] of writes) {
    const absolute = ensureInside(root, path.join(root, relative), 'generated storage file');
    const before = await fileExists(absolute) ? await readFile(absolute, 'utf8') : null;
    if (before !== null && options.force !== true) throw new StorageStudioConfigurationError(`File already exists: ${relative}`, { code: 'STORAGE_GENERATION_TARGET_EXISTS' });
    changes.push({ relative, absolute, before, content, action: before === null ? 'create' : 'replace' });
  }
  if (options.dryRun === true) return { ok: true, dryRun: true, name: label, count: changes.length, operations: changes.map((change) => ({ relative: change.relative, action: change.action, diff: options.diff === false ? '' : simpleDiff(change.before || '', change.content, change.relative) })) };
  const applied = [];
  try { for (const change of changes) { await atomicWrite(change.absolute, change.content, { root, mode: 0o644 }); applied.push(change); } }
  catch (error) { for (const change of applied.reverse()) { if (change.before === null) await rm(change.absolute, { force: true }); else await atomicWrite(change.absolute, change.before, { root, mode: 0o644 }); } throw error; }
  return { ok: true, dryRun: false, name: label, count: changes.length, operations: changes.map(({ relative, action }) => ({ relative, action })) };
}

function assetTemplate(n, options) {
  const contentTypes = n.type === 'image' ? "['image/jpeg', 'image/png', 'image/webp']" : n.type === 'video' ? "['video/mp4', 'video/webm']" : n.type === 'document' ? "['application/pdf', 'text/plain']" : '[]';
  const variants = n.type === 'image' ? "[{ name: 'thumbnail', required: true, processor: 'image', options: { width: 320, height: 320, fit: 'cover' } }, { name: 'web', processor: 'image', options: { width: 1600, fit: 'inside' } }]" : n.type === 'video' ? "[{ name: 'poster', processor: 'video-poster' }, { name: 'web', processor: 'video', options: { profile: 'web' } }]" : '[]';
  return `'use strict';

import { StoredAssetDefinition } from '#fs';

export default class ${n.className} extends StoredAssetDefinition {
  static definitionName = '${n.className}';
  static type = '${n.type}';
  static version = 1;

  disk() { return this.data.disk || '${n.disk}'; }
  path() { return this.data.path || '${n.slug}/' + (this.data.id || 'generated') + '/' + (this.data.filename || '${n.slug}.bin'); }
  visibility() { return this.data.visibility || '${n.visibility}'; }
  variables() { return { unknown: 'allow', variables: { id: 'required|string|max:160', filename: 'required|string|max:255', tenantId: { type: 'string', nullable: true, max: 160 } } }; }
  policy() { return { allowedContentTypes: ${contentTypes}, maxBytes: '${n.type === 'video' ? '2GiB' : n.type === 'image' ? '25MiB' : '100MiB'}', rejectMimeMismatch: true, rejectActiveSvg: true, requireIntegrity: true, requireEncryption: ${n.visibility === 'private'}, quarantineOnFailure: true }; }
  pipeline() { return { beforeWrite: ['validate-content'], afterWrite: ['inspect-media', 'verify-integrity'], afterPublish: ['request-variants'] }; }
  variants() { return ${variants}; }
  metadata() { return { category: '${n.type}', source: 'application' }; }
  tags() { return ['${n.type}', '${n.slug}']; }
  view() { return 'storage::assets.${n.slug}'; }
}
`;
}
function policyTemplate(n) { return `'use strict';\n\nimport { StoragePolicyDefinition } from '#fs';\n\nexport default class ${n.policyClass} {\n  evaluate() { return StoragePolicyDefinition.create({ visibility: '${n.visibility}', maxBytes: '${n.type === 'video' ? '2GiB' : '100MiB'}', requireIntegrity: true, requireEncryption: ${n.visibility === 'private'}, rejectMimeMismatch: true, rejectActiveSvg: true, quarantineOnFailure: true }); }\n}\n`; }
function pipelineTemplate(n) { return `'use strict';\n\nimport { StoragePipelineDefinition } from '#fs';\n\nexport default class ${n.pipelineClass} {\n  describe() { return StoragePipelineDefinition.create({ name: '${n.slug}-admission', beforeWrite: ['validate-content'], afterWrite: ['inspect-media', 'verify-integrity'], afterPublish: ['request-variants'], onFailure: ['quarantine'] }); }\n}\n`; }
function listenerTemplate(n) { return `'use strict';\n\nexport default class Handle${n.className}Admitted {\n  constructor(app) { this.app = app; }\n  async handle(event) { return this.app.resolve('storage.studio').variants.plan('${n.className}', event?.payload || event); }\n}\n`; }
function genericListenerTemplate(name, event) { return `'use strict';\n\nexport default class ${name} {\n  static event = '${escapeJs(event)}';\n  constructor(app) { this.app = app; }\n  async handle(payload) { return payload; }\n}\n`; }
function collectionTemplate(name, slug, options) { return `'use strict';\n\nimport { StorageCollectionDefinition } from '#fs';\n\nexport default class ${name} extends StorageCollectionDefinition {\n  constructor() { super({ name: '${slug}', assets: ${JSON.stringify((options.assets || '').split(',').filter(Boolean))}, visibility: '${options.visibility || 'private'}', disk: '${options.disk || 'local'}', prefix: '${slug}', view: 'storage::browser.collection' }); }\n}\n`; }
function driverTemplate(name, options) { return `'use strict';\n\nimport { StorageDriverDefinition, StorageStudioUnsupportedError } from '#fs';\n\nexport default class ${name} {\n  constructor(config = {}) { this.config = config; this.name = '${kebab(name.replace(/Driver$/, ''))}'; this.capabilities = ${JSON.stringify((options.capabilities || 'read,write,stat,list').split(',').filter(Boolean))}; }\n  definition() { return StorageDriverDefinition.create({ name: this.name, capabilities: this.capabilities, configKeys: [], secretKeys: [], readOnly: false }); }\n  async read() { throw new StorageStudioUnsupportedError('${name}.read() is not implemented.'); }\n  async write() { throw new StorageStudioUnsupportedError('${name}.write() is not implemented.'); }\n  async stat() { throw new StorageStudioUnsupportedError('${name}.stat() is not implemented.'); }\n  async list() { throw new StorageStudioUnsupportedError('${name}.list() is not implemented.'); }\n}\n`; }
function controllerTemplate(name) { return `'use strict';\n\nexport default class ${name} {\n  constructor(app) { this.app = app; }\n  async index(req, res) { const result = await this.app.resolve('storage.studio').operations.search({ tenantId: req.tenantId || null }, { limit: 100 }); return res.json(result); }\n}\n`; }
function layoutTemplate() { return `<main class="storage-layout">\n  <header><h1>{{ title ?? 'Storage' }}</h1></header>\n  <section>{{ content }}</section>\n</main>\n`; }
function componentTemplate(name) { return `<span class="storage-${name}">{{ value ?? '' }}</span>\n`; }
function storageViewTemplate(slug, format) {
  if (format === 'markdown') return `---\ntitle: ${title(slug)} storage report\n---\n\n# ${title(slug)}\n\n- URI: [[asset.uri]]\n- Type: [[asset.contentType]]\n- Bytes: [[asset.size]]\n- Integrity: [[asset.integrity.status]]\n`;
  if (format === 'browser') return `<section><h2>Storage Browser</h2><p>{{ assets.length ?? 0 }} assets</p></section>\n`;
  if (format === 'upload') return `<section><h2>Upload</h2><p>Status: {{ session.status ?? 'pending' }}</p></section>\n`;
  return `<article class="storage-asset"><h2>{{ asset.filename ?? '${title(slug)}' }}</h2><dl><dt>Type</dt><dd>{{ asset.contentType }}</dd><dt>Size</dt><dd>{{ asset.size }}</dd><dt>Integrity</dt><dd>{{ asset.integrity.status ?? 'unknown' }}</dd></dl></article>\n`;
}
function storyTemplate(n, story) {
  const contentType = story === 'invalid-content-type' ? 'text/html' : n.type === 'image' ? 'image/png' : n.type === 'video' ? 'video/mp4' : n.type === 'document' ? 'application/pdf' : 'application/octet-stream';
  const content = story === 'oversized' ? 'x'.repeat(1024) : story === 'duplicate-content' ? 'duplicate-storage-fixture' : n.type === 'document' ? '%PDF-1.4\\n% RawNode fixture' : 'RawNode storage fixture';
  return `'use strict';\n\nexport default { filename: '${n.slug}.${n.type === 'image' ? 'png' : n.type === 'video' ? 'mp4' : n.type === 'document' ? 'pdf' : 'bin'}', contentType: '${contentType}', content: ${JSON.stringify(content)}, data: { id: '${n.slug}-${story}', filename: '${n.slug}.bin', tenantId: 'tenant-fixture' }, expected: { story: '${story}' } };\n`;
}
function testTemplate(n) { return `'use strict';\n\nimport test from 'node:test';\nimport assert from 'node:assert/strict';\nimport ${n.className} from '../../app/Storage/Assets/${n.typeDirectory}/${n.relativeClass}.js';\n\ntest('${n.className} exposes a valid Storage Studio definition', () => { const asset = new ${n.className}({ id: 'fixture', filename: 'fixture.bin' }); const definition = asset.describe(); assert.equal(definition.name, '${n.className}'); assert.equal(definition.type, '${n.type}'); });\n`; }
function simpleDiff(before, after, name) { const oldLines = String(before).split('\n'); const newLines = String(after).split('\n'); const output = [`--- a/${name}`, `+++ b/${name}`]; const max = Math.max(oldLines.length, newLines.length); for (let i = 0; i < max; i += 1) { if (oldLines[i] === newLines[i]) continue; if (oldLines[i] !== undefined) output.push(`-${oldLines[i]}`); if (newLines[i] !== undefined) output.push(`+${newLines[i]}`); } return output.join('\n'); }
function escapeJs(value) { return String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '\\r').replace(/\n/g, '\\n'); }

export default StorageGenerator;
