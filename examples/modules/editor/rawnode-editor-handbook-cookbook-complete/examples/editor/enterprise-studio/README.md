# Complete Application B — Enterprise Collaborative Documentation Studio

**Source-verified** · **Test-verified** · **Node tests executed** · **Integration example** · **Real browser/infrastructure validation required**

## Purpose

A coherent production-oriented, tenant- and workspace-scoped Editor Studio using protocol v3, RawSocketClient, compiler-owned WebSocket routes, durable offline replay, presence, comments, revisions, workflow, RawMongo repositories, Redis fanout, observability, and deterministic teardown.

## Runtime

Full RawNode application with Editor Core/Client/Enterprise/Studio, RawMongo, Redis when multi-node fanout is enabled, RawNode View, Reactive, Auth, Access, Events, Cache, and the existing Unified endpoint.

## Prerequisites

- Apply the additive Enterprise/Studio source and export proposal included in this cookbook, or retain the isolated `EnterpriseSource.js` bridge.
- Run Core Editor migrations and `20260731020000_create_documentation_studio_collections.js`.
- Provide authenticated tenant and workspace middleware for every HTTP and WebSocket operation.
- Use RawSocketClient as the only physical browser WebSocket owner.

## Ownership and request flow

```text
RawNode View docs.studio shell
        ↓
documentation-studio.js → focused main.js modules
        ↓
RawEditor owns canvas, selection, IME, and optimistic Core state
        ↓
Editor adapter converts Core operations to immutable protocol-v3 transactions
        ↓
EditorRealtimeClient → RawSocketTransport → existing RawSocketClient
        ↓
RawNode WebSocket route compiler (/editor namespace)
        ↓
EditorScope → policy → gateway → scoped document/transaction/comment/workflow services
        ↓
RawMongo + history + workflow audit + Events/Redis fanout
```

## Exact file structure

```text
├── .env.example
├── app
│   ├── Editor
│   │   ├── EnterpriseSource.js
│   │   └── Extensions
│   │       └── DocumentationExtension.js
│   ├── Http
│   │   └── Controllers
│   │       ├── StudioApiController.js
│   │       └── StudioController.js
│   ├── Policies
│   │   └── DocumentationEditorPolicy.js
│   ├── Providers
│   │   └── DocumentationStudioServiceProvider.js
│   ├── Repositories
│   │   ├── RawMongoCommentRepository.js
│   │   └── RawMongoWorkflowAuditRepository.js
│   └── Services
│       ├── EditorEventBus.js
│       ├── EditorScope.js
│       ├── RedisEditorFanout.js
│       ├── ScopedDocumentService.js
│       └── ScopedTransactionService.js
├── config
│   ├── editor.enterprise.js
│   └── importmap.js
├── database
│   └── migrations
│       └── 20260731020000_create_documentation_studio_collections.js
├── manual-browser-validation.md
├── resources
│   ├── assets
│   │   ├── css
│   │   │   └── documentation-studio.css
│   │   └── js
│   │       ├── documentation-studio
│   │       │   ├── editor-adapter.js
│   │       │   ├── main.js
│   │       │   └── ws-routes.js
│   │       └── documentation-studio.js
│   └── views
│       ├── docs
│       │   ├── show.rnv
│       │   └── studio.rnv
│       └── layouts
│           ├── docs.rnv
│           └── studio.rnv
├── routes
│   ├── web.js
│   └── ws.js
└── tests
    └── enterprise-studio.test.js
```

## Installation and run sequence

1. Copy the application files into a RawNode project without changing their relative paths.
2. Register `DocumentationStudioServiceProvider` after Editor, Events, Access, View, RawMongo, Cache, and WebSocket providers.
3. Merge `config/importmap.js`, load `routes/web.js` and `routes/ws.js`, and publish the CSS/JS/View assets.
4. Run all Editor and Studio migrations. Enable `EDITOR_REDIS_FANOUT=true` only when RawNode Redis is configured.
5. Start with `node raw serve`, open the Studio route in two authenticated browser sessions, and execute the manual browser/deployment matrix.

## Verification

```bash
node --test examples/editor/enterprise-studio/tests/enterprise-studio.test.js
```

Expected verification:

- Eight Node/source-contract tests pass.
- The Studio shell uses one RawSocketClient and no direct native WebSocket.
- Tenant/workspace scope survives async work and is applied to document, comment, workflow, and history persistence.
- Published documentation uses the reader-only layout without loading Editor Studio JavaScript.

## Security, cleanup, and performance notes

- Authentication, authorization, membership, tenant identity, and workspace identity are server-derived and fail closed.
- Raw HTML and data-image handling remain disabled unless an explicit trusted policy allows them.
- Browser code owns no server and creates no second WebSocket transport.
- Event listeners, offline state, realtime clients, providers, fanout subscriptions, and repositories are closed by their canonical owners.
- Large documents remain subject to configured byte, block, depth, pending-operation, ACK, and queue limits.
- Reader pages use server rendering and omit the editing runtime.

## Validation boundary

The included Node tests and source/import checks were executed for this package. The package does not claim real-browser success for caret behavior, IME, clipboard, drag/drop, screen readers, mobile layout, offline IndexedDB, reconnect storms, or multi-tab lifecycle. It also does not claim live RawMongo, Redis, TLS/origin/proxy, outbox lease, backup/restore, or multi-node convergence testing. Use the supplied manual and deployment matrices before production promotion.

## Complete file payloads

Every active file is reproduced below from the adjacent source tree. These payloads are authoritative for this cookbook release.

**File**: `examples/editor/enterprise-studio/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````dotenv
EDITOR_PROFILE=production
EDITOR_STUDIO_ENABLED=true
EDITOR_REALTIME_ENABLED=true
EDITOR_COMMENTS_ENABLED=true
EDITOR_ACK_TIMEOUT=10000
EDITOR_MAX_PENDING=256
EDITOR_PRESENCE_TTL=45000
EDITOR_AUTOSAVE_MS=1500
EDITOR_REQUIRE_AUTH=true
EDITOR_AUTHORIZATION_DEFAULT=deny
EDITOR_TENANCY=true
EDITOR_TENANCY_REQUIRED=true
EDITOR_OUTBOX=true
EDITOR_OUTBOX_WORKER=true
EDITOR_ALLOW_RAW_HTML=false
EDITOR_DATA_IMAGES=false
``````

**File**: `examples/editor/enterprise-studio/app/Editor/EnterpriseSource.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

/**
 * Isolated bridge for the additive Editor Enterprise layer.
 *
 * Prefer the public package export once it is published. The fallback matches
 * the current RawNode monorepo layout when this application is copied to the
 * framework root. Keeping this bridge in one file prevents internal paths from
 * spreading through application code.
 */
let Enterprise;
try {
  Enterprise = await import('rawnode/editor/enterprise');
} catch (publicError) {
  try {
    const fallback = new URL('../../../src/editor/enterprise/index.js', import.meta.url).href;
    Enterprise = await import(fallback);
  } catch (internalError) {
    throw new AggregateError(
      [publicError, internalError],
      'RawNode Editor Enterprise is unavailable. Publish rawnode/editor/enterprise or install src/editor/enterprise.',
    );
  }
}

export const CommentService = Enterprise.CommentService;
export const EditorialWorkflow = Enterprise.EditorialWorkflow;
export const EditorTransaction = Enterprise.EditorTransaction;
export const RebaseEngine = Enterprise.RebaseEngine;
export const createEditorEnterprise = Enterprise.createEditorEnterprise;
export const createProtocolEnvelope = Enterprise.createProtocolEnvelope;
export const registerEditorRealtimeRoutes = Enterprise.registerEditorRealtimeRoutes;

export default Enterprise;
``````

**File**: `examples/editor/enterprise-studio/app/Editor/Extensions/DocumentationExtension.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

export const DocumentationExtension = Object.freeze({
  name: 'documentation',
  version: '1.0.0',
  dependencies: ['rawnode.core'],
  capabilities: ['documentation-admonitions'],
  nodes: [{
    name: 'docs.admonition',
    group: 'block',
    text: true,
    attrs: {
      kind: { default: 'note' },
      title: { default: 'Note' },
    },
  }],
  commands: [{
    name: 'docs.insertAdmonition',
    label: 'Insert admonition',
    execute({ editor }, kind = 'note') {
      return editor?.insertBlock?.({
        id: crypto.randomUUID(),
        type: 'docs.admonition',
        attrs: { kind, title: kind[0].toUpperCase() + kind.slice(1) },
        text: '',
      });
    },
  }],
});

export default DocumentationExtension;
``````

**File**: `examples/editor/enterprise-studio/app/Http/Controllers/StudioApiController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  EditorAuthorizationError,
  EditorError,
  EditorInputError,
  sendEditorError,
  sendJson,
} from 'rawnode/editor';
import { runInEditorScope } from '../../Services/EditorScope.js';

function scopeFromRequest(req) {
  return {
    tenantId: req.params.tenantId,
    workspaceId: req.params.workspaceId,
    actor: req.user,
    actorId: req.user?.id || req.user?._id || null,
    requestId: req.id || req.requestId,
    transport: 'http',
    signal: req.signal,
  };
}

async function requestBody(req) {
  if (req?.body && typeof req.body === 'object') return req.body;
  if (typeof req?.json === 'function') return await req.json();
  return {};
}

function statusFor(error) {
  if (Number.isInteger(error?.statusCode)) return error.statusCode;
  if (Number.isInteger(error?.status)) return error.status;
  const code = String(error?.code || '');
  if (code.includes('FORBIDDEN')) return 403;
  if (code.includes('NOT_FOUND')) return 404;
  if (code.includes('CONFLICT') || code.includes('TRANSITION')) return 409;
  if (code.includes('INVALID') || code.includes('COMMENT') || code.includes('PROTOCOL')) return 422;
  return 500;
}

function asTransportError(error) {
  if (error instanceof EditorError) return error;
  return new EditorError(error?.message || 'Documentation Studio request failed.', {
    code: error?.code || 'EDITOR_STUDIO_ERROR',
    statusCode: statusFor(error),
    details: error?.details || null,
    retryable: error?.retryable === true,
    expose: statusFor(error) < 500,
    cause: error,
  });
}

export default class StudioApiController {
  constructor(app) { this.app = app; }

