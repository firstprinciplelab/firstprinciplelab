'use strict';

import {
  CommentService,
  EditorialWorkflow,
  createEditorEnterprise,
} from '../Editor/EnterpriseSource.js';
import DocumentationEditorPolicy from '../Policies/DocumentationEditorPolicy.js';
import DocumentationExtension from '../Editor/Extensions/DocumentationExtension.js';
import RawMongoCommentRepository from '../Repositories/RawMongoCommentRepository.js';
import RawMongoWorkflowAuditRepository from '../Repositories/RawMongoWorkflowAuditRepository.js';
import EditorEventBus from '../Services/EditorEventBus.js';
import { currentEditorScope } from '../Services/EditorScope.js';
import ScopedDocumentService from '../Services/ScopedDocumentService.js';
import ScopedTransactionService from '../Services/ScopedTransactionService.js';
import RedisEditorFanout from '../Services/RedisEditorFanout.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}

export default class DocumentationStudioServiceProvider {
  static dependencies = ['app'];
  static priority = 19;

  constructor(app) {
    this.app = app;
    this.enterprise = null;
    this.fanout = null;
    this.disposers = [];
  }

  register() {
    this.app.singleton('documentation.editor.events', () => new EditorEventBus(this.app.resolve('events')));
    this.app.singleton('documentation.editor.policy', () => new DocumentationEditorPolicy(this.app.resolve('access')));
    this.app.singleton('documentation.editor.documents', () => new ScopedDocumentService(this.app.resolve('editor.repository')));
    this.app.singleton('documentation.editor.transactions', () => new ScopedTransactionService({
      documents: this.app.resolve('documentation.editor.documents'),
      history: this.app.resolve('editor.history'),
      events: this.app.resolve('documentation.editor.events'),
    }));
    this.app.singleton('documentation.comment.repository', () => new RawMongoCommentRepository({
      collection: process.env.EDITOR_COMMENTS_COLLECTION || 'editor_comments',
      database: process.env.MONGO_DB,
    }));
    this.app.singleton('documentation.workflow.audit', () => new RawMongoWorkflowAuditRepository({
      collection: process.env.EDITOR_WORKFLOW_AUDIT_COLLECTION || 'editor_workflow_audit',
      database: process.env.MONGO_DB,
    }));
    this.app.singleton('documentation.editor.comments', () => new CommentService({
      repository: this.app.resolve('documentation.comment.repository'),
      authorize: (action, actor, resource) => this.app.resolve('documentation.editor.policy')
        .authorize(action, actor, resource, currentEditorScope({ required: false }) || {}),
      events: this.app.resolve('documentation.editor.events'),
    }));
    this.app.singleton('documentation.editor.workflow', () => new EditorialWorkflow({
      repository: this.app.resolve('documentation.editor.documents'),
      authorize: (action, actor, document) => this.app.resolve('documentation.editor.policy')
        .authorize(action, actor, document, currentEditorScope({ required: false }) || {}),
      events: this.app.resolve('documentation.editor.events'),
    }));
  }

  async boot() {
    const policy = this.app.resolve('documentation.editor.policy');
    const events = this.app.resolve('documentation.editor.events');
    this.enterprise = await createEditorEnterprise({
      documents: this.app.resolve('documentation.editor.documents'),
      transactions: this.app.resolve('documentation.editor.transactions'),
      comments: this.app.resolve('documentation.editor.comments'),
      workflow: this.app.resolve('documentation.editor.workflow'),
      authorize: (action, actor, resource) => policy.authorize(action, actor, resource, currentEditorScope({ required: false }) || resource?.scope || {}),
      events,
      metrics: safeResolve(this.app, 'metrics'),
      extensions: [DocumentationExtension],
      view: this.app.resolve('view'),
      config: this.app.resolve('editor.config'),
    });
    this.app.instance('documentation.editor.enterprise', this.enterprise);

    const redis = safeResolve(this.app, 'redis');
    if (redis && process.env.EDITOR_REDIS_FANOUT === 'true') {
      this.fanout = new RedisEditorFanout(redis, { channel: process.env.EDITOR_REDIS_CHANNEL });
      await this.fanout.start((message) => events.emit('editor.cluster.fanout', message));
      for (const eventName of [
        'editor.transaction.committed',
        'editor.comment.created',
        'editor.comment.replied',
        'editor.comment.status',
        'editor.workflow.transitioned',
      ]) {
        this.disposers.push(events.on(eventName, (payload) => this.fanout?.publish(eventName, payload)));
      }
    }
  }

  async teardown() {
    for (const dispose of this.disposers.splice(0).reverse()) {
      try { await dispose(); } catch {}
    }
    await this.fanout?.close?.();
    await this.enterprise?.shutdown?.();
    await safeResolve(this.app, 'documentation.comment.repository')?.close?.();
    await safeResolve(this.app, 'documentation.workflow.audit')?.close?.();
    this.fanout = null;
    this.enterprise = null;
  }
}
