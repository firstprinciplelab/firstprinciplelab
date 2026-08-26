'use strict';

import { rm } from 'node:fs/promises';
import path from 'node:path';
import { FrontendDefinitionRegistry } from './registry/FrontendDefinitionRegistry.js';
import { FrontendStoryLoader } from './registry/FrontendStoryLoader.js';
import { FrontendPresetRegistry } from './presets/FrontendPresetRegistry.js';
import { FrontendImportMapInspector } from './analysis/FrontendImportMapInspector.js';
import { FrontendAssetGraph } from './analysis/FrontendAssetGraph.js';
import { FrontendHydrationPlanner } from './analysis/FrontendHydrationPlanner.js';
import { FrontendSecurityScanner } from './analysis/FrontendSecurityScanner.js';
import { FrontendDiagnostics } from './analysis/FrontendDiagnostics.js';
import { FrontendManifestCompiler } from './manifest/FrontendManifestCompiler.js';
import { FrontendManifestManager } from './manifest/FrontendManifestManager.js';
import { FrontendGenerator } from './generation/FrontendGenerator.js';
import { FrontendSsrRenderer } from './rendering/FrontendSsrRenderer.js';
import { FrontendPreviewManager } from './preview/FrontendPreviewManager.js';
import { FrontendStudioServer } from './preview/FrontendStudioServer.js';
import { FrontendSnapshotManager } from './testing/FrontendSnapshotManager.js';
import { FrontendVariableContract } from './contracts/FrontendVariableContract.js';
import { deepFreeze, parseBool, redact, safeResolve } from './support/index.js';