  async #run(req, res, callback) {
    const scope = scopeFromRequest(req);
    try {
      return await runInEditorScope(scope, () => callback(scope));
    } catch (error) {
      return sendEditorError(res, asTransportError(error), {
        requestId: scope.requestId,
        exposeInternal: process.env.NODE_ENV !== 'production',
        includeDetails: process.env.NODE_ENV !== 'production',
      });
    }
  }

  async #authorize(action, scope, resource) {
    const allowed = await this.app.resolve('documentation.editor.policy')
      .authorize(action, scope.actor, resource, scope);
    if (!allowed) throw new EditorAuthorizationError('Documentation Editor action is forbidden.');
  }

  async revisions(req, res) {
    return this.#run(req, res, async (scope) => {
      const documentId = req.params.documentId;
      await this.#authorize('editor.read', scope, { documentId });
      const revisions = await this.app.resolve('editor').revisions(documentId, {
        context: scope,
        limit: req.query?.limit,
      });
      return sendJson(res, 200, { ok: true, revisions }, { 'x-request-id': scope.requestId });
    });
  }

  async diff(req, res) {
    return this.#run(req, res, async (scope) => {
      const documentId = req.params.documentId;
      await this.#authorize('editor.read', scope, { documentId });
      const diff = await this.app.resolve('editor').compareRevisions(
        documentId,
        req.params.leftVersion,
        req.params.rightVersion,
        scope,
      );
      return sendJson(res, 200, { ok: true, diff }, { 'x-request-id': scope.requestId });
    });
  }

  async restore(req, res) {
    return this.#run(req, res, async (scope) => {
      const documentId = req.params.documentId;
      await this.#authorize('editor.restore', scope, { documentId });
      const result = await this.app.resolve('editor').restore(documentId, req.params.version, scope);
      return sendJson(res, 200, {
        ok: true,
        document: result.document,
        operation: result.operation,
      }, { 'x-request-id': scope.requestId });
    });
  }

  async comments(req, res) {
    return this.#run(req, res, async (scope) => {
      const documentId = req.params.documentId;
      await this.#authorize('editor.read', scope, { documentId });
      const comments = await this.app.resolve('documentation.editor.comments').list(documentId);
      return sendJson(res, 200, { ok: true, comments }, { 'x-request-id': scope.requestId });
    });
  }

  async createComment(req, res) {
    return this.#run(req, res, async (scope) => {
      const input = await requestBody(req);
      const anchor = input.anchor;
      if (!anchor || typeof anchor.blockId !== 'string' || !anchor.blockId) {
        throw new EditorInputError('A comment anchor with blockId is required.', {
          code: 'EDITOR_COMMENT_ANCHOR_INVALID',
        });
      }
      const thread = await this.app.resolve('documentation.editor.comments').createThread({
        documentId: req.params.documentId,
        anchor: {
          blockId: anchor.blockId,
          from: Math.max(0, Number(anchor.from) || 0),
          to: Math.max(0, Number(anchor.to) || Number(anchor.from) || 0),
        },
        body: input.body,
        actor: scope.actor,
        metadata: input.metadata || {},
      });
      return sendJson(res, 201, { ok: true, thread }, { 'x-request-id': scope.requestId });
    });
  }

  async replyComment(req, res) {
    return this.#run(req, res, async (scope) => {
      const input = await requestBody(req);
      const thread = await this.app.resolve('documentation.editor.comments').reply(
        req.params.threadId,
        { body: input.body, actor: scope.actor },
      );
      return sendJson(res, 200, { ok: true, thread }, { 'x-request-id': scope.requestId });
    });
  }

  async resolveComment(req, res) {
    return this.#run(req, res, async (scope) => {
      const input = await requestBody(req);
      const thread = await this.app.resolve('documentation.editor.comments').resolve(
        req.params.threadId,
        { actor: scope.actor, resolved: input.resolved !== false },
      );
      return sendJson(res, 200, { ok: true, thread }, { 'x-request-id': scope.requestId });
    });
  }

  async transitionWorkflow(req, res) {
    return this.#run(req, res, async (scope) => {
      const input = await requestBody(req);
      const documentId = req.params.documentId;
      if (typeof input.to !== 'string' || !input.to) {
        throw new EditorInputError('Workflow destination state is required.', {
          code: 'EDITOR_WORKFLOW_STATE_REQUIRED',
        });
      }
      const documents = this.app.resolve('documentation.editor.documents');
      const document = await documents.get(documentId);
      if (!document) {
        throw new EditorError('Document not found.', {
          code: 'EDITOR_NOT_FOUND',
          statusCode: 404,
          expose: true,
        });
      }
      const saved = await this.app.resolve('documentation.editor.workflow').transition(document, {
        to: input.to,
        actor: scope.actor,
        reason: input.reason || null,
        expectedVersion: input.expectedVersion == null
          ? document.version
          : Number(input.expectedVersion),
      });
      const history = saved.workflow?.history || [];
      const entry = history.at(-1) || null;
      if (entry) {
        await this.app.resolve('documentation.workflow.audit').record({ document: saved, entry, scope });
      }
      return sendJson(res, 200, { ok: true, document: saved }, { 'x-request-id': scope.requestId });
    });
  }

  async workflowAudit(req, res) {
    return this.#run(req, res, async (scope) => {
      await this.#authorize('editor.read', scope, { documentId: req.params.documentId });
      const entries = await this.app.resolve('documentation.workflow.audit').list({
        tenantId: scope.tenantId,
        workspaceId: scope.workspaceId,
        documentId: req.params.documentId,
        limit: req.query?.limit,
      });
      return sendJson(res, 200, { ok: true, entries }, { 'x-request-id': scope.requestId });
    });
  }
}
``````

**File**: `examples/editor/enterprise-studio/app/Http/Controllers/StudioController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { runInEditorScope } from '../../Services/EditorScope.js';

function scopeFromRequest(req) {
  return {
    tenantId: req.params.tenantId || req.tenant?.id,
    workspaceId: req.params.workspaceId || req.workspace?.id,
    actor: req.user,
    actorId: req.user?.id || req.user?._id || null,
    requestId: req.id || req.requestId,
    transport: 'http',
    signal: req.signal,
  };
}

function json(res, status, payload) {
  const target = res.status?.(status) || res;
  return target.json?.(payload) ?? payload;
}

export default class StudioController {
  constructor(app) { this.app = app; }

  async show(req, res) {
    const scope = scopeFromRequest(req);
    return runInEditorScope(scope, async () => {
      const document = await this.app.resolve('documentation.editor.documents').get(req.params.documentId);
      if (!document) return json(res, 404, { ok: false, error: { code: 'EDITOR_NOT_FOUND', message: 'Document not found.' } });
      const allowed = await this.app.resolve('documentation.editor.policy').authorize('editor.read', scope.actor, document, scope);
      if (!allowed) return json(res, 403, { ok: false, error: { code: 'EDITOR_FORBIDDEN', message: 'Editor access is forbidden.' } });
      const apiBase = `/api/studio/${encodeURIComponent(scope.tenantId)}/${encodeURIComponent(scope.workspaceId)}/${encodeURIComponent(document.id)}`;
      return res.view('docs.studio', {
        title: `${document.title || 'Untitled'} — Documentation Studio`,
        document,
        tenantId: scope.tenantId,
        workspaceId: scope.workspaceId,
        user: scope.actor,
        apiBase,
        realtimeNamespace: '/editor',
      });
    });
  }

  async published(req, res) {
    const scope = scopeFromRequest(req);
    return runInEditorScope(scope, async () => {
      const document = await this.app.resolve('documentation.editor.documents').get(req.params.documentId);
      const state = document?.workflow?.state || document?.status || document?.meta?.status;
      if (!document || state !== 'published') {
        return json(res, 404, { ok: false, error: { code: 'EDITOR_NOT_FOUND', message: 'Document not found.' } });
      }
      const html = await this.app.resolve('editor.renderer.html').render(document);
      const view = this.app.resolve('view');
      return res.view('docs.show', {
        title: document.title,
        document,
        html: view.security?.trusted
          ? view.security.trusted(html, { source: 'rawnode-editor', documentId: document.id })
          : html,
      });
    });
  }

  async health(_req, res) {
    const readiness = this.app.resolve('editor.readiness');
    const report = typeof readiness === 'function' ? await readiness({ retries: 0, cacheMs: 0 }) : { ok: true };
    return json(res, report.ok === false ? 503 : 200, {
      ok: report.ok !== false,
      editor: report,
      enterprise: this.app.resolve('documentation.editor.enterprise')?.telemetry?.snapshot?.() || null,
    });
  }
}
``````

**File**: `examples/editor/enterprise-studio/app/Policies/DocumentationEditorPolicy.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

const ABILITY_BY_ACTION = Object.freeze({
  'editor.read': 'editor.read',
  'editor.update': 'editor.update',
  'editor.restore': 'editor.restore',
  'comment.create': 'editor.comment.create',
  'comment.reply': 'editor.comment.reply',
  'comment.resolve': 'editor.comment.resolve',
});

function allowed(response) {
  if (response === true) return true;
  if (!response) return false;
  if (typeof response.allowed === 'boolean') return response.allowed;
  if (typeof response.authorized === 'boolean') return response.authorized;
  if (typeof response.ok === 'boolean') return response.ok;
  return false;
}

export default class DocumentationEditorPolicy {
  constructor(access) { this.access = access; }

  async authorize(action, actor, resource = {}, scope = {}) {
    if (!actor) return false;
    const ability = action.startsWith('workflow.')
      ? `editor.${action}`
      : (ABILITY_BY_ACTION[action] || action);
    const subject = {
      ...resource,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
    };

    if (typeof this.access?.authorize === 'function') {
      return allowed(await this.access.authorize(actor, ability, subject, { scope }));
    }
    if (typeof this.access?.allows === 'function') {
      return allowed(await this.access.allows(actor, ability, subject, { scope }));
    }
    if (typeof this.access?.can === 'function') {
      return allowed(await this.access.can(actor, ability, subject, { scope }));
    }
    if (typeof actor.can === 'function') return allowed(await actor.can(ability, subject));
    return false;
  }
}
``````

**File**: `examples/editor/enterprise-studio/app/Providers/DocumentationStudioServiceProvider.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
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
``````

**File**: `examples/editor/enterprise-studio/app/Repositories/RawMongoCommentRepository.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { Mongo } from '#rawmongo';
import { currentEditorScope } from '../Services/EditorScope.js';

function clone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function toStorage(thread, scope) {
  return {
    ...clone(thread),
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    documentId: String(thread.documentId),
    tenant_id: scope.tenantId,
    workspace_id: scope.workspaceId,
    document_id: String(thread.documentId),
    created_at: thread.createdAt,
    updated_at: thread.updatedAt,
  };
}

function fromStorage(value) {
  if (!value) return null;
  return {
    ...clone(value),
    tenantId: value.tenantId || value.tenant_id,
    workspaceId: value.workspaceId || value.workspace_id,
    documentId: value.documentId || value.document_id,
    createdAt: value.createdAt || value.created_at,
    updatedAt: value.updatedAt || value.updated_at,
  };
}

export default class RawMongoCommentRepository {
  constructor(options = {}) {
    this.collectionName = options.collection || 'editor_comments';
    this.database = options.database || process.env.MONGO_DB || undefined;
  }

