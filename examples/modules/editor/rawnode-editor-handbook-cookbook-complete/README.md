# RawNode Editor — Definitive Usage Guide, Cookbook, and Integration Handbook

> **Complete validated release:** 45 progressive examples, two complete applications, 72 verified API-matrix rows, 398 syntax-checked JavaScript/ESM files, and 95/95 passing Node/contract tests across 88 test files. See [`VALIDATION.md`](VALIDATION.md), [`MANIFEST.json`](MANIFEST.json), and [`SHA256SUMS.txt`](SHA256SUMS.txt).

# 1. Source Audit and Canonical API Map

The audit traced the active package map, canonical aliases, service providers, route registration, browser assets, migrations, commands, tests, and additive Enterprise/Studio trees. Copied `pre-editor-enterprise` trees are not treated as canonical.

| Layer | Canonical current surface | Status | Preferred use |
|---|---|---|---|
| Core | `rawnode/editor` and `#editor` | Public | Headless schema, engine, storage, renderers, protocol, security |
| Client | `rawnode/editor/client` | Public | Embeddable `<raw-editor>`, state, commands, offline queue |
| Testing | `rawnode/editor/testing` | Public | Memory repositories, deterministic fixtures, harness |
| Core config | `rawnode/editor/config` | Public | Standalone module defaults |
| Enterprise server | `src/editor/enterprise/index.js` | Source exists; public export missing | Protocol v3, rebase, presence, comments, workflow, Studio provider |
| Enterprise browser transport | `resources/assets/js/editor/enterprise/index.js` | Source exists; public export missing | RawSocket transport and enterprise realtime client |
| Studio | `resources/assets/js/editor/studio/index.js` | Source exists; public export missing | First-party panels and application shell |

The machine-readable audit is in [`SOURCE-AUDIT.json`](SOURCE-AUDIT.json). The additive export proposal is in [`CURRENT-EXPORT-GAP.md`](CURRENT-EXPORT-GAP.md).

For self-contained execution, this cookbook's own `package.json` adds local `rawnode/editor/enterprise`, `rawnode/editor/transport`, and `rawnode/editor/studio` exports that point only to the bundled audited source snapshot. These convenience exports do not imply that the current upstream RawNode framework package already publishes those paths.

## 60-second runnable Core example

**File**: `quick-start.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  createDefaultEditorSchema,
  createEditorDocument,
} from 'rawnode/editor';
import {
  DeterministicEditorIdGenerator,
  FakeClock,
} from 'rawnode/editor/testing';

const ids = new DeterministicEditorIdGenerator({ seed: 'document-basics' });
const clock = new FakeClock('2026-07-31T00:00:00.000Z');
const schema = createDefaultEditorSchema({ compile: true, idGenerator: ids });

const document = createEditorDocument({
  id: 'article-welcome',
  title: 'Welcome to RawNode Editor',
  status: 'draft',
  meta: {
    slug: 'welcome-to-rawnode-editor',
    description: 'A normalized structured document.',
  },
  blocks: [
    { id: 'heading-intro', type: 'heading', attrs: { level: 1 }, children: [{ text: 'RawNode Editor' }] },
    { id: 'paragraph-intro', type: 'paragraph', children: [{ text: 'Primitive Node.js, structured content, and safe rendering.' }] },
    { id: 'quote-philosophy', type: 'quote', children: [{ text: 'The document model is authoritative; HTML is an output.' }] },
    { id: 'code-example', type: 'code', attrs: { language: 'js' }, code: "console.log('RawNode');" },
    { id: 'image-logo', type: 'image', src: 'https://rawnode.dev/assets/logo.png', alt: 'RawNode logo' },
  ],
}, schema, { clock: { now: () => clock.date() }, idGenerator: ids });

process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
```

Run:

```bash
node quick-start.mjs
```

It prints the exact normalized document. The same source and test are in [`examples/editor/01-document-basics`](examples/editor/01-document-basics/README.md).

# 2. Core, Client, Enterprise, and Studio Boundaries

