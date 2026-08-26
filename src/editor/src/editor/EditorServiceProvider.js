'use strict';

import { allowsBackgroundAutoStart } from '../../../foundation/lifecycle/InvocationContext.js';

import { validateEditorConfig } from './config/EditorConfig.js';
import { createDefaultEditorSchema } from './core/Schema.js';
import { setDefaultEditorSecurityPolicy } from './core/escape.js';
import { EditorEngine } from './core/EditorEngine.js';
import { HtmlRenderer } from './renderers/HtmlRenderer.js';
import { PlainTextRenderer } from './renderers/PlainTextRenderer.js';
import { MarkdownRenderer } from './renderers/MarkdownRenderer.js';
import { JsonRenderer } from './renderers/JsonRenderer.js';
import { RawMongoEditorRepository } from './storage/RawMongoEditorRepository.js';
import { RawMongoEditorHistoryRepository } from './storage/RawMongoEditorHistoryRepository.js';
import { RawMongoEditorOutboxRepository } from './storage/RawMongoEditorOutboxRepository.js';
import { EditorCacheRepository } from './storage/EditorCacheRepository.js';
import { EditorAuthorizer } from './security/EditorAuthorizer.js';
import { EditorRateLimiter } from './security/EditorRateLimiter.js';
import { EditorMetrics } from './observability/EditorMetrics.js';
import { EditorAudit } from './observability/EditorAudit.js';
import { EditorUnitOfWork } from './application/EditorUnitOfWork.js';
import { EditorOutboxWorker } from './application/EditorOutboxWorker.js';
import { EditorRealtimeBridge } from './realtime/EditorRealtimeBridge.js';
import { EditorProtocol } from './protocol/EditorProtocol.js';
import { MakeEditorBlockCommand } from './console/MakeEditorBlockCommand.js';
import { MakeEditorMarkCommand } from './console/MakeEditorMarkCommand.js';
import { EditorDoctorCommand } from './console/EditorDoctorCommand.js';
import { EditorInspectCommand } from './console/EditorInspectCommand.js';
import { EditorHistoryCommand } from './console/EditorHistoryCommand.js';
import { EditorRestoreCommand } from './console/EditorRestoreCommand.js';
import { EditorExportCommand } from './console/EditorExportCommand.js';
import { EditorImportCommand } from './console/EditorImportCommand.js';
import { EditorMigrateSchemaCommand } from './console/EditorMigrateSchemaCommand.js';
import { EditorCompactCommand } from './console/EditorCompactCommand.js';
import { EditorPruneCommand } from './console/EditorPruneCommand.js';
import { MakeEditorPolicyCommand } from './console/MakeEditorPolicyCommand.js';
import { registerEditorRoutes } from './http/routes.js';
import { createEditorStudio, registerEditorStudioCommands } from './studio/index.js';

function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function safeConfig(config, key, fallback) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

function tag(app, key, ...tags) {
  try {
    if (typeof app?.tag === 'function') return app.tag(key, ...tags);
    if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...tags);
  } catch {}
  return null;
}

function safeTagged(app, name) {
  const output = [];
  const seen = new Set();
  const add = (value) => {
    const list = Array.isArray(value) ? value : (value && typeof value !== 'string' && typeof value[Symbol.iterator] === 'function' ? Array.from(value) : [value]);
    for (const item of list) {
      if (item == null || seen.has(item)) continue;
      seen.add(item);
      output.push(item);
    }
  };
  for (const target of [app, app?.container]) {
    for (const method of ['tagged', 'resolveTagged', 'getTagged', 'makeTagged']) {
      try { if (typeof target?.[method] === 'function') add(target[method](name)); } catch {}
    }
  }
  return output;
}

function resolveExtension(app, extension) {
  let value = extension;
  if (typeof value === 'string') value = safeResolve(app, value, null);
  if (typeof value === 'function') {
    try { value = new value(app); }
    catch { try { value = value(app); } catch { return null; } }
  }
  return value;
}