  collection() {
    return Mongo.collection(this.collectionName, { database: this.database });
  }

  filter(extra = {}) {
    const scope = currentEditorScope();
    return {
      tenant_id: scope.tenantId,
      workspace_id: scope.workspaceId,
      ...extra,
    };
  }

  async get(id) {
    return fromStorage(await this.collection().findOne(this.filter({ id: String(id) })));
  }

  async list(documentId) {
    const rows = await this.collection()
      .find(this.filter({ document_id: String(documentId) }))
      .sort({ updated_at: -1 })
      .toArray();
    return rows.map(fromStorage);
  }

  async put(thread) {
    const scope = currentEditorScope();
    if (thread.tenantId && String(thread.tenantId) !== scope.tenantId) {
      throw Object.assign(new Error('Cross-tenant comment write denied.'), { code: 'EDITOR_TENANT_MISMATCH' });
    }
    if (thread.workspaceId && String(thread.workspaceId) !== scope.workspaceId) {
      throw Object.assign(new Error('Cross-workspace comment write denied.'), { code: 'EDITOR_WORKSPACE_MISMATCH' });
    }
    const storage = toStorage(thread, scope);
    await this.collection().replaceOne(
      this.filter({ id: String(thread.id) }),
      storage,
      { upsert: true },
    );
    return fromStorage(await this.collection().findOne(this.filter({ id: String(thread.id) })));
  }

  async delete(id) {
    const result = await this.collection().deleteOne(this.filter({ id: String(id) }));
    return Number(result?.deletedCount || 0) > 0;
  }

  async close() {}
}
``````

**File**: `examples/editor/enterprise-studio/app/Repositories/RawMongoWorkflowAuditRepository.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { randomUUID } from 'node:crypto';
import { Mongo } from '#rawmongo';

export default class RawMongoWorkflowAuditRepository {
  constructor(options = {}) {
    this.collectionName = options.collection || 'editor_workflow_audit';
    this.database = options.database || process.env.MONGO_DB || undefined;
  }

  collection() {
    return Mongo.collection(this.collectionName, { database: this.database });
  }

  async record({ document, entry, scope }) {
    const row = {
      id: randomUUID(),
      tenant_id: scope.tenantId,
      workspace_id: scope.workspaceId,
      document_id: String(document.id),
      actor_id: entry.actorId || scope.actorId || null,
      from: entry.from,
      to: entry.to,
      reason: entry.reason || null,
      document_version: Number(document.version || 0),
      created_at: entry.timestamp || new Date().toISOString(),
    };
    await this.collection().insertOne(row);
    return row;
  }

  async list({ tenantId, workspaceId, documentId, limit = 100 }) {
    return this.collection()
      .find({ tenant_id: tenantId, workspace_id: workspaceId, document_id: String(documentId) })
      .sort({ created_at: -1 })
      .limit(Math.max(1, Math.min(500, Number(limit) || 100)))
      .toArray();
  }

  async close() {}
}
``````

**File**: `examples/editor/enterprise-studio/app/Services/EditorEventBus.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

/** Adapter over the active RawNode Events service; it never creates another bus. */
export default class EditorEventBus {
  constructor(events = null) { this.events = events; }

  async emit(name, payload) {
    if (!this.events) return false;
    if (typeof this.events.dispatchAsync === 'function') return this.events.dispatchAsync(name, payload);
    if (typeof this.events.emitAsync === 'function') return this.events.emitAsync(name, payload);
    if (typeof this.events.dispatch === 'function') return this.events.dispatch(name, payload);
    if (typeof this.events.emit === 'function') return this.events.emit(name, payload);
    return false;
  }

  on(name, listener) {
    if (!this.events || typeof listener !== 'function') return () => {};
    if (typeof this.events.on === 'function') {
      const result = this.events.on(name, listener);
      if (typeof result === 'function') return result;
      return () => this.events.off?.(name, listener) ?? this.events.removeListener?.(name, listener);
    }
    if (typeof this.events.listen === 'function') {
      const result = this.events.listen(name, listener);
      if (typeof result === 'function') return result;
      return () => this.events.forget?.(name, listener);
    }
    return () => {};
  }
}
``````

**File**: `examples/editor/enterprise-studio/app/Services/EditorScope.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export class EditorScopeError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'EditorScopeError';
    this.code = options.code || 'EDITOR_SCOPE_INVALID';
    this.statusCode = options.statusCode || 400;
    this.details = options.details || null;
  }
}

function required(value, field) {
  const normalized = value == null ? '' : String(value).trim();
  if (!normalized) {
    throw new EditorScopeError(`${field} is required for Editor access.`, {
      code: `EDITOR_${field.replace(/Id$/, '').toUpperCase()}_REQUIRED`,
      details: { field },
    });
  }
  return normalized;
}

export function normalizeEditorScope(input = {}) {
  const actor = input.actor || input.user || null;
  return Object.freeze({
    tenantId: required(input.tenantId ?? input.tenant?.id, 'tenantId'),
    workspaceId: required(input.workspaceId ?? input.workspace?.id, 'workspaceId'),
    actor,
    actorId: input.actorId == null
      ? (actor?.id ?? actor?._id ?? actor?.userId ?? null)
      : String(input.actorId),
    requestId: input.requestId == null ? null : String(input.requestId),
    transport: input.transport || 'application',
    signal: input.signal || null,
  });
}

export function runInEditorScope(input, callback) {
  if (typeof callback !== 'function') throw new TypeError('runInEditorScope() requires a callback.');
  return storage.run(normalizeEditorScope(input), callback);
}

export function currentEditorScope(options = {}) {
  const scope = storage.getStore();
  if (scope) return scope;
  if (options.required === false) return null;
  throw new EditorScopeError('Editor tenant/workspace scope is unavailable.', {
    code: 'EDITOR_SCOPE_UNAVAILABLE',
    statusCode: 500,
  });
}

export function editorRepositoryOptions(extra = {}) {
  const scope = currentEditorScope();
  return {
    ...extra,
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    context: scope,
    signal: extra.signal || scope.signal,
  };
}

export default {
  EditorScopeError,
  normalizeEditorScope,
  runInEditorScope,
  currentEditorScope,
  editorRepositoryOptions,
};
``````

**File**: `examples/editor/enterprise-studio/app/Services/RedisEditorFanout.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { randomUUID } from 'node:crypto';

function parse(message) {
  if (message == null) return null;
  if (typeof message === 'object' && !Buffer.isBuffer(message)) return message;
  try { return JSON.parse(Buffer.isBuffer(message) ? message.toString('utf8') : String(message)); }
  catch { return null; }
}

export default class RedisEditorFanout {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisEditorFanout requires RawNode Redis.');
    this.redis = redis;
    this.channel = options.channel || 'rawnode:editor:enterprise';
    this.nodeId = options.nodeId || `${process.pid || 0}:${randomUUID()}`;
    this.subscription = null;
  }

  async start(onMessage) {
    if (this.subscription) return this;
    const handler = async (message) => {
      const envelope = parse(message);
      if (!envelope || envelope.nodeId === this.nodeId) return;
      await onMessage?.(envelope);
    };
    this.subscription = await this.redis.subscribe(this.channel, handler, { serial: true });
    await this.subscription?.ready?.();
    return this;
  }

  async publish(event, payload) {
    return this.redis.publish(this.channel, JSON.stringify({
      protocol: 'rawnode.editor.fanout',
      version: 1,
      nodeId: this.nodeId,
      event,
      payload,
      publishedAt: new Date().toISOString(),
    }));
  }

  async close() {
    await this.subscription?.unsubscribe?.();
    this.subscription = null;
  }
}
``````

**File**: `examples/editor/enterprise-studio/app/Services/ScopedDocumentService.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { currentEditorScope, editorRepositoryOptions } from './EditorScope.js';

function enforceScope(document, scope) {
  if (!document) return null;
  if (document.tenantId != null && String(document.tenantId) !== scope.tenantId) {
    throw Object.assign(new Error('Cross-tenant Editor document access denied.'), {
      code: 'EDITOR_TENANT_MISMATCH',
      statusCode: 403,
    });
  }
  if (document.workspaceId != null && String(document.workspaceId) !== scope.workspaceId) {
    throw Object.assign(new Error('Cross-workspace Editor document access denied.'), {
      code: 'EDITOR_WORKSPACE_MISMATCH',
      statusCode: 403,
    });
  }
  return {
    ...document,
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
  };
}

export default class ScopedDocumentService {
  constructor(repository) {
    if (!repository) throw new TypeError('ScopedDocumentService requires editor.repository.');
    this.repository = repository;
  }

  async get(id) {
    const scope = currentEditorScope();
    return enforceScope(await this.repository.find(String(id), editorRepositoryOptions()), scope);
  }

  async create(value) {
    const scope = currentEditorScope();
    const document = enforceScope(value, scope);
    return this.repository.create(document, editorRepositoryOptions({ returnExisting: false }));
  }

  async put(value, options = {}) {
    const scope = currentEditorScope();
    const document = enforceScope(value, scope);
    const repositoryOptions = editorRepositoryOptions({
      operationId: options.operationId,
      signal: options.signal,
    });
    if (options.expectedVersion != null) {
      return this.repository.compareAndSwap(document, Number(options.expectedVersion), repositoryOptions);
    }
    return this.repository.save(document, repositoryOptions);
  }

  async list(options = {}) {
    const scope = currentEditorScope();
    const rows = await this.repository.list(editorRepositoryOptions(options));
    return rows.map((document) => enforceScope(document, scope));
  }
}
``````

**File**: `examples/editor/enterprise-studio/app/Services/ScopedTransactionService.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { RebaseEngine, EditorTransaction } from '../Editor/EnterpriseSource.js';
import { currentEditorScope } from './EditorScope.js';

const APPLICATION_OPERATION_TYPES = new Set(['document.title', 'document.replace']);

function splitOperations(input) {
  const standard = [];
  const application = [];
  for (const operation of input.operations || []) {
    if (APPLICATION_OPERATION_TYPES.has(operation?.type)) application.push(operation);
    else standard.push(operation);
  }
  return { standard, application };
}

function applyApplicationOperations(document, operations, current) {
  let next = document;
  for (const operation of operations) {
    if (operation.type === 'document.title') {
      next = { ...next, title: String(operation.title ?? '').slice(0, 512) };
      continue;
    }
    if (operation.type === 'document.replace') {
      const replacement = operation.document;
      if (!replacement || typeof replacement !== 'object') {
        throw Object.assign(new Error('Replacement document is required.'), { code: 'ERR_EDITOR_TRANSACTION' });
      }
      next = {
        ...replacement,
        id: current.id,
        tenantId: current.tenantId,
        workspaceId: current.workspaceId,
      };
    }
  }
  return next;
}

