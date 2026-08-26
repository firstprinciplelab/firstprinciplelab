'use strict';

import path from 'node:path';
import { performance } from 'node:perf_hooks';

import StoredAssetDefinition from './contracts/StoredAssetDefinition.js';
import StorageAssetRegistry from './registry/StorageAssetRegistry.js';
import StorageCollectionRegistry from './registry/StorageCollectionRegistry.js';
import StorageStoryLoader from './registry/StorageStoryLoader.js';
import StorageManifestManager from './registry/StorageManifestManager.js';
import StorageVariableValidator from './validation/StorageVariableValidator.js';
import StorageAssetValidator from './validation/StorageAssetValidator.js';
import StorageContentValidator from './validation/StorageContentValidator.js';
import StoragePolicyValidator from './validation/StoragePolicyValidator.js';
import MediaInspector from './media/MediaInspector.js';
import MediaVariantPlanner from './media/MediaVariantPlanner.js';
import MediaProcessingQueue from './media/MediaProcessingQueue.js';
import IntegrityService from './integrity/IntegrityService.js';
import IntegrityScanner from './integrity/IntegrityScanner.js';
import DuplicateDetector from './integrity/DuplicateDetector.js';
import AssetManifestVerifier from './integrity/AssetManifestVerifier.js';
import UploadSessionManager from './uploads/UploadSessionManager.js';
import UploadAdmissionService from './uploads/UploadAdmissionService.js';
import MultipartUploadCoordinator from './uploads/MultipartUploadCoordinator.js';
import DirectUploadCoordinator from './uploads/DirectUploadCoordinator.js';
import DownloadService from './downloads/DownloadService.js';
import QuarantineManager from './lifecycle/QuarantineManager.js';
import RetentionManager from './lifecycle/RetentionManager.js';
import SoftDeleteManager from './lifecycle/SoftDeleteManager.js';
import OrphanDetector from './lifecycle/OrphanDetector.js';
import StorageReconciler from './lifecycle/StorageReconciler.js';
import StorageOperations from './operations/StorageOperations.js';
import StorageCommandGuard from './operations/StorageCommandGuard.js';
import StorageLinkManager from './operations/StorageLinkManager.js';
import StorageEventBridge from './events/StorageEventBridge.js';
import StorageProgressBroadcaster from './realtime/StorageProgressBroadcaster.js';
import StorageViewRenderer from './rendering/StorageViewRenderer.js';
import StoragePreviewManager from './preview/StoragePreviewManager.js';
import StorageStudioServer from './preview/StorageStudioServer.js';
import StorageGenerator from './generation/StorageGenerator.js';
import StorageScenarioRunner from './testing/StorageScenarioRunner.js';
import StorageSnapshotManager from './testing/StorageSnapshotManager.js';
import StorageRouteRegistrar from './http/StorageRouteRegistrar.js';
import {
  clone,
  configGet,
  deepMerge,
  parseBool,
  parseBytes,
  parseDuration,
  redact,
  safeError,
  safeResolve,
} from './support/index.js';
import { StorageDefinitionNotFoundError, StorageStudioConfigurationError } from './errors/StorageStudioError.js';

const DEFAULTS = Object.freeze({
  enabled: true,
  strict: true,
  discovery: Object.freeze({ discoverOnBoot: false }),
  paths: Object.freeze({
    assets: 'app/Storage/Assets',
    collections: 'app/Storage/Collections',
    drivers: 'app/Storage/Drivers',
    policies: 'app/Storage/Policies',
    pipelines: 'app/Storage/Pipelines',
    listeners: 'app/Storage/Listeners',
    controllers: 'app/Http/Controllers/Storage',
    views: 'resources/views/storage',
    stories: 'resources/storage/stories',
    previews: 'storage/framework/storage/previews',
    manifest: 'storage/framework/storage/manifest.json',
    snapshots: 'tests/Storage/__snapshots__',
    uploadSessions: 'storage/framework/storage/upload-sessions',
    tests: 'tests/Storage',
  }),
  limits: Object.freeze({
    maxVariableBytes: 256 * 1024,
    maxInspectionBytes: 256 * 1024,
    maxPreviewBytes: 16 * 1024 * 1024,
    maxRangeBytes: 512 * 1024 * 1024,
    uploadSessionTtlMs: 24 * 60 * 60 * 1000,
    uploadSessions: 100_000,
  }),
  persistence: Object.freeze({ uploadSessions: Object.freeze({ driver: 'filesystem', collection: 'storage_upload_sessions' }) }),
  rendering: Object.freeze({ namespace: 'storage' }),
  quarantine: Object.freeze({ mount: 'quarantine', prefix: 'quarantine' }),
  links: Object.freeze({}),
  cli: Object.freeze({ mutationsEnabled: false, liveEnabled: false, allowedOperations: [], allowedMounts: [], requireReason: true }),
  studio: Object.freeze({ host: '127.0.0.1', port: 0, requireToken: true }),
  events: Object.freeze({ historyLimit: 100 }),
});