| Concern | Canonical owner |
|---|---|
| Persisted document and version | Core EditorEngine and RawMongo |
| Local optimistic document | RawEditorState |
| Editable canvas DOM, caret, composition | RawEditor and its keyed renderer |
| Studio panels and transient UI | Editor Studio / RawNode Reactive |
| Physical connection, ACKs, recovery, backpressure | RawSocketClient |
| Presence, comments, protocol-v3 transactions | Enterprise gateway/services |
| Initial HTML shell and published pages | RawNode View |

Core has no browser dependency. Client embeds without Studio. Studio wraps Client but must not morph or independently own the canvas subtree. Enterprise is additive and currently requires an isolated source bridge until its package exports are published.

| Use case | Preferred API | Compatibility API | Reason |
|---|---|---|---|
| Document application API | EditorManager / EditorDocumentHandle | Direct EditorEngine | Manager carries context and handles lifecycle ergonomically |
| Durable operation protocol | Core protocol for current HTTP/API; protocol v3 for Enterprise collaboration | Legacy compatibility envelopes | Versioned contracts make upgrades explicit |
| Browser realtime | RawSocketClient + RawSocketTransport | Native-WebSocket EditorRealtimeClient | One canonical connection, ACKs, recovery, auth, backpressure |
| Authoring UI | `<raw-editor>` for embedding; Studio for full application | Direct contenteditable integrations | Preserves selection and DOM ownership |
| Persistence | RawMongo repositories | Memory repositories | Memory is test-only |
| Reliable side effects | Outbox | Best-effort events | Outbox survives process/network failure |
| Browser resolution | Import-map alias | Direct asset URL | Aliases centralize deployment paths |

# 3. Installation and Runtime Prerequisites

Requirements: modern ESM, Node.js compatible with the current RawNode framework, the package `type: module`, the canonical `#editor` alias, and no external dependencies. Core/testing examples need no infrastructure. RawMongo examples need the configured RawMongo provider and migrations. Realtime examples need the existing RawNode WebSocket/Unified endpoint. Enterprise multi-node examples additionally need RawNode Redis.

Recommended order: run API surface, document basics, operations, renderers, memory engine, then provider/RawMongo/HTTP, then browser/realtime/Enterprise. Do not enable required tenancy until identity middleware supplies tenant and workspace on every HTTP, WebSocket, and console entrypoint.

# 4. Verified Imports and Package Exports

Verified public imports:

```js
import * as Editor from 'rawnode/editor';
import * as Client from 'rawnode/editor/client';
import * as Testing from 'rawnode/editor/testing';
import editorConfig from 'rawnode/editor/config';
```

Verified server alias:

```js
import * as Editor from '#editor';
```

Not currently public: `rawnode/editor/enterprise`, `rawnode/editor/studio`, and `rawnode/editor/transport`. The suite never pretends otherwise. It centralizes current-source bridges under `_support` and supplies an additive package patch. Current browser aliases verified in the framework include `#rawsocket-client`, `#ws-client-routing`, `#reactivity`, and `#domx`; application-specific Editor aliases are declared explicitly in each app's `config/importmap.js`.

# 5. Configuration Reference by Example

The active production environment contract in `.env.d/42-editor-pwa.env` is coherent: production profile, fail-fast, strict config, eager engine, rollback, drift error policy, bounded lifecycle deadlines, required Mongo/Events/Router/realtime/Cache/authorization/worker/schema, atomic persistence, revisions, integrity chain, outbox, deny-by-default authorization, required membership, and disabled raw HTML/data images.

Recommended explicit additions for readability:

```dotenv
EDITOR_ENABLED=true
EDITOR_ROUTES=true
EDITOR_CACHE=true
EDITOR_REALTIME=true
EDITOR_HEALTH_REQUIRED_CHECKS=repository,history,outbox,schema,realtime
EDITOR_HEALTH_FAIL_ON_DEGRADED=true
EDITOR_HEALTH_LOG_DETAILS=true
```

Core profiles are exactly `compat`, `production`, `collaborative`, `readonly`, and `testing`. The Foundation provider accepts `enterprise` only as an alias and canonicalizes it to `production`; Core does not expose a `strict` profile. Strictness is achieved through production plus explicit security/provider settings.