export class FrontendStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || this.app?.rootPath || this.app?.basePath || process.cwd());
    this.logger = options.logger || safeResolve(this.app, 'logger') || console;
    this.events = options.events || null;
    this.view = options.view || null;
    this.config = normalizeConfig(this.root, options.config || {});
    this.metricsState = { createdAt: Date.now(), manifestBuilds: 0, renders: 0, previews: 0, snapshots: 0, errors: 0 };

    this.registry = options.registry || new FrontendDefinitionRegistry({ root: this.root, directories: this.config.paths.definitions, maxDefinitions: this.config.limits.applications });
    this.stories = options.stories || new FrontendStoryLoader({ root: this.root, directory: this.config.paths.stories, maxStories: this.config.limits.stories });
    this.presets = options.presets || new FrontendPresetRegistry();
    this.importMapInspector = options.importMapInspector || new FrontendImportMapInspector({ root: this.root, path: this.config.paths.importmap, allowedOrigins: this.config.security.allowedExternalOrigins });
    this.assetGraph = options.assetGraph || new FrontendAssetGraph({ root: this.root });
    this.hydrationPlanner = options.hydrationPlanner || new FrontendHydrationPlanner(this.config.hydration);
    this.securityScanner = options.securityScanner || new FrontendSecurityScanner({ root: this.root, ...this.config.security });
    this.compiler = options.compiler || new FrontendManifestCompiler({
      root: this.root,
      config: this.config,
      definitionRegistry: this.registry,
      storyLoader: this.stories,
      importMapInspector: this.importMapInspector,
      assetGraph: this.assetGraph,
      hydrationPlanner: this.hydrationPlanner,
      securityScanner: this.securityScanner,
      maxFiles: this.config.limits.files,
      limits: {
        maxFiles: this.config.limits.files,
        maxRoutes: this.config.limits.routes,
        maxComponents: this.config.limits.components,
        maxManifestBytes: this.config.limits.manifestBytes,
      },
    });
    this.manifest = options.manifest || new FrontendManifestManager({ root: this.root, compiler: this.compiler, path: this.config.paths.manifest, modulePath: this.config.paths.manifestModule, required: this.config.manifest.required });
    this.manifestManager = this.manifest;
    this.renderer = options.renderer || new FrontendSsrRenderer({ app: this.app, view: this.view, maxHtmlBytes: this.config.limits.ssrHtmlBytes, timeoutMs: this.config.limits.renderTimeoutMs });
    this.preview = options.preview || new FrontendPreviewManager({ root: this.root, renderer: this.renderer, storyLoader: this.stories, manifest: this.manifest, directory: this.config.paths.previews });
    this.snapshots = options.snapshots || new FrontendSnapshotManager({ root: this.root, directory: this.config.paths.snapshots });
    this.generator = options.generator || new FrontendGenerator({ app: this.app, root: this.root, manager: options.generationManager, config: this.config });
    this.server = options.server || new FrontendStudioServer({ app: this.app, manager: this, ...this.config.localServer });
    this.diagnostics = options.diagnostics || new FrontendDiagnostics({ root: this.root, manager: this });
    this.initialized = false;
    this.lastManifest = null;
  }

  setView(view) { this.view = view; this.renderer.setView(view); return this; }
  setEvents(events) { this.events = events; return this; }

  async initialize(options = {}) {
    await this.registry.discover({ refresh: options.refresh === true });
    await this.stories.discover({ refresh: options.refresh === true });
    let verification = null;
    if (options.verifyManifest === true || this.config.manifest.verifyOnBoot) verification = await this.manifest.verify({ required: this.config.manifest.required });
    this.initialized = true;
    return deepFreeze({ ok: verification?.ok !== false, definitions: this.registry.snapshot(), stories: (await this.stories.list()).length, manifest: verification });
  }

  async buildManifest(options = {}) { try { this.metricsState.manifestBuilds++; this.lastManifest = await this.manifest.build(options); return this.lastManifest; } catch (error) { this.metricsState.errors++; throw error; } }
  async verifyManifest(options = {}) { return this.manifest.verify(options); }
  async manifestDiff() { return this.manifest.diff(); }
  manifestFingerprint() { return this.manifest.fingerprint(this.lastManifest); }

  async catalog(options = {}) {
    const manifest = options.refresh ? await this.compiler.compile({ refresh: true }) : (this.lastManifest || await this.manifest.load().catch(() => null) || await this.compiler.compile());
    return deepFreeze({
      ok: manifest.validation?.ok !== false,
      buildId: manifest.buildId,
      applications: manifest.definitions || [],
      routes: manifest.routes || [], pages: manifest.pages || [], layouts: manifest.layouts || [],
      components: manifest.components || [], islands: manifest.islands || [], webComponents: manifest.webComponents || [],
      features: manifest.features || [], ui: manifest.ui || [], stories: manifest.stories || [], validation: manifest.validation,
    });
  }
  async list(kind, options = {}) { const catalog = await this.catalog(options); const key = normalizeCollection(kind); return catalog[key] || []; }
  async show(kind, name, options = {}) {
    const items = await this.list(kind, options); const selected = String(name || '').toLowerCase();
    return items.find((item) => [item.id, item.name, item.key, item.tag, item.file, item.path].filter(Boolean).some((value) => String(value).toLowerCase() === selected)) || null;
  }
  async applications(options = {}) { await this.registry.discover(options); return this.registry.list().map(({ definition: _definition, ...item }) => item); }
  async application(name) { await this.registry.discover(); const { definition: _definition, ...record } = this.registry.require(name); return record; }
  async story(subject, name = 'default') { return this.stories.load(subject, name); }

  async validateVariables(contract, values, options = {}) { const selected = contract instanceof FrontendVariableContract ? contract : new FrontendVariableContract(contract || {}); return selected.validate(values || {}, options); }
  async lint(options = {}) { const manifest = await this.compiler.compile({ refresh: options.refresh === true }); return deepFreeze({ ok: manifest.validation.ok, validation: manifest.validation, security: manifest.security, importmap: manifest.importmap, hydration: manifest.hydration, assetGraph: { unresolved: manifest.assetGraph.unresolved, cycles: manifest.assetGraph.cycles } }); }

  async render(subject, options = {}) { try { this.metricsState.renders++; this._hydrateRuntimeServices(); return await this.renderer.render(subject, options); } catch (error) { this.metricsState.errors++; throw error; } }
  async previewStory(subject, options = {}) { try { this.metricsState.previews++; this._hydrateRuntimeServices(); return await this.preview.preview(subject, options); } catch (error) { this.metricsState.errors++; throw error; } }
  async snapshotStory(subject, story = 'default', options = {}) { const preview = await this.previewStory(subject, { ...options, story }); this.metricsState.snapshots++; return this.snapshots.compare(subject, story, preview, options); }

  async doctor(options = {}) { this._hydrateRuntimeServices(); return this.diagnostics.doctor(options); }
  async health() { const doctor = await this.doctor({ requireManifest: false }); return deepFreeze({ ok: doctor.ok, initialized: this.initialized, doctor, server: this.server.snapshot(), manifest: this.manifest.snapshot(), registry: this.registry.snapshot() }); }
  metrics() { return deepFreeze({ ...this.metricsState, uptimeMs: Date.now() - this.metricsState.createdAt, definitions: this.registry.records.size, server: this.server.snapshot() }); }

  async reactiveDiagnostics(kind = 'runtime') {
    const manifest = this.lastManifest || await this.manifest.load().catch(() => null) || await this.compiler.compile();
    const map = {
      runtime: { profile: this.config.profile, mode: this.config.mode, files: manifest.files.length, applications: manifest.definitions.length },
      security: manifest.security,
      directives: { source: 'resources/assets/js/reactive/directives', disposal: 'WeakMap/WeakSet', scheduler: 'cooperative' },
      components: { count: manifest.components.length, items: manifest.components },
      metrics: this.metrics(),
      manifest,
    };
    return deepFreeze({ ok: true, kind, data: map[kind] || map.runtime });
  }

  async optimize() { const manifest = await this.buildManifest({ write: true, refresh: true }); return deepFreeze({ ok: manifest.validation.ok, buildId: manifest.buildId, validation: manifest.validation, caches: { manifest: true } }); }
  async clear() { await Promise.all([rm(path.resolve(this.root, this.config.paths.previews), { recursive: true, force: true }), rm(path.resolve(this.root, this.config.paths.snapshots), { recursive: true, force: true })]); this.registry.clear(); this.stories.clear(); this.lastManifest = null; return { ok: true, cleared: ['previews', 'snapshots', 'registry', 'stories'] }; }
  snapshot() { return deepFreeze({ root: this.root, initialized: this.initialized, config: redact(this.config), manifest: this.manifest.snapshot(), registry: this.registry.snapshot(), metrics: this.metrics(), server: this.server.snapshot() }); }
  async close() { await this.server.close(); }

  _hydrateRuntimeServices() {
    if (!this.view) this.setView(safeResolve(this.app, 'view'));
    if (!this.events) this.events = safeResolve(this.app, 'events');
  }
}

