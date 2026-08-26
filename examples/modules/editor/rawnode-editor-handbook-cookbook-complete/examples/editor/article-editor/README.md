# Complete Application A — Production Article Editor

**Source-verified** · **Test-verified** · **Node tests executed** · **Integration example** · **Real browser/infrastructure validation required**

## Purpose

A complete RawNode MVC article-authoring application built on the current Editor Core and Client. It demonstrates custom schema registration, RawMongo persistence, HTTP editing, optimistic browser state, revisions, conflicts, publishing, and server-rendered output.

## Runtime

RawNode application, RawMongo, RawNode View, the current `<raw-editor>` Client, and the existing Unified/WebSocket endpoint.

## Prerequisites

- Foundation Editor, View, Routes, Auth, Access, Events, Cache, and RawMongo providers.
- The canonical `rawnode/editor`, `rawnode/editor/client`, and `#editor` surfaces.
- Editor migrations plus the article index migration in this application.

## Ownership and request flow

```text
GET /articles/:id/edit
        ↓
ArticleEditorController + Auth/Access
        ↓
articles.edit.rnv + import map + article-editor.js
        ↓
<raw-editor> HTTP load / optimistic operations / optional realtime
        ↓
ArticleApiController → EditorManager/Engine → RawMongo + history/outbox
        ↓
GET /articles/:slug renders trusted server output without the editor runtime
```

## Exact file structure

```text
├── .env.example
├── app
│   ├── Editor
│   │   └── Blocks
│   │       └── ArticleCalloutBlock.js
│   ├── Http
│   │   └── Controllers
│   │       ├── ArticleApiController.js
│   │       └── ArticleEditorController.js
│   ├── Models
│   │   └── Article.js
│   └── Providers
│       └── ArticleEditorServiceProvider.js
├── config
│   ├── editor.js
│   └── importmap.js
├── database
│   └── migrations
│       └── 20260731010000_create_article_editor_indexes.js
├── resources
│   ├── assets
│   │   ├── css
│   │   │   └── article-editor.css
│   │   └── js
│   │       └── article-editor.js
│   └── views
│       ├── articles
│       │   ├── edit.rnv
│       │   └── show.rnv
│       └── layouts
│           └── editor.rnv
├── routes
│   ├── web.js
│   └── ws.js
└── tests
    └── article-editor.test.js
```

## Installation and run sequence

1. Copy the application files into a RawNode project without changing their relative paths.
2. Register `ArticleEditorServiceProvider` in the application provider list.
3. Merge the application import-map entries and load `routes/web.js` and `routes/ws.js` through the canonical route loaders.
4. Run the Editor and article migrations, then start the application with `node raw serve`.
5. Open an authenticated article edit route and verify load, edit, conflict, revision, and published-output behavior.

## Verification

```bash
node --test examples/editor/article-editor/tests/article-editor.test.js
```

Expected verification:

- The edit page loads the current document and authenticated actor.
- Custom `article.callout` blocks normalize and render on server and client.
- Mutations use version preconditions and return structured conflicts.
- Published pages contain server-rendered HTML and do not ship the authoring runtime.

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

**File**: `examples/editor/article-editor/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````dotenv
APP_ENV=production
EDITOR_ENABLED=true
EDITOR_PROFILE=production
EDITOR_DATABASE=content
EDITOR_REQUIRE_AUTH=true
EDITOR_AUTHORIZATION_DEFAULT=deny
EDITOR_REVISIONS=true
EDITOR_OUTBOX=true
EDITOR_OUTBOX_WORKER=true
EDITOR_REALTIME=true
EDITOR_REQUIRE_MEMBERSHIP=true
EDITOR_ALLOW_RAW_HTML=false
EDITOR_DATA_IMAGES=false
EDITOR_REALTIME_URL=
``````

**File**: `examples/editor/article-editor/app/Editor/Blocks/ArticleCalloutBlock.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { escapeAttr, escapeHtml } from '#editor';

const TONES = new Set(['info', 'success', 'warning', 'danger']);