function applyExtensions(schema, app) {
  for (const extension of safeTagged(app, 'editor.block')) {
    const value = resolveExtension(app, extension);
    if (!value) continue;
    if (typeof value.register === 'function') value.register(schema, app);
    else if (value.type) schema.block(value.type, value);
  }
  for (const extension of safeTagged(app, 'editor.mark')) {
    const value = resolveExtension(app, extension);
    if (!value) continue;
    if (typeof value.register === 'function') value.register(schema, app);
    else if (value.type) schema.mark(value.type, value);
  }
  for (const extension of safeTagged(app, 'editor.extension')) {
    const value = resolveExtension(app, extension);
    value?.register?.(schema, app);
  }
}

const COMMANDS = Object.freeze([
  ['command.make.editor.block', MakeEditorBlockCommand],
  ['command.make.editor.mark', MakeEditorMarkCommand],
  ['command.editor.doctor', EditorDoctorCommand],
  ['command.editor.inspect', EditorInspectCommand],
  ['command.editor.history', EditorHistoryCommand],
  ['command.editor.restore', EditorRestoreCommand],
  ['command.editor.export', EditorExportCommand],
  ['command.editor.import', EditorImportCommand],
  ['command.editor.migrateSchema', EditorMigrateSchemaCommand],
  ['command.editor.compact', EditorCompactCommand],
  ['command.editor.prune', EditorPruneCommand],
  ['command.make.editor.policy', MakeEditorPolicyCommand],
]);

export class EditorServiceProvider {
  static dependencies = ['app'];
  static priority = 18;

  constructor(app, options = {}) {
    this.app = app;
    this.options = options && typeof options === 'object' ? options : {};
    this._bridge = null;
    this._outboxWorker = null;
    this._routesRegistered = false;
    this._studio = null;
    this._studioRegistration = null;
  }