function normalizeConfig(root, input) {
  const paths = input.paths || {};
  const limits = input.limits || {};
  return deepFreeze({
    enabled: parseBool(input.enabled, true), profile: String(input.profile || process.env.FRONTEND_PROFILE || 'production'), mode: String(input.mode || process.env.FRONTEND_MODE || 'spa'),
    basePath: String(input.basePath || process.env.FRONTEND_BASE_PATH || '/app'), strictImports: input.strictImports !== false,
    paths: {
      definitions: paths.definitions || ['app/Frontend/Applications', 'app/Frontend/Definitions'], stories: paths.stories || 'resources/frontend/stories',
      views: paths.views || 'resources/views/frontend', importmap: paths.importmap || 'config/importmap.js',
      manifest: paths.manifest || 'storage/framework/frontend/manifests/application.json', manifestModule: paths.manifestModule || 'resources/assets/js/app/manifest.js',
      previews: paths.previews || 'storage/framework/frontend/previews', snapshots: paths.snapshots || 'storage/framework/frontend/snapshots',
    },
    limits: {
      files: Number(limits.files || 20_000), applications: Number(limits.applications || 4096), stories: Number(limits.stories || 10_000),
      routes: Number(limits.routes || 4096), components: Number(limits.components || 4096), manifestBytes: Number(limits.manifestBytes || 4 * 1024 * 1024),
      ssrHtmlBytes: Number(limits.ssrHtmlBytes || 4 * 1024 * 1024), renderTimeoutMs: Number(limits.renderTimeoutMs || 15_000),
    },
    manifest: { required: parseBool(input.manifest?.required, process.env.NODE_ENV === 'production'), verifyOnBoot: parseBool(input.manifest?.verifyOnBoot, false) },
    hydration: { strategy: input.hydration?.strategy || 'immediate', timeoutMs: Number(input.hydration?.timeoutMs || 15_000) },
    security: { strict: input.security?.strict !== false, allowedExternalOrigins: input.security?.allowedExternalOrigins || [], allowUnsafeHtml: input.security?.allowUnsafeHtml === true },
    localServer: { host: input.localServer?.host || '127.0.0.1', port: Number(input.localServer?.port || 0), requireToken: input.localServer?.requireToken !== false },
    root,
  });
}
function normalizeCollection(kind) { const key = String(kind || '').toLowerCase().replace(/[-_]/g, ''); return ({ application: 'applications', applications: 'applications', route: 'routes', routes: 'routes', page: 'pages', pages: 'pages', layout: 'layouts', layouts: 'layouts', component: 'components', components: 'components', island: 'islands', islands: 'islands', webcomponent: 'webComponents', webcomponents: 'webComponents', feature: 'features', features: 'features', story: 'stories', stories: 'stories', ui: 'ui' })[key] || key; }
export default FrontendStudioManager;