Configuration categories present in source: collections/database; routes/v2; persistence and transaction fallback; cache; realtime and membership; security/auth/tenancy/rate limits/limits; schema; rendering; revisions; outbox; observability; client; provider lifecycle/readiness/dependency policy.

# 6. Beginner Examples

Examples 1–5 are immediately runnable: [API surface](examples/editor/00-api-surface/README.md), [document creation and normalization](examples/editor/01-document-basics/README.md), and [all Core operations/conflicts](examples/editor/02-operations/README.md). They use deterministic IDs and clocks only in tests, show exact normalized output, and retain stable error codes.

# 7. Intermediate Server Examples

Examples 9–12 use the [memory engine/manager/handle](examples/editor/05-memory-engine/README.md) and [framework providers/profiles/commands](examples/editor/06-framework-provider/README.md). Prefer EditorManager and EditorDocumentHandle for application services; use EditorEngine directly for framework composition, specialized infrastructure, or tests that need lower-level control.

# 8. Rendering and Schema Examples

Example 6 renders HTML, text, Markdown, and JSON in [03-renderers](examples/editor/03-renderers/README.md). Examples 7–8 register a complete `acme.callout` and custom mark in [04-custom-schema](examples/editor/04-custom-schema/README.md). Unknown blocks are preserved by default so a server that lacks a plug-in does not destroy content. Raw HTML remains disabled unless a TrustedEditorHtml boundary is deliberately used.

# 9. Persistence and RawMongo Examples

Examples 13–15 are in [07-rawmongo](examples/editor/07-rawmongo/README.md). Exact repositories: RawMongoEditorRepository, RawMongoEditorHistoryRepository, RawMongoEditorOutboxRepository, and EditorCacheRepository. The enterprise migration creates scoped document, operation identity/replay, revision timeline, and outbox pending/idempotency indexes. Atomic compare-and-swap and operation IDs protect against stale writes and duplicate delivery.

# 10. Framework and Service-Provider Examples

Example 11 resolves `editor`, `editor.manager`, health, diagnostics, metrics, readiness, and helpers from the latest Foundation provider. Registration must be side-effect free; invocation context controls workers/realtime. Configuration fingerprinting compares effective normalized configuration and should retain `EDITOR_CONFIG_DRIFT_POLICY=error` after the immutable-config fix.

# 11. HTTP API Examples

Examples 16–17 are in [08-http-api](examples/editor/08-http-api/README.md). The current automatic route set covers create, health, v2 operations, Core operations, rendering, history, operation/revision listing, restore, get, save, and delete. Mutation examples send ETag/If-Match and map stale writes to HTTP 409. The custom controller example uses EditorController, editorContextFromRequest, request reader, response helpers, and middleware-owned identity.

# 12. Browser and RNV Examples

Examples 18–19 and View/import-map integration are in [09-browser-embed](examples/editor/09-browser-embed/README.md). The page requires no build step. RawEditor owns its shadow canvas and emits `raw-editor:loaded`, `raw-editor:error`, `raw-editor:change`, `raw-editor:saved`, `raw-editor:operation-error`, and `raw-editor:conflict` plus realtime status/change/presence events. Browser correctness requires the included manual matrix; syntax tests do not prove caret, IME, paste, or accessibility behavior.

# 13. Client State, Commands, and Offline Examples

Examples 20–24 are in [10-client-state](examples/editor/10-client-state/README.md) and [11-offline](examples/editor/11-offline/README.md). RawEditorState retains rejected operations for inspection; call `discard()` to remove one. ClientSchema compiles into immutable block/mark maps. OfflineOperationQueue uses `maxOperations`, `maxBytes`, and overflow policy `reject` or `drop-oldest`; reject raises `EDITOR_CLIENT_QUEUE_FULL`.

# 14. WebSocket and RawSocketClient Examples

Examples 25–26 are in [12-realtime](examples/editor/12-realtime/README.md). The native-WebSocket compatibility client is documented separately and is not preferred. RawSocketTransport accepts an existing RawSocketClient and delegates connect/disconnect, request ACKs, authentication, recovery, framing, and backpressure. Backend handlers are registered through the WebSocket route compiler under `/editor`; they never call `server.on()` or create a second listener.

