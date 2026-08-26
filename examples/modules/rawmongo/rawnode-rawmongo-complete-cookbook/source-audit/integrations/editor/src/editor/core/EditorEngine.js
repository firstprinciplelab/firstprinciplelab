'use strict';

import { createDefaultEditorSchema } from './Schema.js';
import { createEditorDocument, normalizeEditorDocument, getEditorPlainText } from './Document.js';
import { normalizeEditorOperation } from './Operation.js';
import {
  EditorConflictError,
  EditorNotFoundError,
  EditorValidationError,
  asEditorError,
} from './EditorError.js';
import { throwIfAborted } from './Limits.js';
import { HtmlRenderer } from '../renderers/HtmlRenderer.js';
import { PlainTextRenderer } from '../renderers/PlainTextRenderer.js';
import { MarkdownRenderer } from '../renderers/MarkdownRenderer.js';
import { JsonRenderer } from '../renderers/JsonRenderer.js';
import { createEditorConfig } from '../config/EditorConfig.js';
import { createEditorContext } from '../application/EditorContext.js';
import { EditorUnitOfWork } from '../application/EditorUnitOfWork.js';
import { EditorManager, EditorDocumentHandle } from '../application/EditorManager.js';
import { EditorCacheRepository } from '../storage/EditorCacheRepository.js';
import { EditorAuthorizer, EDITOR_ACTIONS } from '../security/EditorAuthorizer.js';
import { EditorRateLimiter } from '../security/EditorRateLimiter.js';
import { EditorMetrics } from '../observability/EditorMetrics.js';
import { EditorAudit } from '../observability/EditorAudit.js';
import { EditorHealth } from '../observability/EditorHealth.js';
import { RevisionService } from '../history/RevisionService.js';

function hasMethod(value, method) {
  return !!value && typeof value[method] === 'function';
}

export class EditorEngine {
  constructor(options = {}) {
    const config = options.config?.profile ? options.config : createEditorConfig(options.config || { profile: 'compat' });
    const schema = options.schema || createDefaultEditorSchema({
      version: config.schema.version,
      unknownBlockPolicy: config.schema.unknownBlockPolicy,
      duplicateRegistration: config.schema.duplicateRegistration,
      security: config.security,
      limits: config.security.limits,
      codeTheme: config.rendering.codeTheme,
    });

    if (!options.repository) throw new Error('[editor] repository is required');

    this.config = config;
    this.schema = schema;
    this.repository = options.repository;
    this.historyRepository = options.history || null;
    this.outbox = options.outbox || null;
    this.logger = options.logger || console;
    this.events = options.events || null;

    this.renderer = options.renderer || new HtmlRenderer({
      schema,
      cacheBlocks: config.rendering.cacheBlocks,
      maxCachedBlocks: config.rendering.maxCachedBlocks,
      maxOutputBytes: config.rendering.maxOutputBytes,
    });
    this.plainTextRenderer = options.plainTextRenderer || new PlainTextRenderer({ schema });
    this.markdownRenderer = options.markdownRenderer || new MarkdownRenderer({ schema });
    this.jsonRenderer = options.jsonRenderer || new JsonRenderer({ schema });

    this.cache = options.cache instanceof EditorCacheRepository
      ? options.cache
      : new EditorCacheRepository(options.cache || null, { ...config.cache, logger: this.logger });
    this.authorizer = options.authorizer || new EditorAuthorizer({
      defaultAuthorization: config.security.defaultAuthorization,
      access: options.access,
      gate: options.gate,
      policy: options.policy,
      logger: this.logger,
    });
    this.rateLimiter = options.rateLimiter || new EditorRateLimiter(config.security.rateLimit);
    this.metrics = options.metrics || new EditorMetrics({ ...config.observability, prefix: config.observability.metricsPrefix });
    this.audit = options.audit || new EditorAudit({
      enabled: config.observability.audit,
      events: this.events,
      logger: this.logger,
      repository: options.auditRepository,
    });

    this.unitOfWork = options.unitOfWork || new EditorUnitOfWork({
      repository: this.repository,
      history: this.historyRepository,
      outbox: this.outbox,
      schema,
      config,
      logger: this.logger,
    });
    this.revisionService = options.revisionService || new RevisionService({ history: this.historyRepository });
    this.manager = new EditorManager(this);

    // Backward-compatible public fields.
    this.history = this.historyRepository;
    this.snapshotEvery = config.revisions.snapshotEvery;
    this.cachePrefix = config.cache.prefix;
    this.closed = false;
  }

