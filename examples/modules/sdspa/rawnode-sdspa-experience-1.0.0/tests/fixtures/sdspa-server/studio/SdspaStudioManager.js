'use strict';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import defaultStudioConfig from '../../../config/sdspa-studio.js';
import { SdspaDefinitionRegistry } from './registry/SdspaDefinitionRegistry.js';
import { SdspaStoryLoader } from './registry/SdspaStoryLoader.js';
import { SdspaPresetRegistry } from './generation/SdspaPresetRegistry.js';
import { SdspaImportMapInspector } from './analysis/SdspaImportMapInspector.js';
import { SdspaManifestCompiler } from './compiler/SdspaManifestCompiler.js';
import { SdspaStudioManifestManager } from './manifest/SdspaStudioManifestManager.js';
import { SdspaGenerator } from './generation/SdspaGenerator.js';
import { SdspaPreviewManager } from './preview/SdspaPreviewManager.js';
import { SdspaStudioServer } from './preview/SdspaStudioServer.js';
import { SdspaSnapshotManager } from './testing/SdspaSnapshotManager.js';
import { SdspaScenarioRunner } from './testing/SdspaScenarioRunner.js';
import { SdspaVariableValidator } from './validation/SdspaVariableValidator.js';
import { SdspaPageValidator } from './validation/SdspaPageValidator.js';
import { SdspaLayoutValidator } from './validation/SdspaLayoutValidator.js';
import { SdspaRegionValidator } from './validation/SdspaRegionValidator.js';
import { SdspaModuleValidator } from './validation/SdspaModuleValidator.js';
import { SdspaApplicationValidator } from './validation/SdspaApplicationValidator.js';
import { SdspaAssetValidator } from './validation/SdspaAssetValidator.js';
import { SdspaFormValidator } from './validation/SdspaFormValidator.js';
import { SdspaIntegrationValidator } from './validation/SdspaIntegrationValidator.js';
import { SdspaNavigationDiagnostics } from './diagnostics/SdspaNavigationDiagnostics.js';
import { SdspaLifecycleDiagnostics } from './diagnostics/SdspaLifecycleDiagnostics.js';
import { SdspaAssetDiagnostics } from './diagnostics/SdspaAssetDiagnostics.js';
import { SdspaHeadDiagnostics } from './diagnostics/SdspaHeadDiagnostics.js';
import { SdspaRegionDiagnostics } from './diagnostics/SdspaRegionDiagnostics.js';
import { SdspaIntegrationDiagnostics } from './diagnostics/SdspaIntegrationDiagnostics.js';
import { SdspaProtocolDiagnostics } from './diagnostics/SdspaProtocolDiagnostics.js';
import { SdspaStudioEventBridge } from './events/SdspaStudioEventBridge.js';
import { deepFreeze, redact, resolveService, rootOf } from './support/index.js';