export default class ScopedTransactionService {
  constructor({ documents, history, events }) {
    this.documents = documents;
    this.history = history;
    this.events = events;
    this.rebase = new RebaseEngine();
  }

  async commit(documentId, input) {
    const scope = currentEditorScope();
    const current = await this.documents.get(documentId);
    if (!current) throw Object.assign(new Error('Document not found.'), { code: 'EDITOR_NOT_FOUND', statusCode: 404 });

    const source = { ...input, id: String(input?.id || '') };
    const { standard, application } = splitOperations(source);
    let transaction = EditorTransaction.from({ ...source, operations: standard });
    let rebased = false;

    if (transaction.baseVersion !== current.version) {
      if (application.some((operation) => operation.type === 'document.replace')) {
        throw Object.assign(new Error('A whole-document replacement cannot be rebased safely.'), {
          code: 'EDITOR_VERSION_CONFLICT',
          statusCode: 409,
          retryable: true,
          details: { clientVersion: transaction.baseVersion, serverVersion: current.version },
        });
      }
      const remote = await this.since(documentId, transaction.baseVersion);
      transaction = EditorTransaction.from(this.rebase.rebase(transaction.toJSON(), remote.transactions));
      rebased = true;
    }

    let next = transaction.apply(current);
    next = applyApplicationOperations(next, application, current);
    next = {
      ...next,
      id: current.id,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
    };

    const saved = await this.documents.put(next, {
      expectedVersion: current.version,
      operationId: transaction.id,
    });
    if (!saved) {
      throw Object.assign(new Error('Canonical document version changed.'), {
        code: 'EDITOR_VERSION_CONFLICT',
        statusCode: 409,
        retryable: true,
      });
    }

    const committed = {
      ...source,
      baseVersion: transaction.baseVersion,
      operations: [...transaction.operations, ...application],
      rebase: transaction.toJSON().rebase,
    };
    await this.history.saveOperation({
      ...committed,
      operationId: transaction.id,
      documentId,
      version: saved.version,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      actorId: scope.actorId,
    }, { context: scope, tenantId: scope.tenantId, workspaceId: scope.workspaceId });
    await this.events?.emit?.('editor.transaction.committed', {
      documentId,
      transaction: committed,
      version: saved.version,
      scope,
    });
    return { transaction: committed, version: saved.version, rebased };
  }

  async since(documentId, version) {
    const scope = currentEditorScope();
    const transactions = await this.history.operationsSince(documentId, version, {
      context: scope,
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
    });
    return {
      transactions: transactions.map((row) => ({ ...(row.operation || row), version: row.version })),
      version: Math.max(Number(version) || 0, ...transactions.map((row) => Number(row.version) || 0)),
    };
  }
}
``````

**File**: `examples/editor/enterprise-studio/config/editor.enterprise.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

const bool = (name, fallback) => {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
};
const int = (name, fallback) => Number.isSafeInteger(Number(process.env[name])) ? Number(process.env[name]) : fallback;

export default Object.freeze({
  protocol: 3,
  studio: {
    enabled: bool('EDITOR_STUDIO_ENABLED', true),
    path: process.env.EDITOR_STUDIO_PATH || '/workspaces/:workspaceId/docs/:documentId/edit',
    view: 'docs.studio',
    assetBase: '/assets/js/editor',
    middleware: ['web', 'auth', 'tenant'],
  },
  realtime: {
    enabled: bool('EDITOR_REALTIME_ENABLED', true),
    namespace: '/editor',
    ackTimeout: int('EDITOR_ACK_TIMEOUT', 10_000),
    maxPending: int('EDITOR_MAX_PENDING', 256),
  },
  collaboration: {
    presenceTtl: int('EDITOR_PRESENCE_TTL', 45_000),
    comments: bool('EDITOR_COMMENTS_ENABLED', true),
  },
  workflow: { enabled: true, initialState: 'draft' },
  documents: {
    maxBytes: int('EDITOR_MAX_DOCUMENT_BYTES', 5_000_000),
    maxBlocks: int('EDITOR_MAX_BLOCKS', 100_000),
    maxDepth: int('EDITOR_MAX_DEPTH', 64),
  },
  autosave: int('EDITOR_AUTOSAVE_MS', 1_500),
  security: {
    allowRawHtml: false,
    allowDataImages: false,
    allowedUrlProtocols: ['http:', 'https:', 'mailto:', 'tel:'],
  },
  observability: { metrics: true, events: true },
  compatibility: { nativeWebSocket: false, readProtocolVersions: [1, 2, 3] },
});
``````

**File**: `examples/editor/enterprise-studio/config/importmap.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

/** Application-owned aliases over canonical RawNode browser assets. */
export default {
  imports: {
    '#editor/client': '/assets/js/editor/index.js',
    '#editor/enterprise': '/assets/js/editor/enterprise/index.js',
    '#editor/studio': '/assets/js/editor/studio/index.js',
    '#rawsocket-client': '/assets/js/rawnode-ws/client/index.js',
    '#reactivity': '/assets/js/reactive/libs/reactivity.js',
    '#domx': '/assets/js/reactive/libs/domx.js',
  },
};
``````

**File**: `examples/editor/enterprise-studio/database/migrations/20260731020000_create_documentation_studio_collections.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { Schema } from '#rawmongo';

export default class CreateDocumentationStudioCollections {
  async up() {
    await Schema.ensureCollection('editor_comments');
    await Schema.table('editor_comments', (collection) => {
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, updated_at: -1 }, { name: 'editor_comments_document_timeline' });
      collection.index({ tenant_id: 1, workspace_id: 1, id: 1 }, { unique: true, name: 'editor_comments_unique_scope' });
      collection.index({ tenant_id: 1, workspace_id: 1, status: 1, updated_at: -1 }, { name: 'editor_comments_status_timeline' });
    }, { failFast: true });

    await Schema.ensureCollection('editor_workflow_audit');
    await Schema.table('editor_workflow_audit', (collection) => {
      collection.index({ tenant_id: 1, workspace_id: 1, document_id: 1, created_at: -1 }, { name: 'editor_workflow_audit_document_timeline' });
      collection.index({ tenant_id: 1, workspace_id: 1, actor_id: 1, created_at: -1 }, { name: 'editor_workflow_audit_actor_timeline' });
      collection.index({ id: 1 }, { unique: true, name: 'editor_workflow_audit_identity' });
    }, { failFast: true });
  }

  async down() {
    await Schema.drop('editor_workflow_audit');
    await Schema.drop('editor_comments');
  }
}
``````

**File**: `examples/editor/enterprise-studio/manual-browser-validation.md`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````markdown
# Enterprise Studio Browser Validation Matrix

These checks require a real browser, RawMongo, Redis, the RawNode Unified/WebSocket endpoint, Auth, Access, tenant middleware, and migrated collections. They were not represented as browser-passed by the automated Node validation.

1. Open the same document in two authenticated browser sessions in the same tenant/workspace.
2. Confirm the network panel shows one physical WebSocket per page, owned by RawSocketClient.
3. Confirm the `<raw-editor>` element has no `realtime` attribute and does not create the compatibility WebSocket client.
4. Type, paste, compose with an IME, undo, redo, add an admonition, and move blocks.
5. Verify ACKed transactions leave the offline queue and update the canonical document version.
6. Disconnect the network, make edits, reconnect, and verify replay without duplicate operation IDs.
7. Confirm remote edits, presence, comments, and workflow state arrive without morphing the active canvas.
8. Verify tenant A cannot join, read, comment on, or mutate tenant B documents.
9. Publish a document and confirm the public route contains server-rendered output but no Editor JavaScript.
10. Run keyboard-only and screen-reader checks for toolbar, command palette, panels, focus, labels, and status announcements.
``````

**File**: `examples/editor/enterprise-studio/resources/assets/css/documentation-studio.css`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````css
:root { color-scheme: light dark; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
* { box-sizing: border-box; }
body { margin: 0; background: #f4f6f8; color: #17202a; }
raw-editor-studio { display: block; min-height: 100vh; }
.rn-editor-studio__header, .rn-editor-studio__toolbar, .rn-editor-studio__statusbar { display: flex; align-items: center; gap: .75rem; padding: .75rem 1rem; background: #fff; border-bottom: 1px solid #dfe5eb; }
.rn-editor-studio__header { position: sticky; top: 0; z-index: 10; }
.rn-editor-studio__title { flex: 1; min-width: 0; padding: .55rem .75rem; border: 1px solid #cbd5df; border-radius: .5rem; font: inherit; }
.rn-editor-studio__workspace { display: grid; grid-template-columns: minmax(14rem, 18rem) minmax(0, 1fr) minmax(16rem, 20rem); min-height: calc(100vh - 9rem); }
.rn-editor-studio__sidebar { padding: 1rem; background: #fff; border-inline: 1px solid #dfe5eb; overflow: auto; }
.rn-editor-studio__canvas { padding: 2rem; overflow: auto; }
.rn-editor-studio__paper { max-width: 54rem; min-height: 70vh; margin: 0 auto; padding: 3rem; background: #fff; border-radius: .75rem; box-shadow: 0 .5rem 2rem rgb(17 24 39 / .08); }
.rn-editor-studio__button { border: 1px solid #cbd5df; background: #fff; color: inherit; border-radius: .45rem; padding: .45rem .7rem; cursor: pointer; }
.rn-editor-studio__button:focus-visible, .rn-editor-studio__title:focus-visible { outline: 3px solid #5b8def; outline-offset: 2px; }
.rn-editor-studio__skip { position: fixed; left: 1rem; top: -5rem; z-index: 100; padding: .75rem; background: #111827; color: #fff; }
.rn-editor-studio__skip:focus { top: 1rem; }
.rn-editor-studio__statusbar { position: sticky; bottom: 0; justify-content: space-between; border-top: 1px solid #dfe5eb; border-bottom: 0; }
@media (max-width: 900px) { .rn-editor-studio__workspace { grid-template-columns: 1fr; } .rn-editor-studio__sidebar { display: none; } .rn-editor-studio__canvas { padding: .75rem; } .rn-editor-studio__paper { padding: 1rem; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { scroll-behavior: auto !important; animation-duration: .001ms !important; } }
@media (prefers-color-scheme: dark) { body { background: #111827; color: #e5e7eb; } .rn-editor-studio__header, .rn-editor-studio__toolbar, .rn-editor-studio__statusbar, .rn-editor-studio__sidebar, .rn-editor-studio__paper, .rn-editor-studio__button { background: #18212f; border-color: #344155; } }
``````

**File**: `examples/editor/enterprise-studio/resources/assets/js/documentation-studio/editor-adapter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import {
  applyClientOperationDetailed,
} from '#editor/client';
import { SelectionController } from '#editor/enterprise';

