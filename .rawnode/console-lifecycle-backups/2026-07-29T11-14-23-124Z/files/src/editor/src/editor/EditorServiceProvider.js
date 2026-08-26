'use strict';

import { createEditorConfig, validateEditorConfig } from './config/EditorConfig.js';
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
import { configureRawMongoRuntime, rawMongoAvailable } from './storage/RawMongoRuntime.js';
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


function configureEditorStorageRuntime(app) {
  const candidates = [
    ['editor.rawmongo', safeResolve(app, 'editor.rawmongo')],
    ['rawmongo.facade', safeResolve(app, 'rawmongo.facade')],
    ['Mongo', safeResolve(app, 'Mongo')],
  ];

  for (const [binding, candidate] of candidates) {
    if (!candidate) continue;
    configureRawMongoRuntime(candidate, {
      source: `container:${binding}`,
      // Reconfiguration is safe when an application intentionally provides an
      // authoritative facade. This also supports isolated test applications.
      replace: true,
    });
    return true;
  }

  return rawMongoAvailable();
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

  constructor(app) {
    this.app = app;
    this._bridge = null;
    this._outboxWorker = null;
    this._routesRegistered = false;
  }

  register() {
    const app = this.app;

    // Do this before any repository factory can resolve. It removes the hidden
    // dependency on the editor package seeing the framework package's import map.
    configureEditorStorageRuntime(app);

    const frameworkConfig = safeResolve(app, 'config');
    const source = safeConfig(frameworkConfig, 'editor', {});
    const profile = source?.profile || process.env.EDITOR_PROFILE || 'compat';
    const config = createEditorConfig({ ...source, profile });
    const validation = validateEditorConfig(config);
    if (!validation.ok) {
      const error = new Error(`Invalid editor configuration: ${validation.errors.map((item) => item.message).join('; ')}`);
      error.code = 'EDITOR_CONFIG_INVALID';
      throw error;
    }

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

    for (const [key, CommandClass] of COMMANDS) {
      app.singleton(key, () => new CommandClass(app));
      tag(app, key, 'console.command', 'command', 'editor.command');
    }

    // Laravel-like helper while preserving any existing application method.
    if (typeof app.editor !== 'function') {
      app.editor = (documentId = null, context = {}) => documentId == null
        ? app.resolve('editor.manager')
        : app.resolve('editor').document(documentId, context);
    }

    tag(app, 'editor', 'editor', 'content', 'runtime');
    tag(app, 'editor.metrics', 'editor', 'observability');
    tag(app, 'editor.authorizer', 'editor', 'security');
  }

  async boot() {
    const app = this.app;
    const config = app.resolve('editor.config');

    if (config.routes.enabled && !this._routesRegistered) {
      const router = safeResolve(app, 'router');
      if (router) {
        registerEditorRoutes(router, app, { config, protocol: app.resolve('editor.protocol') });
        this._routesRegistered = true;
      }
    }

    if (config.realtime.enabled) {
      const ws = safeResolve(app, 'ws') || safeResolve(app, 'websocket') || safeResolve(app, 'io');
      if (ws) app.resolve('editor.realtime').attach(ws);
    }

    if (config.outbox.enabled && config.outbox.worker) app.resolve('editor.outbox.worker').start();
    safeResolve(app, 'events')?.dispatch?.('editor:ready', {
      profile: config.profile,
      schemaVersion: app.resolve('editor.schema').version,
    });
  }

  async teardown() {
    await this._outboxWorker?.close?.();
    await this._bridge?.close?.();
    await safeResolve(this.app, 'editor')?.close?.();
  }
}