  cacheKey(id, context = {}) {
    return this.cache.key(id, context);
  }

  document(id, context = {}) {
    return new EditorDocumentHandle(this, id, context);
  }

  for(id, context = {}) {
    return this.document(id, context);
  }

  _context(input = {}, transport = 'internal') {
    const source = input?.context && typeof input.context === 'object' ? { ...input.context, signal: input.signal || input.context.signal } : input;
    return createEditorContext(source || {}, {
      transport: source?.transport || transport,
      requireAuthentication: this.config.security.requireAuthentication,
      tenancyRequired: this.config.security.tenancy.enabled && this.config.security.tenancy.required,
    });
  }

  _assertMutable() {
    if (this.config.profile === 'readonly') {
      throw new EditorValidationError('The editor is running in read-only mode.', {
        code: 'EDITOR_READ_ONLY',
        statusCode: 403,
      });
    }
  }

  async _authorize(action, resource, context) {
    this.schema.security.assertAuthenticated(context);
    this.rateLimiter.consume(action, context);
    return this.authorizer.authorize(action, resource, context);
  }

  _scope(context, extra = {}) {
    return {
      tenantId: context.tenantId,
      workspaceId: context.workspaceId,
      context,
      signal: context.signal,
      ...extra,
    };
  }

  async _dispatch(event, payload) {
    try {
      if (typeof this.events?.dispatchDeferred === 'function') this.events.dispatchDeferred(event, payload);
      else if (typeof this.events?.dispatch === 'function') this.events.dispatch(event, payload);
      else if (typeof this.events?.emit === 'function') this.events.emit(event, payload);
    } catch (error) {
      this.logger?.warn?.('[editor] post-commit event dispatch failed', { event, error: error?.message });
    }
  }

  async _cacheDocument(document, context) {
    try { await this.cache.set(document, context); }
    catch (error) { this.logger?.warn?.('[editor] cache write failed', { error: error?.message }); }
  }

  async create(input = {}, contextInput = {}) {
    this._assertMutable();
    const context = this._context(contextInput);
    throwIfAborted(context.signal);
    const documentId = String(input.id || '').trim() || undefined;
    await this._authorize(EDITOR_ACTIONS.CREATE, { id: documentId, ...input }, context);
    const stop = this.metrics.start('create_duration_seconds');

    try {
      const document = createEditorDocument({
        ...input,
        tenantId: context.tenantId ?? input.tenantId,
        workspaceId: context.workspaceId ?? input.workspaceId,
      }, this.schema, context);
      const saved = await this.repository.create(document, { ...this._scope(context), returnExisting: true });
      const normalized = normalizeEditorDocument(saved || document, this.schema);
      await this._cacheDocument(normalized, context);
      const payload = {
        documentId: normalized.id,
        version: normalized.version,
        actorId: context.actorId,
        tenantId: context.tenantId,
        workspaceId: context.workspaceId,
      };
      await this._dispatch('editor:document:created', payload);
      await this.audit.record('editor.document.create', context, normalized, { version: normalized.version });
      this.metrics.inc('documents_created_total');
      stop({ labels: { result: 'ok' } });
      return normalized;
    } catch (error) {
      this.metrics.inc('errors_total', { operation: 'create' });
      stop({ labels: { result: 'error' }, error: error?.code || error?.message });
      throw asEditorError(error);
    }
  }