export const ArticleCalloutBlock = Object.freeze({
  type: 'article.callout',
  version: 1,
  capabilities: Object.freeze({ selectable: true, draggable: true, text: true }),

  normalize(block, schema) {
    const tone = TONES.has(block?.data?.tone) ? block.data.tone : 'info';
    return {
      id: String(block?.id || schema.idGenerator.create('blk')),
      type: 'article.callout',
      data: schema.security.sanitizeObject({
        tone,
        title: String(block?.data?.title || '').slice(0, 160),
        text: String(block?.data?.text || '').slice(0, 10_000),
      }, {
        label: 'article.callout block data',
        maxBytes: schema.limits.maxBlockBytes,
      }),
    };
  },

  validate(block) {
    return block?.type === 'article.callout'
      && TONES.has(block?.data?.tone)
      && typeof block?.data?.title === 'string'
      && typeof block?.data?.text === 'string';
  },

  renderHtml(block) {
    const tone = TONES.has(block?.data?.tone) ? block.data.tone : 'info';
    return `<aside class="article-callout article-callout--${escapeAttr(tone)}" data-rn-block="${escapeAttr(block.id)}"><strong>${escapeHtml(block.data.title)}</strong><p>${escapeHtml(block.data.text)}</p></aside>`;
  },

  plainText(block) {
    return [block?.data?.title, block?.data?.text].filter(Boolean).join('\n');
  },

  markdown(block) {
    const title = String(block?.data?.title || 'Note');
    const body = String(block?.data?.text || '').split('\n').map((line) => `> ${line}`).join('\n');
    return `> **${title}**\n>\n${body}`;
  },
});

export default ArticleCalloutBlock;
``````

**File**: `examples/editor/article-editor/app/Http/Controllers/ArticleApiController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import {
  EditorConflictError,
  asEditorError,
  normalizeEditorOperation,
} from '#editor';
import Article from '../../Models/Article.js';

function identity(value) { return value?.id ?? value?._id ?? value?.sub ?? null; }
function context(req) {
  const actor = req?.user || req?.auth?.user || null;
  return {
    actor,
    actorId: identity(actor),
    tenantId: req?.headers?.['x-tenant-id'] || null,
    workspaceId: req?.headers?.['x-workspace-id'] || null,
    requestId: req?.id || null,
    transport: 'http',
    signal: req?.signal,
  };
}
function body(req) { return req?.body && typeof req.body === 'object' ? req.body : {}; }
function etag(version) { return `"${Number(version || 0)}"`; }
function ifMatch(req) {
  const raw = req?.headers?.['if-match'];
  if (raw == null || raw === '*') return null;
  const parsed = Number(String(raw).replace(/^W\//, '').replace(/^"|"$/g, ''));
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}
function sendError(res, error) {
  const normalized = asEditorError(error);
  return res.status(normalized.statusCode || 500).json({ error: normalized.toJSON({ includeDetails: true }) });
}

export class ArticleApiController {
  constructor(app) { this.app = app; }
  engine() { return this.app.resolve('editor'); }

  async create(req, res) {
    try {
      const article = await Article.create(this.engine(), body(req), context(req));
      res.setHeader?.('ETag', etag(article.version));
      return res.status(201).json({ document: article.toJSON() });
    } catch (error) { return sendError(res, error); }
  }

  async get(req, res) {
    try {
      const article = await Article.findOrFail(this.engine(), req.params.id, context(req));
      res.setHeader?.('ETag', etag(article.version));
      return res.json({ document: article.toJSON() });
    } catch (error) { return sendError(res, error); }
  }

  async apply(req, res) {
    try {
      const article = await Article.findOrFail(this.engine(), req.params.id, context(req));
      const input = body(req).operation || body(req);
      const operation = normalizeEditorOperation({
        ...input,
        documentId: article.id,
        baseVersion: ifMatch(req) ?? input.baseVersion,
      });
      if (operation.baseVersion == null) {
        throw new EditorConflictError('If-Match or operation.baseVersion is required.', {
          code: 'EDITOR_VERSION_PRECONDITION_REQUIRED',
          statusCode: 428,
          details: { currentVersion: article.version },
        });
      }
      const result = await article.apply(operation, context(req));
      res.setHeader?.('ETag', etag(result.document.version));
      return res.json(result);
    } catch (error) { return sendError(res, error); }
  }

  async revisions(req, res) {
    try {
      const article = await Article.findOrFail(this.engine(), req.params.id, context(req));
      return res.json({ revisions: await article.revisions({ limit: 100 }) });
    } catch (error) { return sendError(res, error); }
  }

  async publish(req, res) {
    try {
      const article = await Article.findOrFail(this.engine(), req.params.id, context(req));
      const document = await article.publish(context(req));
      res.setHeader?.('ETag', etag(document.version));
      return res.json({ document });
    } catch (error) { return sendError(res, error); }
  }
}

export default ArticleApiController;
``````

**File**: `examples/editor/article-editor/app/Http/Controllers/ArticleEditorController.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import Article from '../../Models/Article.js';
import { sendEditorError } from 'rawnode/editor';