function clone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function registerDocumentationBlock() {
  window.RawNodeEditor.registerBlock('documentationNotice', {
    create(block) {
      const outer = document.createElement('article');
      outer.className = 'rn-editor-block documentation-notice-editor';
      outer.dataset.blockId = block.id;
      outer.dataset.type = 'documentationNotice';
      const body = document.createElement('div');
      body.className = 'rn-editor-block-body';
      const editable = document.createElement('div');
      editable.className = 'documentation-notice-editor__content';
      editable.dataset.rnEdit = 'text';
      editable.contentEditable = 'true';
      editable.setAttribute('role', 'textbox');
      editable.setAttribute('aria-multiline', 'true');
      body.append(editable);
      outer.append(body);
      return outer;
    },
    update(element, block, context = {}) {
      const editable = element.querySelector('[data-rn-edit="text"]');
      const text = (block.children || []).map((leaf) => leaf?.text || '').join('');
      const severity = block.attrs?.severity || block.severity || 'info';
      element.className = `rn-editor-block documentation-notice-editor documentation-notice-editor--${severity}`;
      if (editable && editable.textContent !== text && !context.composing) editable.textContent = text;
      if (editable) editable.contentEditable = context.readonly ? 'false' : 'true';
      return element;
    },
  });
}

function snapshotBlock(documentValue, blockId) {
  return documentValue?.blocks?.find((block) => String(block.id) === String(blockId)) || null;
}

export function coreOperationToEnterpriseTransaction(operation, optimisticDocument, options = {}) {
  const operations = [];
  const block = snapshotBlock(optimisticDocument, operation.blockId);

  switch (operation.type) {
    case 'insert_block':
      operations.push({ type: 'block.insert', parentId: null, index: operation.index, block: clone(operation.block) });
      break;
    case 'remove_block':
      operations.push({ type: 'block.remove', blockId: operation.blockId });
      break;
    case 'move_block':
      operations.push({ type: 'block.move', blockId: operation.blockId, parentId: null, index: operation.toIndex });
      break;
    case 'update_block':
      operations.push({ type: 'block.update', blockId: operation.blockId, patch: clone(operation.patch || {}) });
      break;
    case 'set_meta':
      operations.push({ type: 'document.meta', patch: clone(operation.meta || {}) });
      break;
    case 'set_title':
      operations.push({ type: 'document.title', title: operation.title });
      break;
    case 'insert_text':
    case 'delete_text':
    case 'replace_text':
    case 'apply_mark':
    case 'remove_mark':
      if (block) operations.push({ type: 'block.update', blockId: operation.blockId, patch: { children: clone(block.children || []) } });
      break;
    case 'replace_document':
    case 'split_block':
    case 'merge_block':
    case 'batch':
      operations.push({ type: 'document.replace', document: clone(optimisticDocument) });
      break;
    default:
      throw Object.assign(new Error(`Unsupported RawEditor operation: ${operation.type}`), {
        code: 'EDITOR_STUDIO_OPERATION_UNSUPPORTED',
      });
  }

  return {
    id: String(operation.id),
    documentId: String(operation.documentId || optimisticDocument?.id || options.documentId || ''),
    baseVersion: Number(operation.baseVersion || 0),
    clientId: options.clientId || operation.clientId || null,
    userId: options.userId || operation.actorId || null,
    timestamp: Number(operation.timestamp || Date.now()),
    operations,
    meta: { source: 'raw-editor', protocol: Number(operation.protocolVersion || 2) },
  };
}

function applyEnterpriseOperation(documentValue, operation, transactionId, index) {
  const id = `${transactionId}:${index}`;
  const base = { id, documentId: documentValue.id, baseVersion: null };
  switch (operation.type) {
    case 'block.insert':
      return applyClientOperationDetailed(documentValue, {
        ...base,
        type: 'insert_block',
        index: operation.index,
        block: clone(operation.block),
      }).document;
    case 'block.remove':
      return applyClientOperationDetailed(documentValue, { ...base, type: 'remove_block', blockId: operation.blockId }).document;
    case 'block.move':
      return applyClientOperationDetailed(documentValue, {
        ...base,
        type: 'move_block',
        blockId: operation.blockId,
        toIndex: operation.index,
      }).document;
    case 'block.update':
      return applyClientOperationDetailed(documentValue, {
        ...base,
        type: 'update_block',
        blockId: operation.blockId,
        patch: clone(operation.patch || {}),
      }).document;
    case 'text.replace':
      return applyClientOperationDetailed(documentValue, {
        ...base,
        type: 'replace_text',
        blockId: operation.blockId,
        from: operation.from,
        to: operation.to,
        text: operation.text,
      }).document;
    case 'document.meta':
      return applyClientOperationDetailed(documentValue, { ...base, type: 'set_meta', meta: clone(operation.patch || {}) }).document;
    case 'document.title':
      return { ...documentValue, title: String(operation.title ?? '') };
    case 'document.replace':
      return { ...clone(operation.document), id: documentValue.id };
    default:
      return documentValue;
  }
}