export class SdspaStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = rootOf(this.app, options.root || process.cwd());
    this.configuration = options.configuration || null;
    this.config = normalizeConfig(options.config || {});
    this.logger = options.logger || console;
    this.view = options.view || null;
    this.events = options.events || null;
    this.metricsState = { createdAt: Date.now(), initializations: 0, manifestBuilds: 0, previews: 0, validations: 0, generations: 0, errors: 0 };
    this.registry = options.registry || new SdspaDefinitionRegistry({ app: this.app, root: this.root, directories: this.config.paths.definitions, maxDefinitions: this.config.limits.definitions });
    this.stories = options.stories || new SdspaStoryLoader({ app: this.app, root: this.root, directory: this.config.paths.stories, maxStories: this.config.limits.stories });
    this.presets = options.presets || new SdspaPresetRegistry();
    this.importMap = options.importMap || new SdspaImportMapInspector({ app: this.app, root: this.root, file: this.config.paths.importmap });
    this.compiler = options.compiler || new SdspaManifestCompiler({ registry: this.registry, stories: this.stories, importMap: this.importMap, config: this.config });
    this.manifest = options.manifest || new SdspaStudioManifestManager({ app: this.app, root: this.root, compiler: this.compiler, path: this.config.paths.manifest, required: this.config.manifest.required });
    this.generator = options.generator || new SdspaGenerator({ app: this.app, root: this.root, manager: options.generationManager, presets: this.presets });
    this.preview = options.preview || new SdspaPreviewManager({ app: this.app, root: this.root, registry: this.registry, stories: this.stories, view: this.view, directory: this.config.paths.previews, maxHtmlBytes: this.config.limits.previewHtmlBytes });
    this.snapshots = options.snapshots || new SdspaSnapshotManager({ app: this.app, root: this.root, directory: this.config.paths.snapshots });
    this.scenarios = options.scenarios || new SdspaScenarioRunner({ manager: this });
    this.server = options.server || new SdspaStudioServer({ app: this.app, manager: this, ...this.config.localServer });
    this.eventsBridge = options.eventsBridge || new SdspaStudioEventBridge({ app: this.app, events: this.events });
    this.validators = Object.freeze({ variables: new SdspaVariableValidator(), application: new SdspaApplicationValidator(), page: new SdspaPageValidator(), layout: new SdspaLayoutValidator(), region: new SdspaRegionValidator(), module: new SdspaModuleValidator(), asset: new SdspaAssetValidator(), form: new SdspaFormValidator(), integration: new SdspaIntegrationValidator() });
    this.diagnostics = Object.freeze({ navigation: new SdspaNavigationDiagnostics({ app: this.app }), lifecycle: new SdspaLifecycleDiagnostics({ app: this.app, manager: this.manifest }), assets: new SdspaAssetDiagnostics({ app: this.app }), head: new SdspaHeadDiagnostics({ app: this.app }), regions: new SdspaRegionDiagnostics({ app: this.app, manager: this.manifest }), integrations: new SdspaIntegrationDiagnostics({ app: this.app, manager: this.manifest }), protocol: new SdspaProtocolDiagnostics({ app: this.app }) });
    this.initialized = false; this.lastManifest = null;
  }
  setView(view) { this.view = view; this.preview.setView(view); return this; }
  setEvents(events) { this.events = events; this.eventsBridge.setEvents(events); return this; }
  async initialize(options = {}) { this.metricsState.initializations++; await Promise.all([this.registry.discover({ refresh: options.refresh === true }), this.stories.discover({ refresh: options.refresh === true })]); const verification = (options.verifyManifest === true || this.config.manifest.verifyOnBoot) ? await this.manifest.verify({ required: this.config.manifest.required }) : null; this.initialized = true; return deepFreeze({ ok: verification?.ok !== false, registry: this.registry.snapshot(), stories: this.stories.snapshot(), manifest: verification }); }
  async buildManifest(options = {}) { try { this.metricsState.manifestBuilds++; this.lastManifest = await this.manifest.build(options); return this.lastManifest; } catch (error) { this.metricsState.errors++; throw error; } }
  async catalog(options = {}) { const manifest = options.refresh ? await this.buildManifest({ refresh: true }) : (this.lastManifest || await this.manifest.load().catch(() => null) || await this.buildManifest()); return deepFreeze({ ok: manifest.validation?.ok !== false, buildId: manifest.buildId, applications: manifest.applications, pages: manifest.pages, layouts: manifest.layouts, regions: manifest.regions, modules: manifest.modules, assets: manifest.assets, forms: manifest.forms, integrations: manifest.integrations, stories: manifest.stories, validation: manifest.validation, lifecycle: manifest.lifecycle, ownership: manifest.ownership, security: manifest.security }); }
  async list(kind, options = {}) { const catalog = await this.catalog(options); return catalog[collectionName(kind)] || []; }
  async show(kind, name, options = {}) { const items = await this.list(kind, options); const selected = String(name || '').toLowerCase(); return items.find((item) => [item.id, item.name, item.path, item.view, item.specifier].filter(Boolean).some((value) => String(value).toLowerCase() === selected)) || null; }
  async validate(name = null, options = {}) { this.metricsState.validations++; await this.registry.discover({ refresh: options.refresh === true }); if (!name || options.all) { const manifest = await this.buildManifest({ refresh: options.refresh === true }); return deepFreeze({ ok: manifest.validation.ok, validation: manifest.validation }); } const record = this.registry.require(name); const validator = this.validators[record.kind]; return validator ? validator.validate(record.definition.toJSON(), { strict: options.strict !== false, allowedPrefixes: this.config.security.allowedModulePrefixes }) : deepFreeze({ ok: true, issues: [] }); }
  async lint(options = {}) { const manifest = await this.buildManifest({ refresh: options.refresh === true }); return deepFreeze({ ok: manifest.validation.ok, validation: manifest.validation, security: manifest.security, lifecycle: manifest.lifecycle, ownership: manifest.ownership, moduleGraph: manifest.moduleGraph, assetGraph: manifest.assetGraph }); }
  async previewPage(subject, story = 'default', options = {}) { try { this.metricsState.previews++; this._hydrateRuntime(); return await this.preview.render(subject, story, options); } catch (error) { this.metricsState.errors++; throw error; } }
  async snapshotPage(subject, story = 'default', options = {}) { const preview = await this.previewPage(subject, story, options); return this.snapshots.compare(subject, story, preview, options); }
  async generate(kind, name, options = {}) { this.metricsState.generations++; return this.generator.make(kind, name, options); }
  async doctor(options = {}) { this._hydrateRuntime(); const [manifest, navigation, protocol, lifecycle, assets, head, regions, integrations] = await Promise.all([this.manifest.verify({ required: options.requireManifest ?? false }), this.diagnostics.navigation.inspect(), this.diagnostics.protocol.inspect(), this.diagnostics.lifecycle.inspect(), this.diagnostics.assets.inspect(), this.diagnostics.head.inspect(), this.diagnostics.regions.inspect(), this.diagnostics.integrations.inspect()]); const registry = await this.initialize({ refresh: options.refresh === true }); const ok = registry.ok && manifest.ok !== false && navigation.ok !== false && protocol.ok !== false; return deepFreeze({ ok, status: ok ? 'ready' : 'degraded', registry, manifest, navigation, protocol, lifecycle, assets, head, regions, integrations }); }
  async health() { const doctor = await this.doctor({ requireManifest: false }); return deepFreeze({ ok: doctor.ok, initialized: this.initialized, doctor, server: this.server.snapshot(), manifest: this.manifest.snapshot(), registry: this.registry.snapshot() }); }
  metrics() { return deepFreeze({ ...this.metricsState, uptimeMs: Date.now() - this.metricsState.createdAt, definitions: this.registry.records.size, server: this.server.snapshot() }); }
  async optimize() { return this.manifest.write({ refresh: true }); }
  async clear() { const paths = [this.config.paths.previews, this.config.paths.snapshots]; for (const relative of paths) await rm(path.resolve(this.root, relative), { recursive: true, force: true }); this.lastManifest = null; this.registry.discovered = false; this.stories.discovered = false; return deepFreeze({ ok: true, cleared: paths }); }
  studio(options = {}) { if (options.host) this.server.host = options.host; if (options.port != null) this.server.port = Number(options.port); if (options.token) this.server.token = options.token; return this.server; }
  snapshot() { return deepFreeze({ initialized: this.initialized, root: this.root, config: redact(this.config), registry: this.registry.snapshot(), stories: this.stories.snapshot(), manifest: this.manifest.snapshot(), metrics: this.metrics() }); }
  _hydrateRuntime() { if (!this.view) this.setView(resolveService(this.app, ['view'], null)); if (!this.events) this.setEvents(resolveService(this.app, ['events'], null)); }
}
function normalizeConfig(input = {}) { return deepFreeze(merge(defaultStudioConfig, input)); }
function merge(left, right) { const output = { ...(left || {}) }; for (const [key, value] of Object.entries(right || {})) output[key] = value && typeof value === 'object' && !Array.isArray(value) && left?.[key] && typeof left[key] === 'object' ? merge(left[key], value) : value; return output; }
function collectionName(kind) { const value = String(kind || '').toLowerCase(); return ({ application: 'applications', page: 'pages', layout: 'layouts', region: 'regions', module: 'modules', asset: 'assets', form: 'forms', integration: 'integrations', story: 'stories' })[value] || value; }
export function createSdspaStudio(options = {}) { return new SdspaStudioManager(options); }
export default createSdspaStudio;