export class StorageStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || this.app?.basePath || this.app?.rootPath || process.cwd());
    this.logger = options.logger || safeResolve(this.app, 'logger', console) || console;
    this.config = normalizeConfig(options.config || {});
    this.engineResolver = options.engineResolver || (() => safeResolve(this.app, 'fs', null) || safeResolve(this.app, 'rnfs', null));
    this.storageResolver = options.storageResolver || (() => safeResolve(this.app, 'storage.manager', null) || safeResolve(this.app, 'storage', null));
    this.viewResolver = options.viewResolver || (() => safeResolve(this.app, 'view', null));
    this.eventsResolver = options.eventsResolver || (() => safeResolve(this.app, 'events', null));
    this.dbResolver = options.dbResolver || (() => safeResolve(this.app, 'db', null));
    this.wsResolver = options.wsResolver || (() => safeResolve(this.app, 'ws', null) || safeResolve(this.app, 'websocket', null));
    this.liveResolver = options.liveResolver || (() => safeResolve(this.app, 'live', null));
    this.transportGuard = options.transportGuard || null;
    this.generation = options.generation || safeResolve(this.app, 'console.generation', null);
    this.startedAt = Date.now();
    this.state = 'created';
    this.server = null;
    this.metricsState = { discoveries: 0, renders: 0, previews: 0, validations: 0, uploads: 0, failures: 0, lastError: null };

    const p = this.config.paths;
    this.assets = new StorageAssetRegistry({ root: this.root, directory: p.assets, strict: this.config.strict });
    this.collections = new StorageCollectionRegistry({ root: this.root, directory: p.collections, strict: this.config.strict });
    this.stories = new StorageStoryLoader({ root: this.root, directory: p.stories });
    this.variablesValidator = new StorageVariableValidator({ maxBytes: this.config.limits.maxVariableBytes });
    this.assetValidator = new StorageAssetValidator();
    this.contentValidator = new StorageContentValidator();
    this.policyValidator = new StoragePolicyValidator();
    this.media = new MediaInspector({ sampleBytes: this.config.limits.maxInspectionBytes });
    this.variants = new MediaVariantPlanner();
    this.integrity = new IntegrityService();
    this.events = new StorageEventBridge({ eventsResolver: this.eventsResolver, historyLimit: this.config.events.historyLimit });
    this.mediaQueue = new MediaProcessingQueue({ processorResolver: (name) => safeResolve(this.app, `storage.processor.${name || 'default'}`, null), events: this.events });
    this.realtime = new StorageProgressBroadcaster({ wsResolver: this.wsResolver, liveResolver: this.liveResolver });
    this.renderer = new StorageViewRenderer({ root: this.root, viewsPath: p.views, viewResolver: this.viewResolver, namespace: this.config.rendering.namespace });
    this.quarantine = new QuarantineManager({ engineResolver: this.engineResolver, events: this.events, ...this.config.quarantine });
    this.sessions = new UploadSessionManager({ root: this.root, directory: p.uploadSessions, ttlMs: this.config.limits.uploadSessionTtlMs, maxSessions: this.config.limits.uploadSessions, collection: resolveCollection(this.dbResolver, this.config.persistence.uploadSessions) });
    this.uploads = new UploadAdmissionService({ registry: this.assets, engineResolver: this.engineResolver, contentValidator: this.contentValidator, mediaInspector: this.media, sessions: this.sessions, events: this.events, quarantine: this.quarantine, stagingPrefix: this.config.uploads?.stagingPrefix || '.staging' });
    this.multipart = new MultipartUploadCoordinator({ engineResolver: this.engineResolver, sessions: this.sessions, registry: this.assets, events: this.events });
    this.directUploads = new DirectUploadCoordinator({ engineResolver: this.engineResolver, sessions: this.sessions, registry: this.assets, events: this.events, integrity: this.integrity });
    this.downloads = new DownloadService({ engineResolver: this.engineResolver, events: this.events, maxRangeBytes: this.config.limits.maxRangeBytes, authorizer: options.downloadAuthorizer });
    this.integrityScanner = new IntegrityScanner({ engineResolver: this.engineResolver, integrity: this.integrity, events: this.events });
    this.duplicates = new DuplicateDetector({ storageResolver: this.storageResolver });
    this.manifestVerifier = null;
    this.retention = new RetentionManager({ engineResolver: this.engineResolver, events: this.events, defaultRetentionMs: this.config.retention?.defaultMs });
    this.softDelete = new SoftDeleteManager({ engineResolver: this.engineResolver, prefix: this.config.retention?.trashPrefix });
    this.orphans = new OrphanDetector({ engineResolver: this.engineResolver });
    this.reconciler = new StorageReconciler({ engineResolver: this.engineResolver, events: this.events });
    this.guard = new StorageCommandGuard({ environment: this.config.environment, ...this.config.cli });
    this.operations = new StorageOperations({ root: this.root, engineResolver: this.engineResolver, storageResolver: this.storageResolver, configResolver: () => this.filesystemConfig(), guard: this.guard, events: this.events });
    this.links = new StorageLinkManager({ root: this.root, linksResolver: () => this.linkDefinitions() });
    this.manifest = new StorageManifestManager({ root: this.root, path: p.manifest, registry: this.assets, collections: this.collections, storyLoader: this.stories, viewsPath: p.views });
    this.manifestVerifier = new AssetManifestVerifier({ manifest: this.manifest });
    this.preview = new StoragePreviewManager({ root: this.root, directory: p.previews, registry: this.assets, stories: this.stories, assetValidator: this.assetValidator, contentValidator: this.contentValidator, mediaInspector: this.media, variantPlanner: this.variants, renderer: this.renderer, events: this.events });
    this.generator = new StorageGenerator({ root: this.root, generation: this.generation, assetsPath: p.assets, collectionsPath: p.collections, driversPath: p.drivers, policiesPath: p.policies, pipelinesPath: p.pipelines, listenersPath: p.listeners, controllersPath: p.controllers, viewsPath: p.views, storiesPath: p.stories, testsPath: p.tests });
    this.scenarios = new StorageScenarioRunner({ studio: this, storyLoader: this.stories });
    this.snapshots = new StorageSnapshotManager({ root: this.root, directory: p.snapshots });
    this.routes = new StorageRouteRegistrar({ studio: this, prefix: this.config.http?.prefix || '/storage' });
  }

  filesystemConfig() {
    const appConfig = safeResolve(this.app, 'config', null);
    return configGet(appConfig, 'filesystem', configGet(appConfig, 'fs', safeResolve(this.app, 'fs.config', {}) || {})) || {};
  }
  linkDefinitions() { return this.config.links && Object.keys(this.config.links).length ? this.config.links : (this.filesystemConfig()?.links || {}); }

  async init(options = {}) {
    if (this.state !== 'created' && options.refresh !== true) return this;
    this.state = 'initializing';
    if (options.discover === true || this.config.discovery.discoverOnBoot) await this.discover({ refresh: options.refresh });
    this.state = 'ready';
    return this;
  }
  async boot(options = {}) { await this.init(options); this.state = 'ready'; return this; }
  async discover(options = {}) {
    const started = performance.now();
    const [assets, collections] = await Promise.all([this.assets.discover(options), this.collections.discover(options)]);
    this.metricsState.discoveries += 1;
    this.metricsState.lastDiscoveryMs = performance.now() - started;
    return { ok: true, assets, collections };
  }
  async resolve(name, data = {}, context = {}) { if (!this.assets.discovered) await this.assets.discover(); return this.assets.instantiate(name, data, context); }
  async listAssets(options = {}) { await this.assets.discover(options); return this.assets.list(); }
  async listCollections(options = {}) { await this.collections.discover(options); return this.collections.list(); }
  async listStories(definition = null) { return this.stories.list(definition); }
  async variables(name, options = {}) { const definition = await this.resolve(name, options.data || {}, options.context || {}); const described = definition.describe?.() || definition; return { ok: true, definition: described.name, variables: described.variables }; }

  async validate(name, options = {}) {
    const started = performance.now();
    try {
      const definition = await this.resolve(name, options.data || {}, options.context || {});
      const described = definition.describe?.() || definition;
      const hasRuntimeData = options.data && Object.keys(options.data).length > 0;
      const variables = hasRuntimeData
        ? this.variablesValidator.validate(described.variables || {}, options.data || {}, { throw: options.throw !== false })
        : { ok: true, data: {}, report: { toJSON: () => ({ ok: true, subject: 'variables', errors: [], warnings: [], metrics: { declared: Object.keys(described.variables?.variables || {}).length } }) } };
      const asset = this.assetValidator.validate(described, { throw: options.throw !== false });
      const policy = await this.policyValidator.evaluate(described, { tenantId: options.tenantId || described.tenant || null, operation: 'validate' }, { throw: options.throw !== false });
      this.metricsState.validations += 1;
      return { ok: variables.ok && asset.ok && policy.ok, definition: described.name, variables: variables.report.toJSON(), asset: asset.toJSON(), policy: policy.toJSON(), durationMs: performance.now() - started };
    } catch (error) { this.failure(error); if (options.throw !== false) throw error; return { ok: false, definition: name, error: safeError(error), durationMs: performance.now() - started }; }
  }
  async validateAll(options = {}) { const results = []; for (const entry of await this.listAssets()) results.push(await this.validate(entry.name, { ...options, throw: false })); return { ok: results.every((item) => item.ok), count: results.length, results }; }
  async previewAsset(name, data = {}, options = {}) { this.metricsState.previews += 1; return this.preview.preview(name, { ...options, data }); }
  async scenario(name, story = 'default', options = {}) { return this.scenarios.run(name, story, options); }
  async buildManifest(options = {}) { return this.manifest.build(options); }
  async verifyManifest(options = {}) { return this.manifest.verify(options); }
  async optimize(options = {}) { const [manifest, validation] = await Promise.all([this.buildManifest({ ...options, write: true }), options.validate === false ? null : this.validateAll({ throw: false })]); return { ok: validation?.ok !== false, manifest, validation }; }

  async doctor(options = {}) {
    const [storage, manifest] = await Promise.all([options.probe ? Promise.resolve().then(() => this.operations.doctor({ deep: true })).catch((error) => ({ ok: false, error: safeError(error) })) : Promise.resolve(null), Promise.resolve().then(() => this.verifyManifest({ required: false })).catch((error) => ({ ok: false, error: safeError(error) }))]);
    return { ok: storage?.ok !== false && manifest?.ok !== false, state: this.state, enabled: this.config.enabled, paths: this.config.paths, counts: { assets: this.assets.entries.size, collections: this.collections.entries.size }, storage, manifest, guard: this.guard.snapshot(), metrics: this.metrics() };
  }
  async health() {
    const engine = this.engineResolver();
    const storage = engine?.health ? await Promise.resolve().then(() => engine.health({ deep: false })).catch((error) => ({ ok: false, error: safeError(error) })) : { ok: false, status: 'unavailable' };
    return { ok: this.config.enabled && storage?.ok !== false, status: !this.config.enabled ? 'disabled' : storage?.ok === false ? 'degraded' : 'ready', state: this.state, storage, registry: this.assets.snapshot(), sessions: { driver: this.sessions.collection ? 'database' : 'filesystem' }, uptimeMs: Date.now() - this.startedAt };
  }
  metrics() { return { ...this.metricsState, uptimeMs: Date.now() - this.startedAt, assets: this.assets.entries.size, collections: this.collections.entries.size, eventHistory: this.events.snapshot().count }; }
  failure(error) { this.metricsState.failures += 1; this.metricsState.lastError = safeError(error); }

  async startServer(options = {}) {
    if (this.server) return this.server.info();
    this.server = new StorageStudioServer({ studio: this, host: options.host || this.config.studio.host, port: options.port ?? this.config.studio.port, token: options.token, requireToken: options.requireToken ?? this.config.studio.requireToken, transportGuard: this.transportGuard });
    return this.server.start({ app: this.app });
  }
  async closeServer() { if (!this.server) return; await this.server.close(); this.server = null; }
  async close() { this.state = 'closing'; await this.closeServer(); this.state = 'closed'; }
  snapshot() { return redact({ state: this.state, config: this.config, registry: this.assets.snapshot(), collections: this.collections.snapshot(), metrics: this.metrics() }); }
}