function selectionPoint(root, point) {
  if (!point?.blockId) return null;
  const escaped = globalThis.CSS?.escape ? CSS.escape(String(point.blockId)) : String(point.blockId).replace(/["\\]/g, '\\$&');
  const block = root.querySelector(`[data-block-id="${escaped}"]`);
  if (!block) return null;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, Number(point.offset) || 0);
  let node;
  while ((node = walker.nextNode())) {
    if (remaining <= node.data.length) return { node, offset: remaining, block };
    remaining -= node.data.length;
  }
  return { node: block, offset: block.childNodes.length, block };
}

/**
 * Bridges the current RawEditor operation shape to Enterprise protocol-v3.
 * RawEditor currently has no public transport-injection hook, so this application
 * adapter overrides the source-verified internal `_transmit` seam in one place.
 */
export function createStudioEditor(host, options) {
  registerDocumentationBlock();
  host.classList.add('documentation-editor-host');

  const editor = document.createElement('raw-editor');
  editor.setAttribute('document-id', options.documentId);
  editor.setAttribute('endpoint', `/api/editor/${encodeURIComponent(options.documentId)}`);
  editor.setAttribute('actor-id', options.userId);
  editor.setAttribute('offline', '');
  editor.setAttribute('show-title', '');
  editor.setAttribute('autosave-debounce', '500');

  const presenceLayer = document.createElement('div');
  presenceLayer.className = 'documentation-presence-layer';
  presenceLayer.setAttribute('aria-hidden', 'true');
  host.append(editor, presenceLayer);

  let realtime = null;
  let selection = null;
  let selectionTimer = null;
  let pendingSelection = null;
  let renderFrame = null;
  const members = new Map();
  const abort = new AbortController();

  editor.attachRealtime = (client) => {
    realtime = client;
    return editor;
  };

  editor._transmit = async (operation) => {
    if (!realtime) {
      throw Object.assign(new Error('Enterprise realtime client is not attached.'), {
        code: 'EDITOR_STUDIO_REALTIME_UNAVAILABLE',
        retryable: true,
      });
    }
    const transaction = coreOperationToEnterpriseTransaction(operation, editor.getDocument(), {
      documentId: options.documentId,
      clientId: editor.clientId,
      userId: options.userId,
    });
    const acknowledgement = await realtime.submit(transaction);
    return {
      ok: true,
      operation,
      version: acknowledgement?.documentVersion || acknowledgement?.version || realtime.serverVersion,
      duplicate: acknowledgement?.duplicate === true,
    };
  };

  editor.applyTransaction = async (transaction, version = null) => {
    let next = clone(editor.getCommittedDocument() || editor.getDocument());
    if (!next) return null;
    for (const [index, operation] of (transaction?.operations || []).entries()) {
      next = applyEnterpriseOperation(next, operation, transaction.id || 'remote', index);
    }
    next = { ...next, version: Number(version || next.version || 0) };
    editor.state.setBase(next, { preservePending: true });
    return editor.getDocument();
  };

  editor.setConnectionStatus = (status) => {
    editor.dispatchEvent(new CustomEvent('studio:connection', { detail: { status } }));
  };

  editor.renderPresence = (input) => {
    const data = input?.payload || input || {};
    const incoming = Array.isArray(data) ? data : data.members;
    if (Array.isArray(incoming)) {
      members.clear();
      for (const member of incoming) if (member?.connectionId) members.set(member.connectionId, member);
    } else if (data.member?.connectionId) {
      if (data.event === 'left') members.delete(data.member.connectionId);
      else members.set(data.member.connectionId, data.member);
    }
    if (renderFrame != null) cancelAnimationFrame(renderFrame);
    renderFrame = requestAnimationFrame(() => {
      renderFrame = null;
      presenceLayer.replaceChildren();
      const canvas = editor.shadowRoot?.querySelector('[data-rn-canvas]');
      if (!canvas) return;
      const hostRect = host.getBoundingClientRect();
      for (const member of members.values()) {
        if (String(member.userId || '') === String(options.userId || '')) continue;
        const point = member.state?.selection?.focus || member.state?.selection?.anchor;
        const resolved = selectionPoint(canvas, point);
        if (!resolved) continue;
        const range = document.createRange();
        range.setStart(resolved.node, Math.min(resolved.offset, resolved.node.length ?? resolved.node.childNodes.length));
        range.collapse(true);
        const rect = range.getBoundingClientRect();
        const fallback = resolved.block.getBoundingClientRect();
        const marker = document.createElement('span');
        marker.className = 'documentation-remote-cursor';
        marker.style.left = `${Math.max(0, (rect.width || rect.height ? rect.left : fallback.left) - hostRect.left)}px`;
        marker.style.top = `${Math.max(0, (rect.width || rect.height ? rect.top : fallback.top) - hostRect.top)}px`;
        marker.textContent = member.name || `User ${String(member.userId || '').slice(0, 8)}`;
        presenceLayer.append(marker);
      }
    });
  };

  function startSelection() {
    if (selection) return;
    const canvas = editor.shadowRoot?.querySelector('[data-rn-canvas]');
    if (!canvas) return;
    selection = new SelectionController(canvas, {
      onChange(value) {
        pendingSelection = value;
        if (selectionTimer) return;
        selectionTimer = setTimeout(() => {
          selectionTimer = null;
          const valueToSend = pendingSelection;
          pendingSelection = null;
          if (valueToSend) realtime?.updatePresence?.({ selection: valueToSend });
        }, 60);
      },
    });
  }

  editor.addEventListener('raw-editor:loaded', startSelection, { signal: abort.signal });
  if (editor.shadowRoot?.querySelector('[data-rn-canvas]')) startSelection();

  editor.getStudioSelection = () => selection?.get?.() || null;
  editor.save = () => editor.flush();
  editor.destroyStudioAdapter = async () => {
    abort.abort();
    selection?.destroy?.();
    selection = null;
    if (selectionTimer) clearTimeout(selectionTimer);
    if (renderFrame != null) cancelAnimationFrame(renderFrame);
    presenceLayer.remove();
    editor.remove();
  };

  return editor;
}
``````

**File**: `examples/editor/enterprise-studio/resources/assets/js/documentation-studio/main.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import {
  signal,
  computed,
  effect,
  batch,
} from '#reactivity';
import domx from '#domx';
import { RawSocketClient } from '#rawsocket-client';
import { OfflineOperationQueue } from '#editor/client';
import {
  RawSocketTransport,
  EditorRealtimeClient,
} from '#editor/enterprise';
import {
  StudioCommandRegistry,
  EditorPluginHost,
} from '#editor/studio';
import { createStudioEditor } from './editor-adapter.js';
import documentationStudioWsRoutes from './ws-routes.js';

const root = document.querySelector('#documentation-studio');
if (!root) throw new Error('Documentation Studio root element is missing.');

const dataset = root.dataset;
const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
const connected = signal(false);
const pending = signal(0);
const commentCount = signal(0);
const sidebarOpen = signal(true);
const busy = signal(false);
const errorMessage = signal('');
const workflowState = signal('draft');
const currentVersion = signal(Number(dataset.documentVersion || 0));
const status = computed(() => {
  if (errorMessage()) return errorMessage();
  if (!connected()) return pending() ? `Offline · ${pending()} queued` : 'Offline';
  if (busy()) return 'Working…';
  return pending() ? `Saving ${pending()} change(s)…` : `Online · v${currentVersion()}`;
});

function button(label, handler, attributes = {}) {
  const node = domx('button', { type: 'button', ...attributes }, [label]);
  node.addEventListener('click', () => Promise.resolve(handler()).catch(reportError));
  return node;
}

const canvas = domx('section', {
  class: 'documentation-studio-canvas',
  'aria-label': 'Document editor',
});
const statusNode = domx('output', {
  class: 'documentation-studio-status',
  'aria-live': 'polite',
});
const commentsList = domx('ol', { class: 'documentation-comments-list' });
const revisionsList = domx('ol', { class: 'documentation-revisions-list' });
const diffOutput = domx('pre', { class: 'documentation-diff-output', hidden: true });
const commentInput = domx('textarea', {
  rows: 3,
  maxlength: 4_000,
  placeholder: 'Comment on the current selection',
  'aria-label': 'New comment',
});
const workflowOutput = domx('output', { class: 'documentation-workflow-state' });

const toolbar = domx('header', {
  class: 'documentation-studio-toolbar',
  role: 'toolbar',
  'aria-label': 'Documentation Studio tools',
}, [
  button('Toggle sidebar', () => sidebarOpen(!sidebarOpen()), { 'aria-controls': 'documentation-sidebar' }),
  button('Save', () => commands.execute('document.save')),
  button('Bold', () => commands.execute('document.bold')),
  button('Revisions', () => loadRevisions()),
  button('Resync', () => realtime.sync()),
  statusNode,
]);

const sidebar = domx('aside', {
  id: 'documentation-sidebar',
  class: 'documentation-studio-sidebar',
  'aria-label': 'Document tools',
}, [
  domx('section', { class: 'documentation-panel' }, [
    domx('h2', {}, ['Workflow']),
    workflowOutput,
    domx('div', { class: 'documentation-panel-actions' }, [
      button('Submit for review', () => transitionWorkflow('in_review')),
      button('Approve', () => transitionWorkflow('approved')),
      button('Publish', () => transitionWorkflow('published')),
      button('Return to draft', () => transitionWorkflow('draft')),
    ]),
  ]),
  domx('section', { class: 'documentation-panel' }, [
    domx('h2', {}, ['Comments']),
    commentInput,
    button('Add comment', () => createComment()),
    commentsList,
  ]),
  domx('section', { class: 'documentation-panel' }, [
    domx('h2', {}, ['Revisions']),
    domx('div', { class: 'documentation-panel-actions' }, [
      button('Refresh', () => loadRevisions()),
      button('Compare latest two', () => compareLatestRevisions()),
      button('Restore selected', () => restoreSelectedRevision()),
    ]),
    revisionsList,
    diffOutput,
  ]),
]);
root.replaceChildren(toolbar, canvas, sidebar);

const editor = createStudioEditor(canvas, dataset);
const socketUrl = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/realtime`;
const socket = new RawSocketClient(socketUrl, {
  namespace: dataset.realtimeNamespace || '/editor',
  auth: {
    tenantId: dataset.tenantId,
    workspaceId: dataset.workspaceId,
  },
  autoConnect: false,
  reconnection: true,
});
socket.useRoutes(documentationStudioWsRoutes);

const transactionQueue = new OfflineOperationQueue({
  storageKey: `rawnode:editor:enterprise:${dataset.tenantId}:${dataset.workspaceId}:${dataset.documentId}`,
  maxOperations: 256,
  maxBytes: 2 * 1024 * 1024,
  persist: true,
  overflow: 'reject',
});
const offlineQueue = {
  async put(transaction) {
    if (!transactionQueue.get(transaction.id)) transactionQueue.enqueue({ ...transaction, documentId: dataset.documentId });
    transactionQueue.persistNow();
  },
  async delete(id) {
    transactionQueue.remove(id, 'realtime-ack');
    transactionQueue.persistNow();
  },
  async list(documentId) {
    return transactionQueue.list().filter((transaction) => String(transaction.documentId || documentId) === String(documentId));
  },
};

const transport = new RawSocketTransport(socket, { ackTimeout: 10_000 });
const realtime = new EditorRealtimeClient({
  transport,
  documentId: dataset.documentId,
  user: { id: dataset.userId },
  initialVersion: currentVersion(),
  maxPending: 256,
  offlineQueue,
  applySnapshot(documentValue) {
    editor.setDocument(documentValue, { preservePending: true });
    currentVersion(Number(documentValue.version || 0));
  },
  applyRemote(transaction, version) {
    currentVersion(Number(version || currentVersion()));
    return editor.applyTransaction(transaction, version);
  },
  rebase: async (remoteTransaction) => remoteTransaction,
});
editor.attachRealtime(realtime);

const commands = new StudioCommandRegistry();
commands.register({ id: 'document.save', label: 'Save', execute: () => editor.save() });
commands.register({ id: 'document.bold', label: 'Bold', execute: () => editor.commands().toggleMark('bold').run() });
commands.register({ id: 'document.revisions', label: 'Revisions', execute: () => loadRevisions() });
const plugins = new EditorPluginHost({ capabilities: new Set(['studio.commands', 'studio.panels']) });
await plugins.install({
  name: 'documentation-status',
  requires: ['studio.commands'],
  mount() {
    root.dataset.plugin = 'documentation-status';
    return () => delete root.dataset.plugin;
  },
});

let revisions = [];
const stops = [
  effect(() => { statusNode.textContent = status(); }),
  effect(() => { sidebar.hidden = !sidebarOpen(); }),
  effect(() => { workflowOutput.textContent = `Current state: ${workflowState()}`; }),
];

function reportError(error) {
  const code = error?.code || error?.payload?.error?.code || '';
  errorMessage(`${error?.message || error}${code ? ` (${code})` : ''}`);
  setTimeout(() => errorMessage(''), 6_000);
}

async function api(path = '', options = {}) {
  busy(true);
  try {
    const response = await fetch(`${dataset.apiBase}${path}`, {
      ...options,
      headers: {
        accept: 'application/json',
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
        ...(options.headers || {}),
      },
    });
    const payload = await response.json().catch(() => ({ ok: false, error: { message: response.statusText } }));
    if (!response.ok || payload.ok === false) {
      const error = new Error(payload.error?.message || `Request failed with status ${response.status}.`);
      Object.assign(error, payload.error || {}, { status: response.status, payload });
      throw error;
    }
    return payload;
  } finally {
    busy(false);
  }
}

async function loadComments() {
  const payload = await api('/comments');
  commentCount(payload.comments.length);
  commentsList.replaceChildren(...payload.comments.map((thread) => {
    const latest = thread.comments?.at?.(-1) || thread.comments?.[thread.comments.length - 1];
    const item = domx('li', { class: 'documentation-comment' }, [
      domx('p', {}, [latest?.body || 'Empty comment']),
      domx('small', {}, [`${thread.status} · ${thread.comments?.length || 0} message(s)`]),
      button(thread.status === 'resolved' ? 'Reopen' : 'Resolve', async () => {
        await api(`/comments/${encodeURIComponent(thread.id)}/resolve`, {
          method: 'POST',
          body: JSON.stringify({ resolved: thread.status !== 'resolved' }),
        });
        await loadComments();
      }),
    ]);
    return item;
  }));
}

async function createComment() {
  const body = commentInput.value.trim();
  if (!body) return;
  const selection = editor.getStudioSelection?.();
  const point = selection?.anchor || selection?.focus;
  const documentValue = editor.getDocument();
  const blockId = point?.blockId || documentValue?.blocks?.[0]?.id;
  if (!blockId) throw new Error('Select a document block before commenting.');
  await api('/comments', {
    method: 'POST',
    body: JSON.stringify({
      body,
      anchor: {
        blockId,
        from: selection?.anchor?.offset || 0,
        to: selection?.focus?.offset || selection?.anchor?.offset || 0,
      },
    }),
  });
  commentInput.value = '';
  await loadComments();
}

async function loadRevisions() {
  const payload = await api('/revisions?limit=100');
  revisions = payload.revisions || [];
  revisionsList.replaceChildren(...revisions.map((revision, index) => {
    const label = domx('label', {}, [
      domx('input', {
        type: 'radio',
        name: 'studio-revision',
        value: String(revision.version),
        checked: index === 0,
      }),
      ` Version ${revision.version} · ${revision.createdAt || revision.created_at || 'unknown time'}`,
    ]);
    return domx('li', {}, [label]);
  }));
}

async function compareLatestRevisions() {
  if (revisions.length < 2) await loadRevisions();
  if (revisions.length < 2) throw new Error('At least two revisions are required for comparison.');
  const right = revisions[0].version;
  const left = revisions[1].version;
  const payload = await api(`/diff/${encodeURIComponent(left)}/${encodeURIComponent(right)}`);
  diffOutput.hidden = false;
  diffOutput.textContent = JSON.stringify(payload.diff, null, 2);
}

async function restoreSelectedRevision() {
  const selected = revisionsList.querySelector('input[name="studio-revision"]:checked');
  if (!selected) throw new Error('Select a revision to restore.');
  const payload = await api(`/restore/${encodeURIComponent(selected.value)}`, { method: 'POST' });
  editor.setDocument(payload.document, { preservePending: false });
  currentVersion(Number(payload.document.version || 0));
  await loadRevisions();
}

async function transitionWorkflow(to) {
  const payload = await api('/workflow', {
    method: 'POST',
    body: JSON.stringify({
      to,
      expectedVersion: editor.getDocument()?.version,
      reason: `Studio transition to ${to}`,
    }),
  });
  workflowState(payload.document.workflow?.state || to);
  editor.setDocument(payload.document, { preservePending: true });
  currentVersion(Number(payload.document.version || currentVersion()));
}

realtime.on('status', ({ status: next }) => {
  connected(next === 'online');
  editor.setConnectionStatus(next);
});
realtime.on('pending', ({ count }) => pending(Number(count || 0)));
realtime.on('joined', (data) => {
  editor.renderPresence(data?.members || (data?.member ? [data.member] : []));
  if (data?.document?.workflow?.state) workflowState(data.document.workflow.state);
});
realtime.on('presence', (value) => editor.renderPresence(value));
realtime.on('comment', () => loadComments().catch(reportError));
realtime.on('transaction', () => currentVersion(realtime.serverVersion));
realtime.on('error', reportError);

editor.addEventListener('raw-editor:change', (event) => pending(Math.max(pending(), Number(event.detail?.pending || 0))));
editor.addEventListener('raw-editor:saved', (event) => {
  pending(Math.max(0, editor.getPendingOperations().length));
  currentVersion(Number(event.detail?.document?.version || currentVersion()));
});
editor.addEventListener('raw-editor:operation-error', (event) => reportError(event.detail?.error));
editor.addEventListener('raw-editor:conflict', (event) => {
  if (!event.detail?.automatic) reportError(event.detail?.error || new Error('Document conflict requires review.'));
});

window.addEventListener('documentation-studio:socket-disconnected', () => connected(false));
window.addEventListener('documentation-studio:socket-error', (event) => reportError(event.detail));

await realtime.connect({
  presence: {
    page: 'documentation-studio',
    selection: null,
  },
});
await Promise.all([loadComments(), loadRevisions()]);

let destroyed = false;
async function destroy() {
  if (destroyed) return;
  destroyed = true;
  transactionQueue.persistNow();
  for (const stop of stops.splice(0)) stop?.();
  await plugins.destroy();
  await realtime.destroy();
  socket.unuseRoutes();
  await editor.destroyStudioAdapter?.();
}
window.addEventListener('pagehide', () => { void destroy(); }, { once: true });
``````

**File**: `examples/editor/enterprise-studio/resources/assets/js/documentation-studio/ws-routes.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
import { defineClientWsRoutes } from '#rawsocket-client';

const ack = Object.freeze({ mode: 'required', timeoutMs: 10_000 });

function lifecycleEvent(name, request) {
  window.dispatchEvent(new CustomEvent(name, {
    detail: request?.safe?.() || {
      event: request?.event,
      namespace: request?.namespace,
      socketId: request?.socketId,
    },
  }));
}

export const documentationStudioWsRoutes = defineClientWsRoutes((router) => {
  router.namespace('/editor', (ws) => {
    ws.connection((request) => lifecycleEvent('documentation-studio:socket-connected', request))
      .name('documentation.editor.client.connected');
    ws.disconnect((request) => lifecycleEvent('documentation-studio:socket-disconnected', request))
      .name('documentation.editor.client.disconnected');
    ws.error((request) => lifecycleEvent('documentation-studio:socket-error', request))
      .name('documentation.editor.client.error');

    ws.command('editor:join', {
      name: 'documentation.editor.join',
      ack,
      timeoutMs: 10_000,
      maxPayloadBytes: 128 * 1024,
    });
    ws.command('editor:leave', {
      name: 'documentation.editor.leave',
      ack,
      timeoutMs: 5_000,
      maxPayloadBytes: 32 * 1024,
    });
    ws.command('editor:sync', {
      name: 'documentation.editor.sync',
      ack,
      timeoutMs: 10_000,
      maxPayloadBytes: 64 * 1024,
    });
    ws.command('editor:transact', {
      name: 'documentation.editor.transact',
      ack,
      timeoutMs: 10_000,
      maxPayloadBytes: 512 * 1024,
    });
    ws.command('editor:presence', {
      name: 'documentation.editor.presence',
      ack,
      timeoutMs: 5_000,
      maxPayloadBytes: 32 * 1024,
    });
    ws.command('editor:comment', {
      name: 'documentation.editor.comment',
      ack,
      timeoutMs: 10_000,
      maxPayloadBytes: 128 * 1024,
    });
  });
}, { name: 'documentation-studio-routes' });

export default documentationStudioWsRoutes;
``````

**File**: `examples/editor/enterprise-studio/resources/assets/js/documentation-studio.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

// Stable application entrypoint. The implementation is split into focused
// Studio modules so this URL can remain unchanged across internal refactors.
import './documentation-studio/main.js';
``````

**File**: `examples/editor/enterprise-studio/resources/views/docs/show.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````html
@extends('layouts.docs')

@section('content')
<main class="published-document">
  <h1>{{ document.title }}</h1>
  {!! html !!}
</main>
@endsection
``````

**File**: `examples/editor/enterprise-studio/resources/views/docs/studio.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````html
@extends('layouts.studio')

@section('content')
<main
  id="documentation-studio"
  data-document-id="{{ document.id }}"
  data-document-version="{{ document.version }}"
  data-tenant-id="{{ tenantId }}"
  data-workspace-id="{{ workspaceId }}"
  data-user-id="{{ user.id ?? user._id }}"
  data-api-base="{{ apiBase }}"
  data-realtime-namespace="{{ realtimeNamespace }}">
  <noscript>RawNode Editor Studio requires JavaScript for authoring. Published documents remain server-rendered.</noscript>
</main>
@endsection
``````

**File**: `examples/editor/enterprise-studio/resources/views/layouts/docs.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>{{ title ?? 'Documentation' }}</title>
  <link rel="stylesheet" href="/assets/css/documentation-studio.css">
</head>
<body>
  @yield('content')
</body>
</html>
``````

**File**: `examples/editor/enterprise-studio/resources/views/layouts/studio.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="csrf-token" content="{{ csrfToken ?? '' }}">
  <title>{{ title ?? 'Documentation Studio' }}</title>
  @importmap
  <link rel="stylesheet" href="/assets/css/documentation-studio.css">
  <link rel="modulepreload" href="/assets/js/documentation-studio.js">
</head>
<body>
  @yield('content')
  <script type="module" src="/assets/js/documentation-studio.js"></script>
</body>
</html>
``````

**File**: `examples/editor/enterprise-studio/routes/web.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import Route from '#routes-http';
import StudioController from '../app/Http/Controllers/StudioController.js';
import StudioApiController from '../app/Http/Controllers/StudioApiController.js';

const studioMiddleware = ['web', 'auth', 'tenant', 'workspace'];
const apiMiddleware = ['api', 'auth', 'tenant', 'workspace'];
const apiBase = '/api/studio/:tenantId/:workspaceId/:documentId';

Route.get('/studio/:tenantId/:workspaceId/:documentId', [StudioController, 'show'])
  .middleware(studioMiddleware)
  .name('editor.studio');
Route.get('/workspaces/:workspaceId/docs/:documentId', [StudioController, 'published'])
  .middleware(['web', 'tenant', 'workspace'])
  .name('editor.studio.published');
Route.get('/health/editor-studio', [StudioController, 'health'])
  .middleware(['internal'])
  .name('editor.studio.health');

Route.get(`${apiBase}/revisions`, [StudioApiController, 'revisions']).middleware(apiMiddleware).name('editor.studio.revisions');
Route.get(`${apiBase}/diff/:leftVersion/:rightVersion`, [StudioApiController, 'diff']).middleware(apiMiddleware).name('editor.studio.diff');
Route.post(`${apiBase}/restore/:version`, [StudioApiController, 'restore']).middleware(apiMiddleware).name('editor.studio.restore');
Route.get(`${apiBase}/comments`, [StudioApiController, 'comments']).middleware(apiMiddleware).name('editor.studio.comments');
Route.post(`${apiBase}/comments`, [StudioApiController, 'createComment']).middleware(apiMiddleware).name('editor.studio.comments.create');
Route.post(`${apiBase}/comments/:threadId/reply`, [StudioApiController, 'replyComment']).middleware(apiMiddleware).name('editor.studio.comments.reply');
Route.post(`${apiBase}/comments/:threadId/resolve`, [StudioApiController, 'resolveComment']).middleware(apiMiddleware).name('editor.studio.comments.resolve');
Route.post(`${apiBase}/workflow`, [StudioApiController, 'transitionWorkflow']).middleware(apiMiddleware).name('editor.studio.workflow');
Route.get(`${apiBase}/workflow/audit`, [StudioApiController, 'workflowAudit']).middleware(apiMiddleware).name('editor.studio.workflow.audit');
``````

**File**: `examples/editor/enterprise-studio/routes/ws.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import Ws from '#routes-ws';
import {
  createProtocolEnvelope,
  registerEditorRealtimeRoutes,
} from '../app/Editor/EnterpriseSource.js';
import { runInEditorScope } from '../app/Services/EditorScope.js';

function connectionId(context) {
  return context?.connection?.id || context?.socket?.id || context?.clientId || null;
}

function documentIdFrom(payload, fallback = null) {
  return payload?.documentId || payload?.payload?.documentId || fallback;
}

export function registerDocumentationEditorRealtime(app) {
  const gateway = app.resolve('documentation.editor.enterprise').gateway;
  const connectionDocuments = new Map();

  const scopedGateway = new Proxy(gateway, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') return value;

      return async (payload, context = {}) => {
        const id = connectionId(context);
        const knownDocumentId = id ? connectionDocuments.get(id) : null;
        const documentId = documentIdFrom(payload, knownDocumentId);
        const scope = {
          tenantId: context.tenant?.id || context.tenantId,
          workspaceId: context.workspace?.id || context.workspaceId,
          actor: context.user || context.actor,
          requestId: payload?.requestId,
          transport: 'ws',
        };

        return runInEditorScope(scope, async () => {
          const originalBroadcast = context.broadcast?.bind(context);
          const nextContext = {
            ...context,
            actor: scope.actor,
            tenantId: scope.tenantId,
            workspaceId: scope.workspaceId,
            broadcast: originalBroadcast
              ? async (room, event, message, options) => {
                  if (event !== 'editor:presence') return originalBroadcast(room, event, message, options);
                  const docId = message?.documentId || documentId;
                  const enriched = {
                    ...message,
                    payload: {
                      ...(message?.payload || {}),
                      event: message?.payload?.event || 'updated',
                      members: docId ? target.presence?.list?.(docId) || [] : [],
                    },
                  };
                  return originalBroadcast(room, event, enriched, options);
                }
              : undefined,
          };

          if (property === 'join') {
            const result = await value.call(target, payload, nextContext);
            if (id && documentId) connectionDocuments.set(id, documentId);
            const members = target.presence?.list?.(documentId) || [];
            const enriched = {
              ...result,
              payload: { ...(result?.payload || {}), members },
            };
            const member = result?.payload?.member || null;
            if (member && originalBroadcast) {
              await originalBroadcast(
                `editor:${documentId}`,
                'editor:presence',
                createProtocolEnvelope('editor:presence', {
                  event: 'joined',
                  member,
                  members,
                }, { requestId: payload?.requestId, documentId }),
                { except: id },
              );
            }
            return enriched;
          }

          if (property === 'leave' || property === 'disconnected') {
            const activeDocumentId = documentId || knownDocumentId;
            const member = target.presence?.list?.(activeDocumentId)
              ?.find((entry) => entry.connectionId === id) || null;
            const result = await value.call(target, payload, nextContext);
            if (id) connectionDocuments.delete(id);
            if (activeDocumentId && originalBroadcast) {
              const members = target.presence?.list?.(activeDocumentId) || [];
              await originalBroadcast(
                `editor:${activeDocumentId}`,
                'editor:presence',
                createProtocolEnvelope('editor:presence', {
                  event: 'left',
                  member,
                  members,
                }, { requestId: payload?.requestId, documentId: activeDocumentId }),
              );
            }
            return result;
          }

          return value.call(target, payload, nextContext);
        });
      };
    },
  });

  return registerEditorRealtimeRoutes(Ws, scopedGateway, {
    namespace: '/editor',
    namePrefix: 'documentation.editor.',
  });
}