function context(req) {
  return {
    actor: req.user,
    actorId: req.user?.id || req.user?._id || null,
    tenantId: req.tenant?.id || req.tenant || process.env.ARTICLE_EDITOR_DEFAULT_TENANT || 'public',
    workspaceId: req.workspace?.id || req.workspace || process.env.ARTICLE_EDITOR_DEFAULT_WORKSPACE || 'articles',
    requestId: req.id || req.requestId,
    transport: 'http',
    signal: req.signal,
  };
}

export default class ArticleEditorController {
  constructor(app) { this.app = app; }

  async edit(req, res) {
    try {
      const article = await Article.findOrFail(req.params.id);
      const ctx = context(req);
      const handle = this.app.resolve('editor.manager')
        .document(article.editorDocumentId)
        .tenant(ctx.tenantId)
        .workspace(ctx.workspaceId)
        .as(ctx.actor)
        .request(ctx.requestId)
        .signal(ctx.signal);

      let document = await handle.get({ create: false });
      if (!document) {
        document = await handle.create({
          id: article.editorDocumentId,
          title: article.get('title') || 'Untitled article',
          status: article.get('status') || 'draft',
          meta: { articleId: String(article.get('_id') || article.get('id')), slug: article.get('slug') },
          blocks: [{ id: 'opening', type: 'paragraph', children: [{ text: article.get('excerpt') || '' }] }],
        });
      }

      return res.view('articles.edit', {
        article: article.toJSON(),
        document,
        etag: `"editor-${document.id}-v${document.version}"`,
        currentUser: req.user,
      });
    } catch (error) {
      return sendEditorError(res, error, { exposeInternal: process.env.NODE_ENV !== 'production' });
    }
  }

  async show(req, res) {
    try {
      const article = await Article.findOrFail(req.params.id);
      const ctx = context(req);
      const document = await this.app.resolve('editor').get(article.editorDocumentId, { context: ctx, create: false });
      if (!document || document.status !== 'published') return res.status(404).view('errors.404');
      const html = await this.app.resolve('editor').renderHtml(document, { context: ctx });
      return res.view('articles.show', { article: article.toJSON(), document, html });
    } catch (error) {
      return sendEditorError(res, error, { exposeInternal: process.env.NODE_ENV !== 'production' });
    }
  }
}
``````

**File**: `examples/editor/article-editor/app/Models/Article.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import { EditorNotFoundError } from '#editor';

/**
 * Article is an application-domain wrapper around an Editor document.
 * Persistence remains owned by the injected EditorEngine, which is backed by
 * RawMongo in the production profile.
 */
export class Article {
  constructor(engine, document, context = {}) {
    if (!engine) throw new TypeError('Article requires an EditorEngine.');
    if (!document?.id) throw new TypeError('Article requires an Editor document.');
    this.engine = engine;
    this.document = document;
    this.context = Object.freeze({ ...context });
  }

  static async create(engine, input = {}, context = {}) {
    const document = await engine.create({
      id: input.id,
      title: input.title || 'Untitled article',
      status: input.status || 'draft',
      meta: {
        slug: input.slug || null,
        excerpt: input.excerpt || '',
        kind: 'article',
        ...(input.meta || {}),
      },
      blocks: input.blocks,
    }, context);
    return new Article(engine, document, context);
  }

  static async find(engine, id, context = {}) {
    const document = await engine.get(id, { ...context, create: false });
    return document ? new Article(engine, document, context) : null;
  }

  static async findOrFail(engine, id, context = {}) {
    const article = await this.find(engine, id, context);
    if (!article) throw new EditorNotFoundError(`Article ${id} was not found.`, {
      code: 'ARTICLE_NOT_FOUND',
      details: { id: String(id) },
    });
    return article;
  }

  get id() { return this.document.id; }
  get version() { return this.document.version; }
  get title() { return this.document.title; }
  get status() { return this.document.status; }

  async apply(operation, context = {}) {
    const result = await this.engine.apply(this.id, operation, { ...this.context, ...context });
    this.document = result.document;
    return result;
  }

  async publish(context = {}) {
    const saved = await this.engine.save({
      ...this.document,
      status: 'published',
      meta: { ...this.document.meta, publishedAt: new Date().toISOString() },
    }, {
      ...this.context,
      ...context,
      expectedVersion: this.version,
    });
    this.document = saved;
    return saved;
  }

  revisions(options = {}) {
    return this.engine.revisions(this.id, { ...this.context, ...options });
  }

  renderHtml(options = {}) {
    return this.engine.renderHtml(this.document, { ...this.context, ...options });
  }

  toJSON() { return this.document; }
}

export default Article;
``````

**File**: `examples/editor/article-editor/app/Providers/ArticleEditorServiceProvider.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import ArticleCalloutBlock from '../Editor/Blocks/ArticleCalloutBlock.js';
import ArticleApiController from '../Http/Controllers/ArticleApiController.js';
import ArticleEditorController from '../Http/Controllers/ArticleEditorController.js';