  async get(id, options = {}) {
    const documentId = String(id || '').trim();
    if (!documentId) throw new EditorValidationError('[editor] document id is required', { code: 'EDITOR_DOCUMENT_ID_REQUIRED' });
    const context = this._context(options, options.transport || 'internal');
    throwIfAborted(context.signal);
    await this._authorize(EDITOR_ACTIONS.VIEW, { id: documentId }, context);
    const stop = this.metrics.start('get_duration_seconds');

    try {
      const loader = async () => {
        const found = await this.repository.find(documentId, this._scope(context));
        return found ? normalizeEditorDocument(found, this.schema) : null;
      };
      const found = options.bypassCache || this.config.cache.enabled === false
        ? await loader()
        : await this.cache.remember(documentId, context, loader);

      if (!found && options.create === true) {
        const created = await this.create({ id: documentId, title: options.title || 'Untitled' }, context);
        stop({ labels: { result: 'created' } });
        return created;
      }
      this.metrics.inc('cache_reads_total', { result: found ? 'hit_or_load' : 'miss' });
      stop({ labels: { result: found ? 'found' : 'missing' } });
      return found;
    } catch (error) {
      stop({ labels: { result: 'error' }, error: error?.code || error?.message });
      throw asEditorError(error);
    }
  }

  async save(document, contextInput = {}) {
    this._assertMutable();
    const context = this._context(contextInput);
    throwIfAborted(context.signal);
    const normalized = normalizeEditorDocument({
      ...document,
      tenantId: context.tenantId ?? document?.tenantId,
      workspaceId: context.workspaceId ?? document?.workspaceId,
    }, this.schema);
    await this._authorize(EDITOR_ACTIONS.UPDATE, normalized, context);

    const expectedVersion = Number.isFinite(Number(contextInput.expectedVersion))
      ? Number(contextInput.expectedVersion)
      : null;
    if (expectedVersion !== null || this.config.persistence.strictLegacySave) {
      const expected = expectedVersion ?? Number(document?.version || 0);
      const result = await this.apply(normalized.id, {
        type: 'replace_document',
        baseVersion: expected,
        document: normalized,
      }, context);
      return result.document;
    }

    try {
      const saved = normalizeEditorDocument(await this.repository.save(normalized, this._scope(context)), this.schema);
      await this._cacheDocument(saved, context);
      const payload = {
        documentId: saved.id,
        version: saved.version,
        actorId: context.actorId,
        tenantId: context.tenantId,
        workspaceId: context.workspaceId,
      };
      await this._dispatch('editor:document:saved', payload);
      await this.audit.record('editor.document.save_legacy', context, saved, { version: saved.version });
      this.metrics.inc('legacy_saves_total');
      return saved;
    } catch (error) {
      throw asEditorError(error, { code: 'EDITOR_SAVE_ERROR' });
    }
  }