export default registerDocumentationEditorRealtime;
``````

**File**: `examples/editor/enterprise-studio/tests/enterprise-studio.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  CommentService,
  EditorialWorkflow,
  MemoryCommentRepository,
  MemoryDocumentService,
  MemoryTransactionService,
  PresenceService,
  createEditorEnterprise,
} from '../../_support/enterprise-source.js';
import {
  MemoryEditorHistoryRepository,
  MemoryEditorRepository,
} from 'rawnode/editor/testing';
import {
  currentEditorScope,
  runInEditorScope,
} from '../app/Services/EditorScope.js';
import ScopedDocumentService from '../app/Services/ScopedDocumentService.js';
import ScopedTransactionService from '../app/Services/ScopedTransactionService.js';
import { coreOperationToEnterpriseTransaction } from '../resources/assets/js/documentation-studio/editor-adapter.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const source = (relative) => readFile(path.join(root, relative), 'utf8');

const enterpriseDocument = {
  id: 'guide',
  version: 3,
  title: 'Enterprise Guide',
  blocks: [{ id: 'intro', type: 'paragraph', text: 'Hello', marks: [] }],
  meta: { status: 'draft' },
};

test('enterprise runtime composes documents, presence, comments, workflow, and shutdown', async () => {
  const documents = new MemoryDocumentService([enterpriseDocument]);
  const transactions = new MemoryTransactionService(documents);
  const comments = new CommentService({ repository: new MemoryCommentRepository() });
  const workflow = new EditorialWorkflow();
  const runtime = await createEditorEnterprise({
    documents,
    transactions,
    comments,
    workflow,
    presence: new PresenceService(),
    authorize: async (_action, actor) => actor?.id === 'user-1',
  });
  const rooms = new Set();
  const context = {
    actor: { id: 'user-1', name: 'Editor' },
    connection: { id: 'socket-1' },
    join: async (room) => rooms.add(room),
    leave: async (room) => rooms.delete(room),
    broadcast: async () => true,
  };
  const join = await runtime.gateway.join({
    protocol: 'rawnode.editor',
    version: 3,
    type: 'editor:join',
    documentId: 'guide',
    requestId: 'join-1',
    payload: { presence: { cursor: { blockId: 'intro', offset: 0 } } },
  }, context);
  assert.equal(join.payload.document.id, 'guide');
  assert.equal(rooms.has('editor:guide'), true);
  await runtime.gateway.disconnected(context);
  assert.equal(runtime.presence.list('guide').length, 0);
  await runtime.shutdown();
});

test('EditorScope isolates tenant and workspace context across concurrent work', async () => {
  const values = await Promise.all([
    runInEditorScope({ tenantId: 'tenant-a', workspaceId: 'docs', actor: { id: 'a' } }, async () => {
      await Promise.resolve();
      return currentEditorScope();
    }),
    runInEditorScope({ tenantId: 'tenant-b', workspaceId: 'docs', actor: { id: 'b' } }, async () => {
      await Promise.resolve();
      return currentEditorScope();
    }),
  ]);
  assert.deepEqual(values.map((value) => value.tenantId), ['tenant-a', 'tenant-b']);
  assert.throws(() => currentEditorScope(), { code: 'EDITOR_SCOPE_UNAVAILABLE' });
});

test('ScopedDocumentService enforces tenant/workspace identity and compare-and-swap', async () => {
  const repository = new MemoryEditorRepository();
  const documents = new ScopedDocumentService(repository);
  const base = {
    id: 'guide', type: 'document', schemaVersion: 1, version: 0, title: 'Guide', status: 'draft',
    tenantId: 'tenant-a', workspaceId: 'docs', meta: {}, blocks: [],
    createdAt: '2026-07-31T00:00:00.000Z', updatedAt: '2026-07-31T00:00:00.000Z',
  };
  await runInEditorScope({ tenantId: 'tenant-a', workspaceId: 'docs', actor: { id: 'a' } }, async () => {
    await documents.create(base);
    const saved = await documents.put({ ...base, version: 1, title: 'Updated' }, { expectedVersion: 0, operationId: 'tx-1' });
    assert.equal(saved.title, 'Updated');
    assert.equal(await documents.put({ ...saved, version: 2 }, { expectedVersion: 0, operationId: 'tx-2' }), null);
  });
  await runInEditorScope({ tenantId: 'tenant-b', workspaceId: 'docs', actor: { id: 'b' } }, async () => {
    assert.equal(await documents.get('guide'), null);
  });
});

test('ScopedTransactionService commits protocol-v3 transactions and records replay history', async () => {
  const repository = new MemoryEditorRepository();
  const history = new MemoryEditorHistoryRepository();
  const documents = new ScopedDocumentService(repository);
  const events = { rows: [], async emit(name, payload) { this.rows.push({ name, payload }); } };
  const transactions = new ScopedTransactionService({ documents, history, events });
  await runInEditorScope({ tenantId: 'tenant-a', workspaceId: 'docs', actor: { id: 'a' }, actorId: 'a' }, async () => {
    await documents.create({
      id: 'guide', type: 'document', schemaVersion: 1, version: 0, title: 'Guide', status: 'draft',
      tenantId: 'tenant-a', workspaceId: 'docs', meta: {},
      blocks: [{ id: 'intro', type: 'paragraph', children: [{ text: 'Hello' }] }],
      createdAt: '2026-07-31T00:00:00.000Z', updatedAt: '2026-07-31T00:00:00.000Z',
    });
    const result = await transactions.commit('guide', {
      id: 'tx-1', baseVersion: 0, clientId: 'client-1', userId: 'a', timestamp: 1,
      operations: [{ type: 'block.update', blockId: 'intro', patch: { children: [{ text: 'Hello RawNode' }] } }],
    });
    assert.equal(result.version, 1);
    assert.equal((await documents.get('guide')).blocks[0].children[0].text, 'Hello RawNode');
    const delta = await transactions.since('guide', 0);
    assert.equal(delta.transactions[0].id, 'tx-1');
    assert.equal(events.rows[0].name, 'editor.transaction.committed');
  });
});

test('RawEditor adapter converts current Core operations into protocol-v3 transactions', () => {
  const optimistic = {
    id: 'guide', version: 3, title: 'Guide', meta: {},
    blocks: [{ id: 'intro', type: 'paragraph', children: [{ text: 'Hello RawNode', bold: true }] }],
  };
  const transaction = coreOperationToEnterpriseTransaction({
    id: 'op-1', type: 'replace_text', documentId: 'guide', blockId: 'intro',
    from: 6, to: 11, text: 'RawNode', baseVersion: 3, clientId: 'client-1', timestamp: 1,
  }, optimistic, { documentId: 'guide', clientId: 'client-1', userId: 'user-1' });
  assert.equal(transaction.operations[0].type, 'block.update');
  assert.equal(transaction.baseVersion, 3);
});

test('active Studio entry uses RawSocketClient as the sole physical WebSocket owner', async () => {
  const [entry, main, adapter, clientRoutes] = await Promise.all([
    source('resources/assets/js/documentation-studio.js'),
    source('resources/assets/js/documentation-studio/main.js'),
    source('resources/assets/js/documentation-studio/editor-adapter.js'),
    source('resources/assets/js/documentation-studio/ws-routes.js'),
  ]);
  assert.match(entry, /documentation-studio\/main\.js/);
  assert.match(main, /new RawSocketClient\(socketUrl,/);
  assert.match(main, /new RawSocketTransport\(socket/);
  assert.match(main, /new EditorRealtimeClient/);
  assert.match(adapter, /SelectionController/);
  assert.match(clientRoutes, /ack.*required/s);
  assert.doesNotMatch(`${entry}\n${main}\n${adapter}\n${clientRoutes}`, /new WebSocket\s*\(/);
});

test('server routes remain compiler-owned and every active relative import resolves', async () => {
  const [routes, provider, web] = await Promise.all([
    source('routes/ws.js'),
    source('app/Providers/DocumentationStudioServiceProvider.js'),
    source('routes/web.js'),
  ]);
  assert.match(routes, /registerEditorRealtimeRoutes\(Ws,/);
  assert.doesNotMatch(routes, /server\.on\s*\(|new WebSocket\s*\(/);
  assert.match(provider, /createEditorEnterprise/);
  assert.match(web, /StudioApiController/);
  assert.match(web, /workflow\/audit/);
});

test('migration, published layout, and Studio shell preserve durability and output boundaries', async () => {
  const [migration, publishedLayout, studioLayout, page] = await Promise.all([
    source('database/migrations/20260731020000_create_documentation_studio_collections.js'),
    source('resources/views/layouts/docs.rnv'),
    source('resources/views/layouts/studio.rnv'),
    source('resources/views/docs/studio.rnv'),
  ]);
  assert.match(migration, /editor_comments_unique_scope/);
  assert.match(migration, /editor_workflow_audit_identity/);
  assert.doesNotMatch(publishedLayout, /script type="module"/);
  assert.match(studioLayout, /@importmap/);
  assert.match(page, /data-api-base/);
  assert.match(page, /data-document-version/);
});
``````