  register() {
    const app = this.app;
    const frameworkConfig = safeResolve(app, 'config');
    const injected = this.options.config;
    const source = injected && typeof injected === 'object'
      ? injected
      : safeConfig(frameworkConfig, 'editor', {});
    const profile = source?.profile || process.env.EDITOR_PROFILE || 'compat';
    const validation = validateEditorConfig({ ...source, profile });
    if (!validation.ok || !validation.config) {
      const error = new Error(`Invalid editor configuration: ${validation.errors.map((item) => item.message).join('; ')}`);
      error.code = 'EDITOR_CONFIG_INVALID';
      throw error;
    }

    // The Foundation provider supplies an already validated, deeply frozen
    // configuration when the framework Config service is immutable. Retaining
    // that exact object prevents Foundation and the Editor module from running
    // with two independently normalized configuration snapshots.
    const config = this.options.prevalidated === true ? source : validation.config;

    app.singleton('editor.config', () => config);

    app.singleton('editor.schema', () => {
      const schema = createDefaultEditorSchema({
        compile: false,
        version: config.schema.version,
        unknownBlockPolicy: config.schema.unknownBlockPolicy,
        duplicateRegistration: config.schema.duplicateRegistration,
        security: config.security,
        limits: config.security.limits,
        codeTheme: config.rendering.codeTheme,
      });

      // Preserve the current synchronous extension event before freezing.
      safeResolve(app, 'events')?.dispatch?.('editor:schema:created', { schema });
      applyExtensions(schema, app);
      if (config.schema.freezeAfterBoot) schema.compile();
      setDefaultEditorSecurityPolicy(schema.security);
      return schema;
    });

    app.singleton('editor.repository', () => new RawMongoEditorRepository({
      collection: config.collection,
      database: config.database,
      recentOperationIds: config.persistence.recentOperationIds,
    }));

    app.singleton('editor.history', () => new RawMongoEditorHistoryRepository({
      operationsCollection: config.operationsCollection,
      revisionsCollection: config.revisionsCollection,
      database: config.database,
    }));

    app.singleton('editor.outbox', () => config.outbox.enabled
      ? new RawMongoEditorOutboxRepository({ collection: config.outboxCollection, database: config.database })
      : null);

    app.singleton('editor.cache', () => new EditorCacheRepository(safeResolve(app, 'cache'), { ...config.cache, logger: safeResolve(app, 'logger', console) }));
    app.singleton('editor.metrics', () => new EditorMetrics({ ...config.observability, prefix: config.observability.metricsPrefix }));
    app.singleton('editor.audit', () => new EditorAudit({
      enabled: config.observability.audit,
      events: safeResolve(app, 'events'),
      logger: safeResolve(app, 'logger', console),
      repository: safeResolve(app, 'access.audit.repository'),
    }));

    app.singleton('editor.authorizer', () => {
      const auth = safeResolve(app, 'auth');
      const gate = safeResolve(app, 'auth.gate') || auth?.gate?.();
      return new EditorAuthorizer({
        defaultAuthorization: config.security.defaultAuthorization,
        access: safeResolve(app, 'access'),
        gate,
        policy: safeResolve(app, 'editor.policy'),
        logger: safeResolve(app, 'logger', console),
      });
    });
    app.singleton('editor.rateLimiter', () => new EditorRateLimiter(config.security.rateLimit));

    app.singleton('editor.renderer.html', () => new HtmlRenderer({
      schema: app.resolve('editor.schema'),
      ...config.rendering,
    }));
    app.singleton('editor.renderer.text', () => new PlainTextRenderer({ schema: app.resolve('editor.schema') }));
    app.singleton('editor.renderer.markdown', () => new MarkdownRenderer({ schema: app.resolve('editor.schema') }));
    app.singleton('editor.renderer.json', () => new JsonRenderer({ schema: app.resolve('editor.schema') }));
    app.singleton('editor.protocol', () => new EditorProtocol(config.protocol));

    app.singleton('editor.unitOfWork', () => new EditorUnitOfWork({
      repository: app.resolve('editor.repository'),
      history: app.resolve('editor.history'),
      outbox: app.resolve('editor.outbox'),
      schema: app.resolve('editor.schema'),
      config,
      logger: safeResolve(app, 'logger', console),
    }));

    app.singleton('editor', () => new EditorEngine({
      config,
      schema: app.resolve('editor.schema'),
      repository: app.resolve('editor.repository'),
      history: app.resolve('editor.history'),
      outbox: app.resolve('editor.outbox'),
      unitOfWork: app.resolve('editor.unitOfWork'),
      renderer: app.resolve('editor.renderer.html'),
      plainTextRenderer: app.resolve('editor.renderer.text'),
      markdownRenderer: app.resolve('editor.renderer.markdown'),
      jsonRenderer: app.resolve('editor.renderer.json'),
      cache: app.resolve('editor.cache'),
      events: safeResolve(app, 'events'),
      logger: safeResolve(app, 'logger', console),
      authorizer: app.resolve('editor.authorizer'),
      rateLimiter: app.resolve('editor.rateLimiter'),
      metrics: app.resolve('editor.metrics'),
      audit: app.resolve('editor.audit'),
    }));

    app.singleton('editor.manager', () => app.resolve('editor').manager);
    app.singleton('editor.realtime', () => {
      this._bridge = new EditorRealtimeBridge({
        engine: app.resolve('editor'),
        events: safeResolve(app, 'events'),
        logger: safeResolve(app, 'logger', console),
        config,
      });
      return this._bridge;
    });
    app.singleton('editor.outbox.worker', () => {
      this._outboxWorker = new EditorOutboxWorker({
        outbox: app.resolve('editor.outbox'),
        events: safeResolve(app, 'events'),
        logger: safeResolve(app, 'logger', console),
        config: config.outbox,
      });
      return this._outboxWorker;
    });

    // RawNode Editor Studio is an additive application layer. It does not own
    // document mutation, persistence, realtime transport, or outbox semantics;
    // those remain owned by the existing Editor engine and provider bindings.
    app.singleton('editor.studio', () => {
      const studioConfig = safeConfig(frameworkConfig, 'editor-studio',
        safeConfig(frameworkConfig, 'editorStudio', {})) || {};
      this._studio = createEditorStudio({
        app,
        root: app.rootPath || app.basePath || process.cwd(),
        config: studioConfig,
        logger: safeResolve(app, 'logger', console),
      });
      return this._studio;
    });
    app.singleton('editor.definitions', () => app.resolve('editor.studio').registry);
    app.singleton('editor.stories', () => app.resolve('editor.studio').stories);
    app.singleton('editor.publications', () => app.resolve('editor.studio').publications);
    app.singleton('editor.comments', () => app.resolve('editor.studio').comments);
    app.singleton('editor.studio.manifest', () => app.resolve('editor.studio').manifest);
    app.singleton('editor.studio.generator', () => app.resolve('editor.studio').generator);
    app.singleton('editor.studio.preview', () => app.resolve('editor.studio').preview);
    app.singleton('editor.studio.integrity', () => app.resolve('editor.studio').integrity);
    app.singleton('editor.studio.server', () => app.resolve('editor.studio').server);

    for (const [key, CommandClass] of COMMANDS) {
      app.singleton(key, () => new CommandClass(app));
      tag(app, key, 'console.command', 'command', 'editor.command');
    }

    // Register Studio commands after the established Editor commands. The
    // collision policy is preserve, so existing public command contracts remain
    // authoritative while Studio contributes only additive command names.
    this._studioRegistration = registerEditorStudioCommands(
      app,
      app.resolve('editor.studio'),
      { collisionPolicy: 'preserve' },
    );

    // Laravel-like helper while preserving any existing application method.
    if (typeof app.editor !== 'function') {
      app.editor = (documentId = null, context = {}) => documentId == null
        ? app.resolve('editor.manager')
        : app.resolve('editor').document(documentId, context);
    }

    if (typeof app.editorStudio !== 'function') {
      app.editorStudio = () => app.resolve('editor.studio');
    }
    if (typeof app.editorDefinition !== 'function') {
      app.editorDefinition = async (name) => app.resolve('editor.studio').definition(name);
    }

    tag(app, 'editor', 'editor', 'content', 'runtime');
    tag(app, 'editor.metrics', 'editor', 'observability');
    tag(app, 'editor.authorizer', 'editor', 'security');
  }