# 15. Collaboration, Presence, and Rebase Examples

Examples 27–28 are in [13-collaboration](examples/editor/13-collaboration/README.md). PresenceService tracks join/update/leave/disconnect with TTL. EditorTransaction supports `block.insert`, `block.remove`, `block.move`, `block.update`, `text.replace`, and `document.meta`. RebaseEngine returns an object containing transformed `operations` and `rebase.dropped`; the source implements deterministic operational rebasing and is not described as a CRDT or full OT system.

# 16. Comments, Revisions, Diff, and Workflow Examples

Examples 29–31 are in [14-comments](examples/editor/14-comments/README.md), [15-revisions](examples/editor/15-revisions/README.md), and [16-workflow](examples/editor/16-workflow/README.md). CommentService supports createThread, reply, resolve/reopen, and list. Core RevisionService/DiffService cover snapshots, comparison, restore, and version progression. EditorialWorkflow states are draft, in_review, changes_requested, approved, published, and archived with explicit allowed transitions.

# 17. Extensions, Blocks, Marks, and Studio Examples

Example 32 compiles an extension in [04-custom-schema](examples/editor/04-custom-schema/README.md). Example 33 and Studio plug-in/panel/command behavior are demonstrated by [enterprise-studio](examples/editor/enterprise-studio/README.md). Studio's registry, palette, inserter, outline, inspector, comments panel, slash controller, autosave, and plug-in host operate outside the RawEditor-owned canvas.

# 18. Security, Auth, Access, and Multi-Tenancy Examples

Examples 36–39 and 44 are in [17-security](examples/editor/17-security/README.md) and [18-tenancy](examples/editor/18-tenancy/README.md). Auth Gate exposes `allows()`/`authorize()`; AccessManager exposes `can(user, ability, subject, context)` and `authorize(...)`. The complete app maps Editor actions to `editor.document.view/create/update/comment/review/publish/restore/export`, fails closed, and scopes every durable query by tenant and workspace.

# 19. Events, Outbox, Metrics, Audit, and Health Examples

Examples 40–41 and 45 are in [19-observability](examples/editor/19-observability/README.md). Metrics snapshots and Prometheus output are process-local observations; audit records are security/operational evidence; events are best effort; outbox rows are durable delivery intent. Readiness may be degraded while liveness remains true. Shutdown closes only resources owned by the layer performing cleanup.

# 20. Console Command Examples

Exact current commands:

```text
editor:doctor {--json}
editor:inspect {id} {--tenant=} {--full}
editor:history {id} {--tenant=} {--limit=50}
editor:restore {id} {version} {--tenant=} {--actor=}
editor:export {id} {--format=json} {--path=} {--tenant=} {--workspace=}
editor:import {path} {--id=} {--tenant=} {--workspace=} {--max-bytes=10485760}
editor:migrate-schema {--tenant=} {--workspace=} {--limit=1000} {--dry-run}
editor:compact {id} {--keep=250} {--tenant=} {--workspace=} {--dry-run}
editor:prune {id} {--days=365} {--tenant=} {--workspace=} {--operations} {--revisions} {--dry-run}
make:editor-block {name} {--client} {--test}
make:editor-mark {name}
make:editor-policy {name=EditorPolicy}
```

The catalog and metadata checks are in [06-framework-provider](examples/editor/06-framework-provider/README.md). Finite commands must run under console invocation policy and must not start transports, watchers, realtime, or outbox workers.

# 21. Testing Examples

Example 43 is in [20-testing](examples/editor/20-testing/README.md). The suite uses MemoryEditorRepository, MemoryEditorHistoryRepository, MemoryEditorOutboxRepository, FakeClock, DeterministicEditorIdGenerator, FakeEditorTransport, EditorFactory/test harness, and Editor assertions. Tests cover creation, conflicts, rendering safety, RawMongo contracts, HTTP ETags, ACK delegation, offline replay, comments, workflow, tenant isolation, and cleanup.

# 22. Complete Article Editor Application

