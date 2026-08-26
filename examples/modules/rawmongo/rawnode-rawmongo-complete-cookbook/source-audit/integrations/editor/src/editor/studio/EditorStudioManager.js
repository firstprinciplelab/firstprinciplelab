'use strict';

import path from 'node:path';
import EditorDefinitionRegistry from './registry/EditorDefinitionRegistry.js';
import EditorStoryLoader from './registry/EditorStoryLoader.js';
import EditorManifestManager from './registry/EditorManifestManager.js';
import EditorDefinitionCompiler from './compiler/EditorDefinitionCompiler.js';
import EditorVariableValidator from './validation/EditorVariableValidator.js';
import EditorDefinitionValidator from './validation/EditorDefinitionValidator.js';
import EditorDocumentValidator from './validation/EditorDocumentValidator.js';
import EditorPublicationValidator from './validation/EditorPublicationValidator.js';
import EditorPreviewRenderer from './rendering/EditorPreviewRenderer.js';
import EditorPublishedRenderer from './rendering/EditorPublishedRenderer.js';
import EditorPublicationIntegrity from './publishing/EditorPublicationIntegrity.js';
import EditorPublicationProjector from './publishing/EditorPublicationProjector.js';
import EditorPublicationRepository from './publishing/EditorPublicationRepository.js';
import EditorPublicationManager from './publishing/EditorPublicationManager.js';
import EditorCommentRepository from './comments/EditorCommentRepository.js';
import EditorCommentService from './comments/EditorCommentService.js';
import EditorMentionResolver from './comments/EditorMentionResolver.js';
import EditorConflictAnalyzer from './collaboration/EditorConflictAnalyzer.js';
import EditorPresenceService from './collaboration/EditorPresenceService.js';
import EditorReplayPlanner from './collaboration/EditorReplayPlanner.js';
import EditorSessionInspector from './collaboration/EditorSessionInspector.js';
import EditorCommandGuard from './operations/EditorCommandGuard.js';
import EditorIntegrityScanner from './operations/EditorIntegrityScanner.js';
import EditorRepairPlanner from './operations/EditorRepairPlanner.js';
import EditorPublicationOperations from './operations/EditorPublicationOperations.js';
import EditorPreviewManager from './preview/EditorPreviewManager.js';
import EditorStudioServer from './preview/EditorStudioServer.js';
import EditorGenerator from './generation/EditorGenerator.js';
import EditorStudioEventBridge from './events/EditorStudioEventBridge.js';
import EditorScenarioRunner from './testing/EditorScenarioRunner.js';
import EditorSnapshotManager from './testing/EditorSnapshotManager.js';
import { EditorStudioConfigurationError, EditorStudioError, EditorStudioValidationError } from './errors/EditorStudioError.js';
import { configGet, deepMerge, parseBool, safeResolve } from './support/index.js';