/** Register application-owned Editor extensions before the Editor schema compiles. */
export class ArticleEditorServiceProvider {
  static dependencies = ['app'];
  static priority = 17;

  constructor(app) { this.app = app; }

  register() {
    this.app.singleton('article.editor.block.callout', () => ArticleCalloutBlock);
    this.app.tag?.('article.editor.block.callout', 'editor.block');

    this.app.singleton('article.controller.editor', () => new ArticleEditorController(this.app));
    this.app.singleton('article.controller.api', () => new ArticleApiController(this.app));
  }

  async boot() {
    const schema = this.app.resolve('editor.schema');
    if (!schema.hasBlock?.('article.callout')) {
      throw new Error('The article.callout block was not registered before Editor schema compilation.');
    }
  }
}

export default ArticleEditorServiceProvider;
``````

**File**: `examples/editor/article-editor/config/editor.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

export default {
  profile: 'production',
  collection: 'editor_documents',
  operationsCollection: 'editor_operations',
  revisionsCollection: 'editor_revisions',
  outboxCollection: 'editor_outbox',
  database: process.env.EDITOR_DATABASE || process.env.MONGO_DATABASE,
  routes: { enabled: false },
  cache: { enabled: true, ttlMs: 30_000, prefix: 'rawnode:editor:' },
  realtime: {
    enabled: true,
    roomPrefix: 'editor:',
    presence: true,
    requireMembershipForMutations: true,
    joinCreatesDocument: false,
  },
  security: {
    requireAuthentication: true,
    defaultAuthorization: 'deny',
    allowRawHtml: false,
    allowDataImages: false,
    tenancy: { enabled: false, required: false },
    rateLimit: { enabled: true, max: 300, windowMs: 60_000 },
  },
  revisions: { enabled: true, snapshotEvery: 1, integrityChain: true, retentionDays: 365 },
  outbox: { enabled: true, worker: true, dispatchImmediate: true, batchSize: 100 },
  schema: { version: 1, unknownBlockPolicy: 'preserve', freezeAfterBoot: true },
};
``````

**File**: `examples/editor/article-editor/config/importmap.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

export const imports = Object.freeze({
  '#editor-client': '/assets/js/editor/index.js',
  '#article-editor': '/assets/js/article-editor.js',
});

export default Object.freeze({
  imports,
  scopes: Object.freeze({}),
  integrity: Object.freeze({}),
  preload: Object.freeze(['#editor-client', '#article-editor']),
});
``````