[Article Editor](examples/editor/article-editor/README.md) contains every requested controller, model, provider, config, migration, RNV view, browser asset, route, and test. It creates and edits article documents, autosaves, uses RawMongo through EditorEngine, exposes revisions/conflicts, registers `article.callout`, and renders published HTML without the browser runtime.

# 23. Complete Enterprise Collaborative Studio

[Enterprise Collaborative Documentation Studio](examples/editor/enterprise-studio/README.md) includes tenant AsyncLocalStorage, RawMongo Enterprise adapters, CAS/rebase transactions, RawMongo comments, Access authorization, compiler-owned WebSocket routes, RawSocketClient frontend routing, durable offline adapter, presence/cursors, comments, workflow, outbox, Redis fanout, Studio RNV/assets, health, structured errors, and idempotent teardown. It is source-accurate but requires deployment validation with real services and browsers.

# 24. Production Deployment Guide

| Concern | Development | Production | Verification |
|---|---|---|---|
| Environment | testing/collaborative profile allowed | production, fail-fast, strict config | `editor:provider:config`, env audit |
| RawMongo | memory or local | replica set/transaction-capable topology as required | ping, migrations, index inspection, CAS test |
| Redis | optional single node | authenticated/TLS as applicable, fanout channels/streams | publish/subscribe and reconnect test |
| Auth/Access | test users | deny-by-default abilities and policies | HTTP + WS unauthorized tests |
| WebSocket | local origin | explicit allowed origins, TLS, proxy policy | browser connection/ACK/recovery test |
| Payloads | small fixtures | configured document/block/operation limits | 413/validation tests |
| Rate limits | relaxed | actor/document/HTTP/WS limits | retry-after and metrics |
| HTML/CSP | escaped | raw HTML off, trusted boundary, strict CSP | security scan and renderer test |
| Outbox | inline/test worker | explicit worker ownership and lag alerts | pending/dead counts, retry drill |
| Multi-node | one process | Redis fanout and stable node IDs | two-node convergence/presence test |
| Health | local logs | startup/readiness/liveness endpoints | orchestrator probes |
| Backups | optional | document/history/outbox backup and restore drill | scheduled restore test |
| Retention | unlimited fixtures | revision/audit retention policy | prune dry-run and sampled restore |
| Schema | current fixtures | versioned migrations and compatibility adapters | old-document readability suite |
| Shutdown | test close | bounded SIGTERM drain | repeated shutdown and in-flight operation test |

Deployment sequence: validate secrets and origins; run migrations; verify indexes; verify RawMongo/Redis/Auth/Access; start one outbox ownership topology; deploy server; probe health; run HTTP/WS smoke tests; run browser IME/selection/offline/reconnect/accessibility matrix; observe metrics/outbox; validate backup/restore; then promote. Rollback must preserve forward-readable documents and should not drop enterprise indexes or history during emergency application rollback.

# 25. API-to-Example Index