export class EditorStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || this.app?.rootPath || process.cwd());
    this.config = normalizeConfig(options.config || {});
    this.logger = options.logger || safeResolve(this.app, 'logger', console) || console;

    this.engineResolver = options.engineResolver || (() => safeResolve(this.app, 'editor'));
    this.schemaResolver = options.schemaResolver || (() => safeResolve(this.app, 'editor.schema') || this.engineResolver()?.schema || null);
    this.viewResolver = options.viewResolver || (() => safeResolve(this.app, 'view'));
    this.eventsResolver = options.eventsResolver || (() => safeResolve(this.app, 'events'));
    this.storageResolver = options.storageResolver || (() => safeResolve(this.app, 'storage') || safeResolve(this.app, 'fs'));
    this.collectionResolver = options.collectionResolver || ((name) => resolveCollection(this.app, name));

    this.registry = options.registry || new EditorDefinitionRegistry({
      root: this.root,
      directory: this.config.paths.definitions,
      strict: this.config.strict,
    });
    this.stories = options.stories || new EditorStoryLoader({
      root: this.root,
      directory: this.config.paths.stories,
    });
    this.compiler = options.compiler || new EditorDefinitionCompiler({
      schemaResolver: this.schemaResolver,
      strict: this.config.schema.parityRequired,
    });
    this.variables = options.variables || new EditorVariableValidator({
      maxBytes: this.config.variables.maxBytes,
      unknown: this.config.variables.unknown,
    });
    this.documentValidator = options.documentValidator || new EditorDocumentValidator({
      schemaResolver: this.schemaResolver,
      maxBytes: configGet(safeResolve(this.app, 'editor.config'), 'security.limits.maxDocumentBytes', 5 * 1024 * 1024),
      maxBlocks: configGet(safeResolve(this.app, 'editor.config'), 'security.limits.maxBlocks', 100_000),
    });
    this.definitionValidator = options.definitionValidator || new EditorDefinitionValidator({
      compiler: this.compiler,
      variables: this.variables,
    });

    this.previewRenderer = options.previewRenderer || new EditorPreviewRenderer({
      engineResolver: this.engineResolver,
      viewResolver: this.viewResolver,
      variablesValidator: this.variables,
      documentValidator: this.documentValidator,
      logger: this.logger,
      namespace: 'editor',
      viewsPath: this.config.paths.views,
    });
    this.publishedRenderer = options.publishedRenderer || new EditorPublishedRenderer({
      viewResolver: this.viewResolver,
      namespace: 'editor',
      viewsPath: this.config.paths.views,
    });

    this.publicationIntegrity = options.publicationIntegrity || new EditorPublicationIntegrity({
      algorithm: this.config.publications.integrityAlgorithm,
      key: this.config.publications.integrityKey || null,
      keyId: this.config.publications.integrityKeyId,
    });
    this.publicationValidator = options.publicationValidator || new EditorPublicationValidator({
      integrity: this.publicationIntegrity,
    });
    this.publicationRepository = options.publicationRepository || new EditorPublicationRepository({
      root: this.root,
      directory: this.config.paths.publications,
      collection: this.config.publications.collection,
      collectionResolver: this.collectionResolver,
      requireDurable: this.config.publications.requireDurable,
    });
    this.publicationProjector = options.publicationProjector || new EditorPublicationProjector({
      integrity: this.publicationIntegrity,
    });
    this.publications = options.publications || new EditorPublicationManager({
      engineResolver: this.engineResolver,
      registry: this.registry,
      compiler: this.compiler,
      renderer: this.previewRenderer,
      projector: this.publicationProjector,
      repository: this.publicationRepository,
      validator: this.publicationValidator,
      events: this.eventsResolver(),
      storageResolver: this.storageResolver,
    });

    this.commentRepository = options.commentRepository || new EditorCommentRepository({
      root: this.root,
      directory: this.config.paths.comments,
      collection: this.config.comments.collection,
      collectionResolver: this.collectionResolver,
      requireDurable: this.config.comments.requireDurable,
    });
    this.comments = options.comments || new EditorCommentService({
      repository: this.commentRepository,
      mentions: options.mentions || new EditorMentionResolver({ resolver: options.mentionResolver }),
      events: this.eventsResolver(),
      maxBytes: this.config.comments.maxBytes,
    });

    this.conflicts = options.conflicts || new EditorConflictAnalyzer();
    this.presence = options.presence || new EditorPresenceService({ bridgeResolver: () => safeResolve(this.app, 'editor.realtime') });
    this.replay = options.replay || new EditorReplayPlanner({ engineResolver: this.engineResolver });
    this.sessions = options.sessions || new EditorSessionInspector({
      bridgeResolver: () => safeResolve(this.app, 'editor.realtime'),
      presence: this.presence,
      replay: this.replay,
    });

    this.guard = options.guard || new EditorCommandGuard({
      environment: this.config.environment,
      mutationsEnabled: this.config.cli.mutations,
      publishEnabled: this.config.cli.publish,
      liveEnabled: this.config.cli.mutations,
      requireReason: this.config.cli.requireReason,
      allowedOperations: this.config.cli.allowedOperations,
      allowedDefinitions: this.config.cli.allowedDefinitions,
    });
    this.repair = options.repair || new EditorRepairPlanner({
      schemaResolver: this.schemaResolver,
      documentValidator: this.documentValidator,
    });
    this.integrity = options.integrity || new EditorIntegrityScanner({
      publications: { repository: this.publicationRepository, validator: this.publicationValidator },
      historyResolver: () => safeResolve(this.app, 'editor.history'),
    });
    this.publicationOperations = options.publicationOperations || new EditorPublicationOperations({
      manager: this.publications,
      guard: this.guard,
    });

    this.preview = options.preview || new EditorPreviewManager({
      root: this.root,
      directory: this.config.paths.previews,
      renderer: this.previewRenderer,
    });
    this.snapshots = options.snapshots || new EditorSnapshotManager({
      root: this.root,
      directory: this.config.paths.snapshots,
    });
    this.scenarios = options.scenarios || new EditorScenarioRunner({ studio: this });
    this.events = options.eventBridge || new EditorStudioEventBridge({
      eventsResolver: this.eventsResolver,
      logger: this.logger,
    });
    this.generator = options.generator || new EditorGenerator({
      app: this.app,
      root: this.root,
      generation: options.generationManager || safeResolve(this.app, 'generation.manager'),
    });
    this.manifest = options.manifest || new EditorManifestManager({
      root: this.root,
      path: this.config.paths.manifest,
      registry: this.registry,
      stories: this.stories,
      compiler: this.compiler,
      logger: this.logger,
    });
    this.server = options.server || new EditorStudioServer({
      studio: this,
      host: this.config.localServer.host,
      port: this.config.localServer.port,
      token: this.config.localServer.token,
      requireToken: this.config.localServer.requireToken,
      maxResponseBytes: this.config.localServer.maxResponseBytes,
      logger: this.logger,
    });

    this.initialized = false;
    this.closed = false;
    this.initialization = null;
  }

  engine() { return this.engineResolver?.() || null; }
  schema() { return this.schemaResolver?.() || null; }
  view() { return this.viewResolver?.() || null; }

  async initialize(options = {}) {
    if (this.closed) throw new EditorStudioError('Editor Studio is closed.', { code: 'EDITOR_STUDIO_CLOSED' });
    if (this.initialized && options.refresh !== true) return this.snapshot();
    if (this.initialization) return this.initialization;
    this.initialization = this._initialize(options).finally(() => { this.initialization = null; });
    return this.initialization;
  }

  async _initialize(options = {}) {
    if (!this.config.enabled) return { ok: true, enabled: false };
    this.previewRenderer.registerNamespace();
    this.publishedRenderer.registerNamespace?.();
    const discovery = await this.registry.discover({ refresh: options.refresh === true, failFast: this.config.failFast });
    const validations = [];
    for (const entry of this.registry.list()) {
      const definition = this.registry.instantiate(entry.id);
      const validation = this.definitionValidator.validate(definition, {
        throw: false,
        strictClient: this.config.manifest.strictClient,
      });
      validations.push({ id: entry.id, ok: validation.ok, report: validation });
      if (!validation.ok && this.config.failFast) throw new EditorStudioValidationError(`Editor definition [${entry.id}] failed validation.`, { details: validation });
    }
    let manifest = null;
    let verification = null;
    if (this.config.manifest.enabled && (this.config.manifest.buildOnBoot || options.buildManifest === true)) {
      manifest = await this.manifest.build({
        write: true,
        refresh: options.refresh === true,
        includeStories: this.config.manifest.includeStories,
        strictClient: this.config.manifest.strictClient,
      });
    }
    if (this.config.manifest.enabled && (this.config.manifest.verifyOnBoot || options.verifyManifest === true)) {
      verification = await this.manifest.verify({ required: this.config.manifest.required, refresh: options.refresh === true });
      if (!verification.ok && this.config.schema.driftPolicy === 'error') throw new EditorStudioConfigurationError('Editor Studio manifest verification failed.', { code: 'EDITOR_MANIFEST_DRIFT', details: verification });
      if (!verification.ok && this.config.schema.driftPolicy === 'warn') this.logger?.warn?.('[EditorStudio] manifest drift detected', verification);
    }
    this.initialized = true;
    const payload = { definitions: this.registry.entries.size, validations, manifest: manifest?.packageFingerprint || null, verification: verification ? { ok: verification.ok, mismatches: verification.mismatches?.length || 0 } : null };
    await this.events.emit('editor:studio:ready', payload);
    return { ok: validations.every((item) => item.ok) && (!verification || verification.ok), discovery, ...payload };
  }

  async listDefinitions(options = {}) { return this.list(options); }
  async listStories(definition = null) { return this.stories.list(definition); }

  async list(options = {}) {
    await this.initialize();
    return this.registry.list().map((entry) => {
      const definition = this.registry.instantiate(entry.id);
      const described = definition.describe();
      return { ...entry, title: described.title, description: described.description, version: described.version, mode: described.mode, schemaVersion: described.schemaVersion, blocks: described.blocks.length, marks: described.marks.length, collaboration: described.collaboration.enabled, comments: described.comments.enabled };
    });
  }

  async definition(name) { await this.initialize(); return this.registry.instantiate(name); }
  async describe(name) { return (await this.definition(name)).describe(); }
  async compile(name, options = {}) { return this.compiler.compile(await this.definition(name), { strictClient: this.config.manifest.strictClient, requireExplicitRenderers: this.config.schema.requireExplicitRenderers, ...options }); }
  async validate(name, options = {}) { return this.definitionValidator.validate(await this.definition(name), { throw: options.throw !== false, strictClient: this.config.manifest.strictClient }); }

  async render(name, options = {}) {
    const definition = await this.definition(name);
    const story = options.story ? await this.stories.load(name, options.story, options) : null;
    const document = deepMerge({}, story?.document || {}, options.document || {});
    const variables = deepMerge({}, story?.variables || {}, options.variables || {});
    const context = deepMerge({}, story?.context || {}, options.context || {});
    const manifest = options.manifest || this.compiler.compile(definition, { strictClient: this.config.manifest.strictClient, requireExplicitRenderers: this.config.schema.requireExplicitRenderers, throw: options.throw !== false });
    return this.previewRenderer.render(definition, { ...options, story: options.story || null, document, variables, context, manifest, formats: options.formats || this.config.preview.formats });
  }

  async createPreview(name, options = {}) {
    const definition = await this.definition(name);
    const story = options.story ? await this.stories.load(name, options.story, options) : null;
    return this.preview.create(definition, { ...options, story: options.story || 'default', document: deepMerge({}, story?.document || {}, options.document || {}), variables: deepMerge({}, story?.variables || {}, options.variables || {}), context: deepMerge({}, story?.context || {}, options.context || {}), write: options.write ?? this.config.preview.writeArtifacts });
  }

  async publish(documentId, options = {}) {
    if (!this.config.publications.enabled) throw new EditorStudioConfigurationError('Editor Studio publishing is disabled.', { code: 'EDITOR_PUBLICATIONS_DISABLED' });
    this.guard.assert('publication:create', { ...options, apply: options.apply === true, definition: options.definition });
    const result = await this.publications.publish(documentId, { ...options, allowFilesystem: !this.config.publications.requireDurable });
    await this.events.emit('editor:studio:published', result.toJSON?.() || result);
    return result;
  }
  async unpublish(publicationId, options = {}) { this.guard.assert('publication:unpublish', { ...options, apply: options.apply === true }); return this.publications.unpublish(publicationId, options); }
  async rollbackPublication(publicationId, options = {}) { this.guard.assert('publication:rollback', { ...options, apply: options.apply === true }); return this.publications.rollback(publicationId, options); }
  publicationsList(options = {}) { return this.publications.list(options); }
  publication(id, options = {}) { return this.publications.find(id, options); }
  async verifyPublication(id, options = {}) { const snapshot = await this.publication(id, options); return snapshot ? this.publicationIntegrity.verify(snapshot) : { ok: false, missing: true, id }; }

  async createComment(input, context = {}) { if (!this.config.comments.enabled) throw new EditorStudioConfigurationError('Editor Studio comments are disabled.'); return this.comments.create(input, { ...context, allowFilesystem: !this.config.comments.requireDurable }); }
  async replyComment(id, body, context = {}) { return this.comments.reply(id, body, { ...context, allowFilesystem: !this.config.comments.requireDurable }); }
  async resolveComment(id, context = {}) { this.guard.assert('comment:resolve', { ...context, apply: context.apply === true }); return this.comments.resolve(id, { ...context, allowFilesystem: !this.config.comments.requireDurable }); }
  async reopenComment(id, context = {}) { this.guard.assert('comment:reopen', { ...context, apply: context.apply === true }); return this.comments.reopen(id, { ...context, allowFilesystem: !this.config.comments.requireDurable }); }

  async workflow(documentId, options = {}) {
    const document = await this.engine()?.get?.(documentId, { ...(options.context || {}), create: false });
    if (!document) return null;
    const definition = await this.definition(options.definition || document.meta?.definition);
    const workflow = definition.workflow();
    return { documentId, state: document.status || document.meta?.workflowState || workflow.initial, workflow: workflow.toJSON?.() || workflow, version: document.version };
  }

  async transition(documentId, target, options = {}) {
    this.guard.assert('workflow:transition', { ...options, apply: options.apply === true, definition: options.definition });
    const engine = this.engine();
    const document = await engine.get(documentId, { ...(options.context || {}), create: false, bypassCache: true });
    if (!document) throw new EditorStudioError(`Editor document [${documentId}] was not found.`, { code: 'EDITOR_DOCUMENT_NOT_FOUND', statusCode: 404 });
    const definition = await this.definition(options.definition || document.meta?.definition);
    const workflow = definition.workflow();
    const current = document.status || document.meta?.workflowState || workflow.initial;
    workflow.assert(current, target);
    if (workflow.requireReason && !String(options.reason || '').trim()) throw new EditorStudioValidationError('Editor workflow transition requires a reason.', { code: 'EDITOR_WORKFLOW_REASON_REQUIRED' });
    const result = await engine.apply(documentId, {
      type: 'replace_document',
      baseVersion: document.version,
      document: { ...document, status: String(target), meta: { ...(document.meta || {}), workflowState: String(target), workflowReason: options.reason || null, workflowChangedAt: new Date().toISOString() } },
      actorId: options.context?.actorId,
      correlationId: options.context?.correlationId,
    }, options.context || {});
    await this.events.emit('editor:workflow:transitioned', { documentId, from: current, to: String(target), reason: options.reason || null, version: result.document?.version || null, ...(options.context || {}) });
    return result;
  }

  async repairDocument(documentId, options = {}) {
    const engine = this.engine();
    const document = await engine.get(documentId, { ...(options.context || {}), create: false, bypassCache: true });
    if (!document) return { ok: false, missing: true, documentId };
    const plan = this.repair.plan(document, options);
    if (options.apply !== true) return { ...plan, applied: false };
    this.guard.assert('document:repair', { ...options, apply: true });
    const result = await engine.apply(documentId, { type: 'replace_document', baseVersion: document.version, document: plan.document }, options.context || {});
    return { ...plan, applied: true, document: result.document };
  }

  async scenario(name, story = 'default', options = {}) { return this.scenarios.run(name, story, options); }
  async snapshotStory(name, story = 'default', options = {}) { const rendered = await this.render(name, { ...options, story }); return this.snapshots.compare(name, story, rendered, options); }

  async health(options = {}) {
    const [publications, comments, engine] = await Promise.all([
      this.publicationRepository.health(),
      this.commentRepository.health(),
      this.engine()?.health ? this.engine().health(options) : null,
    ]);
    return ({
      ok: publications.ok && comments.ok,
      initialized: this.initialized,
      enabled: this.config.enabled,
      definitions: this.registry.snapshot(),
      publications,
      comments,
      engine,
      collaboration: this.sessions.inspect(),
    });
  }

  metrics() {
    return {
      definitions: this.registry.entries.size,
      storyCache: this.stories.cache.size,
      events: this.events.snapshot(),
      engine: this.engine()?.metricsSnapshot?.() || null,
    };
  }

  snapshot() {
    return Object.freeze({
      enabled: this.config.enabled,
      initialized: this.initialized,
      closed: this.closed,
      root: this.root,
      registry: this.registry.snapshot(),
      paths: this.config.paths,
      manifest: this.config.manifest,
      publications: { enabled: this.config.publications.enabled, requireDurable: this.config.publications.requireDurable, collection: this.config.publications.collection },
      comments: { enabled: this.config.comments.enabled, requireDurable: this.config.comments.requireDurable, collection: this.config.comments.collection },
      server: this.server.snapshot?.() || null,
    });
  }

  async close() {
    if (this.closed) return false;
    this.closed = true;
    await this.server.close?.();
    this.stories.clear?.();
    return true;
  }
}

