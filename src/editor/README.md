# RawNode Editor Enterprise v2

A compatibility-preserving, zero-dependency enterprise upgrade for the RawNode editor module.

This bundle keeps the existing RawNode editor contracts while replacing the internals with a versioned, policy-aware, tenant-safe, recoverable operation platform. It uses only primitive Node.js APIs and existing RawNode modules.

## What is included

- The six original v1 operations and additive v2 rich-text operations.
- Atomic compare-and-swap document commits.
- Operation idempotency, payload-collision detection, leases, stale-worker recovery, and post-commit repair.
- RawMongo document, history, revision, and outbox repositories.
- Multi-tenant and workspace scoping across persistence, cache, HTTP, and realtime rooms.
- Production profiles, bounded request/realtime/client queues, structured errors, authorization, rate limiting, audit, health, and metrics.
- Versioned schemas, deterministic migrations, first-class marks, unknown-block preservation, and trusted-HTML capabilities.
- Streaming HTML rendering plus HTML, plain-text, Markdown, and JSON renderers.
- Versioned HTTP protocol, ETags, `If-Match` support, replay/history/revision endpoints, and strict route/body identity checks.
- Realtime membership enforcement, presence, cursor throttling, replay, reconnect recovery, queue backpressure, and clean listener teardown.
- A keyed browser renderer that preserves focus, selection, IME composition, and rich inline leaves.
- Durable optimistic client state, bounded offline persistence, deterministic acknowledgements, rebase, undo, redo, and fluent command chains.
- Artisan-like editor commands, test factories, memory repositories, fake realtime transport, first-party declarations, migration, and installer.

## Compatibility promise

The following contracts remain available:

- `EditorServiceProvider`, `EditorEngine`, `EditorSchema`, `HtmlRenderer`, repository classes, controller, routes, realtime bridge, and generator exports.
- Existing document/block shapes.
- `insert_block`, `update_block`, `remove_block`, `move_block`, `replace_document`, and `set_meta`.
- `GET /api/editor/:id`, `POST /api/editor/:id`, `POST /api/editor/:id/ops`, and `GET /api/editor/:id/render`.
- Existing editor event names and `<raw-editor>` attributes.
- `EDITOR_VERSION_CONFLICT` and other established transport behavior.

The default `compat` profile favors existing behavior. The `production` profile enables stricter authentication, authorization, creation, and replacement rules.

## Install into the RawNode framework

Review the plan first:

```bash
node integration/install-editor-upgrade.mjs --root /path/to/rawnode --json
```

Apply with backups:

```bash
node integration/install-editor-upgrade.mjs --root /path/to/rawnode --apply --with-tests
```

The installer:

1. validates `package.json` and `src/foundation/Application.js` anchors;
2. creates a timestamped backup under `storage/framework/editor-upgrade-backup`;
3. installs `src/editor`, the browser editor, configuration, migration, types, and optional tests;
4. adds `#editor` aliases and package subpath exports;
5. registers `EditorServiceProvider` when it is not already registered; and
6. writes `storage/framework/editor-upgrade-report.json`.

Run the migration through RawNode Console after installation.

## Framework use

```js
const editor = app.editor('article-42', {
  actor: req.user,
  actorId: req.user.id,
  tenantId: req.tenant.id,
  workspaceId: req.workspace.id,
});

const document = await editor.get();

const result = await editor.apply({
  id: crypto.randomUUID(),
  type: 'insert_text',
  baseVersion: document.version,
  blockId: document.blocks[0].id,
  offset: 0,
  text: 'RawNode ',
});
```

The existing direct API remains valid:

```js
const engine = app.resolve('editor');
const result = await engine.apply('article-42', {
  id: crypto.randomUUID(),
  type: 'update_block',
  baseVersion: 3,
  blockId: 'paragraph-1',
  patch: { children: [{ text: 'Updated without breaking v1.' }] },
}, {
  actor: req.user,
  actorId: req.user.id,
  tenantId: req.tenant.id,
});
```

## Browser use

```html
<raw-editor
  document-id="article-42"
  endpoint="/api/editor/article-42"
  realtime
  show-title
></raw-editor>

<script type="module" src="/assets/js/editor/index.js"></script>
```

The element keeps the current attributes and adds configuration for autosave, protocol version, offline persistence, title display, and queue limits. It exposes fluent commands:

```js
const editor = document.querySelector('raw-editor');

await editor.commands()
  .focus()
  .insertBlock('heading', { level: 2, text: 'Architecture' })
  .insertBlock('paragraph', { text: 'Primitive Node.js, zero dependencies.' })
  .save()
  .run();
```

## Schema extensions

Application blocks and marks can be tagged through the container:

```js
app.singleton('editor.block.callout', () => ({
  type: 'callout',
  version: 1,
  normalize(block, schema) {
    return {
      ...block,
      type: 'callout',
      tone: ['info', 'success', 'warning', 'danger'].includes(block.tone) ? block.tone : 'info',
      children: schema.normalizeChildren(block.children),
    };
  },
  renderHtml(block, context, schema) {
    return `<aside class="callout callout-${block.tone}">${schema.renderInline(block.children, context)}</aside>`;
  },
  plainText(block, schema) {
    return schema.normalizeChildren(block.children).map((leaf) => leaf.text).join('');
  },
}));

app.tag('editor.block.callout', 'editor.block');
```

Unknown blocks are preserved opaquely by default, so temporarily missing application extensions do not destroy persisted content.

## Production profile

Recommended environment settings:

```dotenv
EDITOR_PROFILE=production
EDITOR_REQUIRE_AUTH=true
EDITOR_AUTHORIZATION_DEFAULT=deny
EDITOR_TENANCY=true
EDITOR_TENANCY_REQUIRED=true
EDITOR_ATOMIC=true
EDITOR_TRANSACTION_RETRIES=2
EDITOR_OPERATION_LEASE_MS=30000
EDITOR_OUTBOX=true
EDITOR_OUTBOX_WORKER=true
EDITOR_REALTIME=true
EDITOR_REQUIRE_MEMBERSHIP=true
EDITOR_RATE_LIMIT=true
EDITOR_REVISIONS=true
EDITOR_AUDIT=true
EDITOR_OBSERVABILITY=true
```

Bind an application policy or RawNode access/gate implementation for the actions declared in `EDITOR_ACTIONS`.

## Console commands

- `editor:doctor`
- `editor:inspect`
- `editor:history`
- `editor:restore`
- `editor:export`
- `editor:import`
- `editor:migrate-schema`
- `editor:compact`
- `editor:prune`
- `make:editor-block`
- `make:editor-mark`
- `make:editor-policy`

## Validation and benchmark

```bash
npm run validate
npm run bench
```

The validation command performs syntax checks over all JavaScript files, runs contract/concurrency/security/realtime/client/HTTP/installer tests, and compiles the first-party declarations in strict `NodeNext` mode. The benchmark uses only `node:perf_hooks` and the in-memory enterprise harness; it reports operation, full commit, rendering, memory, and event-loop measurements without adding runtime dependencies.

See:

- `COMPATIBILITY.md`
- `UPGRADE.md`
- `docs/ARCHITECTURE.md`
- `docs/IMPLEMENTATION_GUIDE.md`
- `docs/VALIDATION.md`
- `SECURITY.md`
- `CHANGELOG.md`