| Example | Capability | Location |
|---|---|---|
| 1 | Public API Surface | [`examples/editor/00-api-surface`](examples/editor/00-api-surface/README.md) |
| 2–3 | Document Creation and Normalization | [`examples/editor/01-document-basics`](examples/editor/01-document-basics/README.md) |
| 4–5 | Operations and Conflict Detection | [`examples/editor/02-operations`](examples/editor/02-operations/README.md) |
| 6 | HTML, Text, Markdown, and JSON Rendering | [`examples/editor/03-renderers`](examples/editor/03-renderers/README.md) |
| 7–8, 32 | Custom Blocks, Marks, and Enterprise Extensions | [`examples/editor/04-custom-schema`](examples/editor/04-custom-schema/README.md) |
| 9–10 | Standalone Engine, Manager, and Document Handle | [`examples/editor/05-memory-engine`](examples/editor/05-memory-engine/README.md) |
| 11–12, 42 | Framework Provider, Profiles, and Console Catalog | [`examples/editor/06-framework-provider`](examples/editor/06-framework-provider/README.md) |
| 13–15 | RawMongo Persistence, Migrations, Cache, and Outbox | [`examples/editor/07-rawmongo`](examples/editor/07-rawmongo/README.md) |
| 16–17 | Automatic Routes and Custom HTTP Controller | [`examples/editor/08-http-api`](examples/editor/08-http-api/README.md) |
| 18–19, 35 | Minimal Browser Embed, Programmatic RawEditor, View, and Import Maps | [`examples/editor/09-browser-embed`](examples/editor/09-browser-embed/README.md) |
| 20–23 | Client State, Operation Helpers, Command Chain, and ClientSchema | [`examples/editor/10-client-state`](examples/editor/10-client-state/README.md) |
| 24 | Durable Offline Operation Queue | [`examples/editor/11-offline`](examples/editor/11-offline/README.md) |
| 25–26 | Compatibility WebSocket and Preferred RawSocket Transport | [`examples/editor/12-realtime`](examples/editor/12-realtime/README.md) |
| 27–28 | Presence, Remote Cursors, Transactions, and Deterministic Rebase | [`examples/editor/13-collaboration`](examples/editor/13-collaboration/README.md) |
| 29 | Comments | [`examples/editor/14-comments`](examples/editor/14-comments/README.md) |
| 30 | Revisions, Diff, and Restore | [`examples/editor/15-revisions`](examples/editor/15-revisions/README.md) |
| 31 | Editorial Workflow | [`examples/editor/16-workflow`](examples/editor/16-workflow/README.md) |
| 36, 38–39, 44 | Auth, Access, Security, Rate Limits, and Error Mapping | [`examples/editor/17-security`](examples/editor/17-security/README.md) |
| 37 | Tenant and Workspace Isolation | [`examples/editor/18-tenancy`](examples/editor/18-tenancy/README.md) |
| 40–41, 45 | Metrics, Audit, Health, Events, and Graceful Shutdown | [`examples/editor/19-observability`](examples/editor/19-observability/README.md) |
| 43 | Testing Utilities and Contracts | [`examples/editor/20-testing`](examples/editor/20-testing/README.md) |
| Application A | Complete Application A — Article Editor | [`examples/editor/article-editor`](examples/editor/article-editor/README.md) |
| Application B | Complete Application B — Enterprise Collaborative Documentation Studio | [`examples/editor/enterprise-studio`](examples/editor/enterprise-studio/README.md) |

See [`examples/editor/README.md`](examples/editor/README.md) for the reusable suite index.

# 26. Validation Status and Known Environment Requirements

The generated `VALIDATION.json` distinguishes source verification, executed Node tests, syntax/package checks, and deployment-only gates. The handcrafted examples and both complete-application contract tests passed in the isolated validation workspace. The current concatenated source baseline reports 35 passing and 3 failures tied to absent installer/type fixture artifacts and the expected Foundation-owned RawMongo bridge; those are recorded rather than hidden.

Not claimed as browser-passed: caret/selection, IME, paste, drag/drop, mobile layout, WCAG screen-reader behavior, offline browser persistence, real reconnect, duplicate listener behavior after navigation, or multi-node convergence. Not claimed as infrastructure-passed: real RawMongo transactions/indexes, Redis fanout, TLS/origin/proxy behavior, or production outbox leases. Those require the supplied deployment matrix.

# 27. Final Usage Checklist

- Confirm the active package exports and apply the additive Enterprise/Studio export patch only with matching consumer tests.
- Keep Core, Client, Enterprise, Studio, and transport ownership boundaries intact.
- Run all server-side tests and source checks.
- Run migrations and verify every scoped/idempotency/pending index.
- Keep `EDITOR_CONFIG_DRIFT_POLICY=error` and use the corrected effective-config comparison.
- Require authentication, authorization, membership, and tenant/workspace context before mutation.
- Use RawSocketClient as the sole physical WebSocket owner.
- Keep raw HTML/data images disabled unless an explicit trusted policy permits them.
- Assign outbox worker and Redis fanout ownership deliberately.
- Validate browser IME, selection, paste, keyboard, mobile, accessibility, offline, reconnect, and navigation cleanup.
- Validate readiness/liveness, metrics, audit, backups, restore, retention, schema migration, and rollback in staging.
- Close Studio, Editor client, transport, fanout, workers, repositories, and providers in reverse ownership order.