function normalizeConfig(input) {
  const env = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
  const environmental = {
    environment: env,
    enabled: parseBool(process.env.STORAGE_STUDIO_ENABLED, true),
    strict: parseBool(process.env.STORAGE_STUDIO_STRICT, env === 'production'),
    paths: {
      assets: process.env.STORAGE_DEFINITIONS_PATH,
      views: process.env.STORAGE_VIEWS_PATH,
      stories: process.env.STORAGE_STORIES_PATH,
      previews: process.env.STORAGE_PREVIEW_PATH,
      manifest: process.env.STORAGE_MANIFEST_PATH,
    },
    limits: {
      maxVariableBytes: parseBytes(process.env.STORAGE_STUDIO_MAX_VARIABLE_BYTES, undefined),
      maxInspectionBytes: parseBytes(process.env.STORAGE_STUDIO_MAX_INSPECTION_BYTES, undefined),
      maxPreviewBytes: parseBytes(process.env.STORAGE_STUDIO_MAX_PREVIEW_BYTES, undefined),
      maxRangeBytes: parseBytes(process.env.STORAGE_DOWNLOAD_MAX_RANGE_BYTES, undefined),
      uploadSessionTtlMs: parseDuration(process.env.STORAGE_UPLOAD_SESSION_TTL, undefined),
    },
    cli: {
      mutationsEnabled: parseBool(process.env.STORAGE_CLI_MUTATIONS, false),
      liveEnabled: parseBool(process.env.STORAGE_CLI_LIVE, false),
      allowedOperations: process.env.STORAGE_CLI_ALLOWED_OPERATIONS,
      allowedMounts: process.env.STORAGE_CLI_ALLOWED_MOUNTS,
      requireReason: parseBool(process.env.STORAGE_CLI_REQUIRE_REASON, env === 'production'),
    },
    studio: { host: process.env.STORAGE_STUDIO_HOST, port: process.env.STORAGE_STUDIO_PORT ? Number(process.env.STORAGE_STUDIO_PORT) : undefined, requireToken: parseBool(process.env.STORAGE_STUDIO_REQUIRE_TOKEN, true) },
  };
  return cleanUndefined(deepMerge(DEFAULTS, environmental, clone(input, { circular: 'throw' })));
}
function cleanUndefined(value) { if (Array.isArray(value)) return value.map(cleanUndefined); if (value && typeof value === 'object') { for (const key of Object.keys(value)) { if (value[key] === undefined) delete value[key]; else cleanUndefined(value[key]); } } return value; }
function resolveCollection(dbResolver, config = {}) {
  if (String(config?.driver || 'filesystem') !== 'rawmongo' && String(config?.driver || '') !== 'mongo') return null;
  try { const db = dbResolver?.(); return db?.collection?.(config.collection || 'storage_upload_sessions') || null; } catch { return null; }
}

export function createStorageStudio(options = {}) { return new StorageStudioManager(options); }
export default StorageStudioManager;