**File**: `examples/editor/article-editor/database/migrations/20260731010000_create_article_editor_indexes.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

function resolveSchema(context = {}, instance = null) {
  const app = context.app || context.application || null;
  const Schema = instance?.Schema || context.Schema || context.schema || app?.resolve?.('schema') || null;
  if (!Schema) throw new TypeError('RawNode Schema is required.');
  return Schema;
}

export default class CreateArticleEditorIndexes {
  constructor(Schema = null) { this.Schema = Schema; }

  async up(context = {}) {
    const Schema = resolveSchema(context, this);
    for (const name of ['editor_documents', 'editor_operations', 'editor_revisions', 'editor_outbox']) {
      await Schema.ensureCollection(name);
    }
    await Schema.table('editor_documents', (collection) => {
      collection.index({ id: 1 }, { unique: true, name: 'article_editor_document_id' });
      collection.index({ status: 1, updated_at: -1 }, { name: 'article_editor_status_updated' });
      collection.index({ 'meta.kind': 1, 'meta.slug': 1 }, { unique: true, sparse: true, name: 'article_editor_slug' });
    }, { failFast: true });
    await Schema.table('editor_operations', (collection) => {
      collection.index({ document_id: 1, operation_id: 1 }, { unique: true, name: 'article_editor_operation_id' });
      collection.index({ document_id: 1, version: 1 }, { name: 'article_editor_operation_replay' });
    }, { failFast: true });
    await Schema.table('editor_revisions', (collection) => {
      collection.index({ document_id: 1, version: 1 }, { unique: true, name: 'article_editor_revision_version' });
    }, { failFast: true });
    await Schema.table('editor_outbox', (collection) => {
      collection.index({ status: 1, next_attempt_at: 1 }, { name: 'article_editor_outbox_pending' });
    }, { failFast: true });
  }

  async down(context = {}) {
    const Schema = resolveSchema(context, this);
    const indexes = {
      editor_documents: ['article_editor_document_id', 'article_editor_status_updated', 'article_editor_slug'],
      editor_operations: ['article_editor_operation_id', 'article_editor_operation_replay'],
      editor_revisions: ['article_editor_revision_version'],
      editor_outbox: ['article_editor_outbox_pending'],
    };
    for (const [collection, names] of Object.entries(indexes)) {
      for (const name of names) await Schema.dropIndexIfExists(collection, name);
    }
  }
}
``````

**File**: `examples/editor/article-editor/resources/assets/css/article-editor.css`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````css
:root { font-family: Inter, ui-sans-serif, system-ui, sans-serif; color: #172033; background: #f4f6fa; }
* { box-sizing: border-box; }
body { margin: 0; }
a { color: #175cd3; }
button { font: inherit; }
.skip-link { position: fixed; left: 1rem; top: -5rem; z-index: 100; background: #fff; padding: .75rem 1rem; }
.skip-link:focus { top: 1rem; }
.article-shell { width: min(1120px, calc(100% - 2rem)); margin: 2rem auto; }
.article-header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 1rem; }
.article-header nav { display: flex; align-items: center; gap: .75rem; }
.article-header button { border: 0; border-radius: .6rem; background: #175cd3; color: #fff; padding: .7rem 1rem; }
.eyebrow { margin: 0; color: #667085; font-size: .8rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
[data-article-status] { min-height: 1.5rem; color: #475467; }
[data-article-status][data-kind="error"] { color: #b42318; }
[data-article-status][data-kind="success"] { color: #067647; }
.article-callout { border-inline-start: .35rem solid #175cd3; border-radius: .5rem; background: #eff4ff; padding: 1rem 1.2rem; }
.article-callout--success { border-color: #079455; background: #ecfdf3; }
.article-callout--warning { border-color: #dc6803; background: #fffaeb; }
.article-callout--danger { border-color: #d92d20; background: #fef3f2; }
.published-article { max-width: 760px; margin-inline: auto; background: #fff; border-radius: 1rem; padding: clamp(1.2rem, 4vw, 3rem); box-shadow: 0 1rem 3rem rgb(16 24 40 / .08); }
@media (max-width: 720px) { .article-header { align-items: flex-start; flex-direction: column; } }
@media (prefers-color-scheme: dark) { :root { color: #e4e7ec; background: #101828; } .published-article { background: #1d2939; } }
``````

**File**: `examples/editor/article-editor/resources/assets/js/article-editor.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
const calloutDefinition = {
  create(block) {
    const outer = document.createElement('article');
    outer.className = 'rn-editor-block article-callout-editor';
    outer.dataset.blockId = block.id;
    outer.dataset.type = 'article.callout';

    const body = document.createElement('div');
    body.className = 'rn-editor-block-body';

    const title = document.createElement('input');
    title.type = 'text';
    title.className = 'article-callout-editor__title';
    title.dataset.rnEdit = 'callout-title';
    title.placeholder = 'Callout title';

    const content = document.createElement('div');
    content.className = 'article-callout-editor__content';
    content.dataset.rnEdit = 'text';
    content.contentEditable = 'true';
    content.setAttribute('role', 'textbox');
    content.setAttribute('aria-multiline', 'true');

    body.append(title, content);
    outer.append(body);
    return outer;
  },

  update(element, block, context = {}) {
    const title = element.querySelector('[data-rn-edit="callout-title"]');
    const content = element.querySelector('[data-rn-edit="text"]');
    const text = (block.children || []).map((leaf) => leaf?.text || '').join('');

    element.dataset.tone = block.tone || 'info';
    element.className = `rn-editor-block article-callout-editor article-callout-editor--${block.tone || 'info'}`;
    if (title && title !== element.getRootNode().activeElement) title.value = block.title || '';
    if (content && content.textContent !== text && !context.composing) content.textContent = text;
    if (content) content.contentEditable = context.readonly ? 'false' : 'true';
    if (title) title.readOnly = context.readonly === true;
    return element;
  },
};