  async apply(documentId, operation, contextInput = {}) {
    this._assertMutable();
    const context = this._context(contextInput, contextInput.transport || 'internal');
    throwIfAborted(context.signal);
    const id = String(documentId || operation?.documentId || '').trim();
    await this._authorize(EDITOR_ACTIONS.UPDATE, { id }, context);
    const operationType = String(operation?.type || 'unknown');
    const stop = this.metrics.start('operation_duration_seconds', { type: operationType });

    try {
      const result = await this.unitOfWork.commit(id, operation, context);
      if (!result.document) throw new EditorNotFoundError('Committed editor document is unavailable.', { code: 'EDITOR_COMMIT_RESULT_MISSING' });
      await this._cacheDocument(result.document, context);

      const payload = {
        documentId: result.document.id,
        version: result.document.version,
        operation: result.operation,
        actorId: context.actorId,
        tenantId: context.tenantId,
        workspaceId: context.workspaceId,
        duplicate: result.duplicate === true,
        atomic: result.atomic === true,
      };
      await this._dispatch('editor:operation:applied', payload);
      await this._dispatch('editor:document:updated', payload);
      await this.audit.record('editor.document.update', context, result.document, {
        operationId: result.operation.id,
        version: result.document.version,
      });

      this.metrics.inc('operations_total', { type: operationType, result: result.duplicate ? 'duplicate' : 'committed' });
      if (result.duplicate) this.metrics.inc('duplicate_operations_total', { type: operationType });
      stop({ labels: { result: result.duplicate ? 'duplicate' : 'ok', atomic: result.atomic ? 'yes' : 'no' } });
      return result;
    } catch (error) {
      const normalizedError = asEditorError(error);
      const result = normalizedError instanceof EditorConflictError ? 'conflict' : 'error';
      this.metrics.inc('operations_total', { type: operationType, result });
      if (result === 'conflict') this.metrics.inc('conflicts_total', { type: operationType });
      stop({ labels: { result }, error: normalizedError.code });
      await this.audit.record('editor.document.update', context, { id }, {
        operationId: operation?.id,
        success: false,
        code: normalizedError.code,
      });
      throw normalizedError;
    }
  }

  async delete(documentId, contextInput = {}) {
    this._assertMutable();
    const context = this._context(contextInput);
    const document = await this.get(documentId, { context, bypassCache: true, create: false });
    if (!document) throw new EditorNotFoundError('Editor document was not found.');
    await this._authorize(EDITOR_ACTIONS.DELETE, document, context);
    const deleted = await this.repository.delete(documentId, this._scope(context));
    if (deleted) {
      await this.cache.forget(documentId, context);
      await this._dispatch('editor:document:deleted', {
        documentId: String(documentId), actorId: context.actorId, tenantId: context.tenantId, workspaceId: context.workspaceId,
      });
      await this.audit.record('editor.document.delete', context, document, { version: document.version });
      this.metrics.inc('documents_deleted_total');
    }
    return deleted;
  }

  async renderHtml(documentIdOrDocument, options = {}) {
    const context = this._context(options, options.transport || 'internal');
    const document = typeof documentIdOrDocument === 'string'
      ? await this.get(documentIdOrDocument, { context, create: false })
      : normalizeEditorDocument(documentIdOrDocument, this.schema);
    if (!document) return '';
    const stop = this.metrics.start('render_duration_seconds', { format: 'html' });
    try {
      const output = this.renderer.render(document, { ...options, context, signal: context.signal });
      this.metrics.inc('renders_total', { format: 'html', result: 'ok' });
      stop({ labels: { result: 'ok' } });
      return output;
    } catch (error) {
      this.metrics.inc('renders_total', { format: 'html', result: 'error' });
      stop({ labels: { result: 'error' }, error: error?.code || error?.message });
      throw asEditorError(error);
    }
  }

  async renderHtmlStream(documentIdOrDocument, options = {}) {
    const context = this._context(options, options.transport || 'internal');
    const document = typeof documentIdOrDocument === 'string'
      ? await this.get(documentIdOrDocument, { context, create: false })
      : normalizeEditorDocument(documentIdOrDocument, this.schema);
    if (!document) return null;
    return this.renderer.renderStream(document, { ...options, context, signal: context.signal });
  }

  async plainText(documentIdOrDocument, contextInput = {}) {
    const context = this._context(contextInput);
    const document = typeof documentIdOrDocument === 'string'
      ? await this.get(documentIdOrDocument, { context, create: false })
      : normalizeEditorDocument(documentIdOrDocument, this.schema);
    return document ? this.plainTextRenderer.render(document) : '';
  }