  async boot(context = {}) {
    const app = this.app;
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(app);
    const config = app.resolve('editor.config');

    if (config.routes.enabled && !this._routesRegistered) {
      const router = safeResolve(app, 'router');
      if (router) {
        registerEditorRoutes(router, app, { config, protocol: app.resolve('editor.protocol') });
        this._routesRegistered = true;
      }
    }

    if (startBackground && config.realtime.enabled) {
      const ws = safeResolve(app, 'ws') || safeResolve(app, 'websocket') || safeResolve(app, 'io');
      if (ws) app.resolve('editor.realtime').attach(ws);
    }

    if (startBackground && config.outbox.enabled && config.outbox.worker) {
      await app.resolve('editor.outbox.worker').start();
    }

    const studio = app.resolve('editor.studio');
    if (studio.config?.enabled !== false && studio.config?.lifecycle?.initializeOnBoot !== false) {
      await studio.initialize({
        verifyManifest: studio.config?.manifest?.verifyOnBoot === true,
        buildManifest: studio.config?.manifest?.buildOnBoot === true,
      });
    }

    safeResolve(app, 'events')?.dispatch?.('editor:ready', {
      profile: config.profile,
      schemaVersion: app.resolve('editor.schema').version,
    });
  }

  async teardown() {
    await this._studio?.close?.();
    await this._outboxWorker?.close?.();
    await this._bridge?.close?.();
    await safeResolve(this.app, 'editor')?.close?.();
  }
}