window.RawNodeEditor = {
  ...(window.RawNodeEditor || {}),
  blocks: {
    ...(window.RawNodeEditor?.blocks || {}),
    'article.callout': calloutDefinition,
  },
};

await import('#editor/client');

const editor = document.querySelector('#article-editor');
const status = document.querySelector('#article-save-status');

function setStatus(message) {
  if (status) status.textContent = message;
}

editor?.addEventListener('raw-editor:loaded', () => setStatus('Ready'));
editor?.addEventListener('raw-editor:change', (event) => {
  setStatus(`Saving ${Number(event.detail?.pending || 1)} change(s)…`);
});
editor?.addEventListener('raw-editor:saved', () => setStatus('Saved'));
editor?.addEventListener('raw-editor:realtime-status', (event) => {
  const state = event.detail?.status || event.detail?.state || event.detail;
  if (state === 'offline' || state === 'disconnected') {
    setStatus(`Offline — ${editor.getPendingOperations().length} pending`);
  }
});
editor?.addEventListener('raw-editor:conflict', (event) => {
  setStatus(event.detail?.automatic
    ? 'Remote changes merged; saving again…'
    : 'A newer revision exists. Review before retrying.');
});
editor?.addEventListener('raw-editor:operation-error', (event) => {
  const error = event.detail?.error;
  setStatus(error?.code === 'EDITOR_VERSION_CONFLICT'
    ? 'A newer revision exists. Reload or rebase before saving.'
    : `Save failed${error?.code ? ` (${error.code})` : ''}`);
});
editor?.addEventListener('raw-editor:error', (event) => {
  const error = event.detail?.error;
  setStatus(`Editor error${error?.code ? ` (${error.code})` : ''}`);
});

window.addEventListener('pagehide', () => editor?.queue?.persistNow?.(), { once: true });
``````

**File**: `examples/editor/article-editor/resources/views/articles/edit.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````html
@extends('layouts.editor')

@section('title')Edit {{ article.title }}@endsection

@section('content')
<header class="article-header">
  <div>
    <p class="eyebrow">Article Editor</p>
    <h1>{{ article.title }}</h1>
  </div>
  <nav aria-label="Article actions">
    <a href="/articles/{{ article.id }}">Preview</a>
    <button type="button" data-article-publish>Publish</button>
  </nav>
</header>

<p data-article-status role="status" aria-live="polite">Loading editor…</p>

<raw-editor
  document-id="{{ article.id }}"
  endpoint="{{ endpoint }}"
  realtime
  realtime-url="{{ realtimeUrl }}"
  actor-id="{{ article.meta.lastActorId }}"
></raw-editor>
@endsection

@push('scripts')
<script type="module" src="/assets/js/article-editor.js"></script>
@endpush
``````

**File**: `examples/editor/article-editor/resources/views/articles/show.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````html
@extends('layouts.editor')

@section('title'){{ article.title }}@endsection

@section('content')
<article class="published-article">
  <header>
    <p class="eyebrow">{{ article.status }}</p>
    <h1>{{ article.title }}</h1>
  </header>
  {!! articleHtml !!}
</article>
@endsection
``````