  async render(documentIdOrDocument, format = 'html', options = {}) {
    if (format === 'html') return this.renderHtml(documentIdOrDocument, options);
    const context = this._context(options);
    const document = typeof documentIdOrDocument === 'string'
      ? await this.get(documentIdOrDocument, { context, create: false })
      : normalizeEditorDocument(documentIdOrDocument, this.schema);
    if (!document) return '';
    if (format === 'text') return this.plainTextRenderer.render(document);
    if (format === 'markdown' || format === 'md') return this.markdownRenderer.render(document);
    if (format === 'json') return this.jsonRenderer.render(document, options);
    throw new EditorValidationError(`Unknown editor render format "${format}".`, { code: 'EDITOR_RENDER_FORMAT_UNKNOWN' });
  }

  async history(documentId, options = {}) {
    const context = this._context(options);
    await this._authorize(EDITOR_ACTIONS.HISTORY_VIEW, { id: documentId }, context);
    return this.historyRepository?.listOperations?.(documentId, {
      ...this._scope(context),
      limit: Math.min(this.config.revisions.maxPageSize, Number(options.limit) || 100),
      afterVersion: options.afterVersion,
    }) || [];
  }

  async operationsSince(documentId, version, options = {}) {
    const context = this._context(options);
    await this._authorize(EDITOR_ACTIONS.VIEW, { id: documentId }, context);
    return this.historyRepository?.operationsSince?.(documentId, version, {
      ...this._scope(context),
      limit: Math.min(this.config.security.limits.maxReplayOperations, Number(options.limit) || this.config.realtime.replayLimit),
    }) || [];
  }

  async revisions(documentId, options = {}) {
    const context = this._context(options);
    await this._authorize(EDITOR_ACTIONS.HISTORY_VIEW, { id: documentId }, context);
    return this.revisionService.list(documentId, {
      ...this._scope(context),
      limit: Math.min(this.config.revisions.maxPageSize, Number(options.limit) || 100),
    });
  }

  async revision(documentId, version, contextInput = {}) {
    const context = this._context(contextInput);
    await this._authorize(EDITOR_ACTIONS.HISTORY_VIEW, { id: documentId }, context);
    return this.revisionService.get(documentId, version, this._scope(context));
  }

  async compareRevisions(documentId, leftVersion, rightVersion, contextInput = {}) {
    const context = this._context(contextInput);
    await this._authorize(EDITOR_ACTIONS.HISTORY_VIEW, { id: documentId }, context);
    return this.revisionService.compare(documentId, leftVersion, rightVersion, this._scope(context));
  }

  async restore(documentId, version, contextInput = {}) {
    this._assertMutable();
    const context = this._context(contextInput);
    await this._authorize(EDITOR_ACTIONS.HISTORY_RESTORE, { id: documentId }, context);
    const [revision, current] = await Promise.all([
      this.revisionService.get(documentId, version, this._scope(context)),
      this.get(documentId, { context, bypassCache: true, create: false }),
    ]);
    if (!current) throw new EditorNotFoundError('Editor document was not found.');
    return this.apply(documentId, {
      id: normalizeEditorOperation({ type: 'replace_document', document: revision.document }).id,
      type: 'replace_document',
      baseVersion: current.version,
      document: revision.document,
    }, context);
  }

  async health(options = {}) {
    const health = new EditorHealth({
      repository: this.repository,
      history: this.historyRepository,
      outbox: this.outbox,
      schema: this.schema,
      config: this.config,
      realtime: options.realtime,
    });
    return health.check(options);
  }

  metricsSnapshot() {
    return this.metrics.snapshot();
  }

  prometheus() {
    return this.metrics.prometheus();
  }

  snapshot() {
    return {
      config: this.config,
      schema: this.schema.snapshot?.() || null,
      renderer: this.renderer.snapshot?.() || null,
      metrics: this.metrics.snapshot(),
      closed: this.closed,
    };
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    this.renderer.clearCache?.();
    this.rateLimiter.clear?.();
    for (const target of [this.outbox, this.historyRepository, this.repository]) {
      if (hasMethod(target, 'close')) {
        try { await target.close(); } catch (error) { this.logger?.warn?.('[editor] close failed', { error: error?.message }); }
      }
    }
  }
}