export function createEditorStudio(options = {}) { return new EditorStudioManager(options); }

function normalizeConfig(input) {
  const defaults = {
    enabled: true,
    environment: process.env.APP_ENV || process.env.NODE_ENV || 'development',
    strict: false,
    failFast: false,
    paths: { definitions: 'app/Editors/Definitions', stories: 'resources/editor/stories', views: 'resources/views/editor', clients: 'resources/assets/js/editor/app', manifest: 'storage/framework/editor/manifests/editor-manifest.json', previews: 'storage/framework/editor/previews', publications: 'storage/framework/editor/publications', comments: 'storage/framework/editor/comments', snapshots: 'tests/Editor/__snapshots__' },
    manifest: { enabled: true, required: false, verifyOnBoot: false, buildOnBoot: false, includeStories: true, strictClient: false },
    schema: { parityRequired: true, requireExplicitRenderers: false, driftPolicy: 'warn' },
    variables: { unknown: 'error', missing: 'error', maxBytes: 1024 * 1024, maxDepth: 24, maxKeys: 4096 },
    publications: { enabled: true, requireDurable: false, integrity: true, integrityAlgorithm: 'sha256', integrityKey: '', integrityKeyId: null, collection: 'editor_publications' },
    comments: { enabled: true, requireDurable: false, collection: 'editor_comments', maxBytes: 64 * 1024, maxThreadsPerDocument: 10000 },
    preview: { writeArtifacts: true, maxBytes: 16 * 1024 * 1024, formats: ['html', 'markdown', 'text', 'json'] },
    snapshots: { enabled: true },
    localServer: { host: '127.0.0.1', port: 0, requireToken: true, token: '', maxResponseBytes: 4 * 1024 * 1024 },
    cli: { mutations: false, publish: false, requireReason: true, allowedOperations: [], allowedDefinitions: [] },
    lifecycle: { initializeOnBoot: true, closeTimeoutMs: 10000 },
  };
  const config = deepMerge(defaults, input || {});
  config.enabled = parseBool(config.enabled, true);
  return config;
}

function resolveCollection(app, name) {
  const db = safeResolve(app, 'db') || safeResolve(app, 'mongo.db') || safeResolve(app, 'database');
  if (db?.collection) return db.collection(name);
  const mongo = safeResolve(app, 'mongo');
  try { if (mongo?.collection) return mongo.collection(name); } catch {}
  return null;
}

export default EditorStudioManager;