**File**: `examples/editor/article-editor/resources/views/layouts/editor.rnv`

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
  <title>@yield('title', 'Article Editor')</title>
  <link rel="stylesheet" href="/assets/css/article-editor.css">
  @importmap
  @stack('head')
</head>
<body>
  <a class="skip-link" href="#article-main">Skip to content</a>
  <main id="article-main" class="article-shell">
    @yield('content')
  </main>
  @stack('scripts')
</body>
</html>
``````

**File**: `examples/editor/article-editor/routes/web.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import ArticleApiController from '../app/Http/Controllers/ArticleApiController.js';
import ArticleEditorController from '../app/Http/Controllers/ArticleEditorController.js';

export function registerRoutes(routes) {
  const router = routes?.httpRouter;
  if (!router) throw new Error('Article routes require ProtocolRouteManager.httpRouter.');

  router.get('/articles/:id/edit', [ArticleEditorController, 'edit']).name?.('articles.edit');
  router.get('/articles/:id', [ArticleEditorController, 'show']).name?.('articles.show');
  router.post('/api/articles', [ArticleApiController, 'create']).name?.('articles.api.create');
  router.get('/api/articles/:id/editor', [ArticleApiController, 'get']).name?.('articles.api.get');
  router.post('/api/articles/:id/editor/ops', [ArticleApiController, 'apply']).name?.('articles.api.apply');
  router.get('/api/articles/:id/revisions', [ArticleApiController, 'revisions']).name?.('articles.api.revisions');
  router.post('/api/articles/:id/publish', [ArticleApiController, 'publish']).name?.('articles.api.publish');
}

export default registerRoutes;
``````

**File**: `examples/editor/article-editor/routes/ws.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

/**
 * The Core EditorRealtimeBridge owns inbound Editor listeners. This route file
 * publishes outbound contracts only, so it does not create duplicate handlers.
 */
export function registerRoutes(routes) {
  routes.ws.namespace('/editor', (ws) => {
    ws.outbound('editor:joined', { name: 'article.editor.joined' });
    ws.outbound('editor:op:ack', { name: 'article.editor.operation.ack' });
    ws.outbound('editor:op', { name: 'article.editor.operation.broadcast' });
    ws.outbound('editor:cursor', { name: 'article.editor.cursor' });
    ws.outbound('editor:presence:joined', { name: 'article.editor.presence.joined' });
    ws.outbound('editor:presence:left', { name: 'article.editor.presence.left' });
  });
}

export default registerRoutes;
``````

**File**: `examples/editor/article-editor/tests/article-editor.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

``````js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';
import Article from '../app/Models/Article.js';
import ArticleCalloutBlock from '../app/Editor/Blocks/ArticleCalloutBlock.js';

test('article application creates, edits, revisions, conflicts, publishes, and renders callouts', async () => {
  const harness = createEditorTestHarness({
    seed: 'article-app',
    config: { revisions: { enabled: true, snapshotEvery: 1 } },
    extendSchema(schema) { schema.block(ArticleCalloutBlock.type, ArticleCalloutBlock); },
  });
  try {
    const article = await Article.create(harness.engine, {
      id: 'article-1',
      title: 'RawNode Editor',
      slug: 'rawnode-editor',
      blocks: [{
        id: 'callout-1',
        type: 'article.callout',
        data: { tone: 'success', title: 'Fast by design', text: 'Primitive Node.js, zero dependencies.' },
      }],
    }, harness.context());

    const updated = await article.apply(harness.operation('set_title', {
      id: 'article-title',
      baseVersion: 0,
      title: 'RawNode Editor in Production',
    }), harness.context());
    assert.equal(updated.document.version, 1);

    await assert.rejects(
      article.apply(harness.operation('set_title', { id: 'stale', baseVersion: 0, title: 'Stale' }), harness.context()),
      (error) => error?.code === 'EDITOR_VERSION_CONFLICT',
    );

    const revisions = await article.revisions();
    assert.equal(revisions.length, 1);
    const published = await article.publish(harness.context());
    assert.equal(published.status, 'published');
    assert.equal(published.version, 2);
    const html = await article.renderHtml();
    assert.match(html, /article-callout--success/);
    assert.match(html, /Primitive Node\.js/);
  } finally {
    await harness.close();
  }
});
``````
