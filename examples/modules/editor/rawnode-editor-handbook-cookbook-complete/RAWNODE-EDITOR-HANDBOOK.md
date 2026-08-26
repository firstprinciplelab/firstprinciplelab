# RawNode Editor Handbook and Cookbook

Source-audited against the latest files supplied on **July 31, 2026**. This handbook is paired with 45 progressive examples and two complete applications under [`examples/editor/`](examples/editor/README.md).

## 1. Source Audit and Canonical API Map

The canonical surface is determined by the active root package exports/imports, active barrels, current Foundation provider, browser import map, route registration, and tests—not by filenames alone.

| Surface | Classification | Guidance |
|---|---|---|
| `rawnode/editor` | Preferred public API | Core, repositories, HTTP, security, observability, commands, and compatibility exports. |
| `#editor` | Framework alias | Use inside the RawNode application when framework aliases are preferred. |
| `rawnode/editor/client` | Preferred public API | Advanced embeddable browser client. |
| `#editor-client` | Browser import-map API | Application alias created by View/import-map configuration; not a Node package import. |
| `rawnode/editor/testing` | Preferred public API | Official deterministic memory/fake utilities. |
| `Core EditorRealtimeClient` | Compatibility API | Constructs native WebSocket; prefer RawSocket transport in Enterprise applications. |
| `src/editor/enterprise/*` | Internal API / Application extension | Source exists but current root package does not expose rawnode/editor/enterprise. |
| `resources/assets/js/editor/studio/*` | Browser import-map API / Application extension | Expose through the Studio provider/import map; not a root Node package export. |
| `pre-editor-enterprise and copied/OLD files` | Inactive or pre-upgrade copy | Never use as canonical documentation authority. |

The current root package publishes Core, Client, Testing, and Config. Enterprise and Studio implementation files exist, but the current root package does **not** publish `rawnode/editor/enterprise` or `rawnode/editor/studio`. This guide therefore treats server Enterprise/Studio as an **application-local extension surface**, never as an invented public import.

The downloadable cookbook is intentionally self-contained: its local package manifest adds convenience exports for the embedded Enterprise, Transport, and Studio snapshots so the examples and tests can execute by package name. That local packaging does not change the audited upstream export status.

### Sixty-second runnable example

**File**: `examples/editor/05-memory-engine/src/standalone-engine.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
import { createEditorTestHarness } from 'rawnode/editor/testing';
import { pathToFileURL } from 'node:url';

export async function runStandaloneEngine() {
  const harness = createEditorTestHarness({ seed: 'standalone-engine' });
  try {
    const created = await harness.create({
      id: 'standalone-document',
      title: 'Standalone Editor',
      text: 'Created entirely in memory.',
    });

    const committed = await harness.apply(created.id, harness.operation('set_title', {
      id: 'standalone-title-operation',
      baseVersion: created.version,
      title: 'Standalone Editor — saved',
    }));

    const loaded = await harness.engine.get(created.id, {
      context: harness.context(),
      create: false,
    });
    // Active-source compatibility note: EditorEngine assigns the legacy public
    // field `history`, which shadows the prototype history() method. Read the
    // public history repository until that collision is removed in Core.
    const history = await harness.engine.historyRepository.listOperations(created.id, {
      context: harness.context(),
      limit: 100,
    });
    const html = await harness.engine.renderHtml(created.id, harness.context());
    const health = await harness.engine.health();

    return {
      createdVersion: created.version,
      committedVersion: committed.document.version,
      loadedTitle: loaded.title,
      operationCount: history.length,
      html,
      health,
    };
  } finally {
    await harness.close();
  }
}

export async function run() {
  const result = await runStandaloneEngine();
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run();
}
```

Run from the handbook package root:

```bash
node examples/editor/05-memory-engine/src/standalone-engine.mjs
```

Expected: a document is created in the official memory repository, an operation is committed, HTML is rendered, health/metrics are printed, and the harness closes in `finally`.

### Verified API matrix

| Symbol or feature | Canonical source file | Public import | Runtime | Prerequisites | Stability |
|---|---|---|---|---|---|
| `EditorEngine` | `src/editor/src/editor/core/EditorEngine.js` | import { EditorEngine } from 'rawnode/editor' | Server | Schema + repositories; optional history/outbox/security | Preferred public API |
| `EditorSchema` | `src/editor/src/editor/core/Schema.js` | import { EditorSchema } from 'rawnode/editor' | Server | None | Preferred public API |
| `createDefaultEditorSchema` | `src/editor/src/editor/core/Schema.js` | import { createDefaultEditorSchema } from 'rawnode/editor' | Server | None | Preferred public API |
| `createEditorDocument` | `src/editor/src/editor/core/Document.js` | import { createEditorDocument } from 'rawnode/editor' | Server or tests | EditorSchema | Preferred public API |
| `normalizeEditorDocument` | `src/editor/src/editor/core/Document.js` | import { normalizeEditorDocument } from 'rawnode/editor' | Server or migration | EditorSchema | Preferred public API |
| `applyEditorOperation` | `src/editor/src/editor/core/Operation.js` | import { applyEditorOperation } from 'rawnode/editor' | Server or tests | Document + schema | Preferred public API |
| `applyEditorOperationDetailed` | `src/editor/src/editor/core/Operation.js` | import { applyEditorOperationDetailed } from 'rawnode/editor' | Server or tests | Document + schema | Preferred public API |
| `EditorManager` | `src/editor/src/editor/application/EditorManager.js` | import { EditorManager } from 'rawnode/editor' | Server | EditorEngine | Preferred public API |
| `EditorDocumentHandle` | `src/editor/src/editor/application/EditorManager.js` | import { EditorDocumentHandle } from 'rawnode/editor' | Server | EditorManager + context | Preferred public API |
| `EditorRepository` | `src/editor/src/editor/storage/EditorRepository.js` | import { EditorRepository } from 'rawnode/editor' | Server | Concrete adapter | Preferred public contract |
| `RawMongoEditorRepository` | `src/editor/src/editor/storage/RawMongoEditorRepository.js` | import { RawMongoEditorRepository } from 'rawnode/editor' | Server | Configured RawMongo runtime | Preferred production adapter |
| `EditorHistoryRepository` | `src/editor/src/editor/storage/EditorHistoryRepository.js` | import { EditorHistoryRepository } from 'rawnode/editor' | Server | Concrete adapter | Preferred public contract |
| `RawMongoEditorHistoryRepository` | `src/editor/src/editor/storage/RawMongoEditorHistoryRepository.js` | import { RawMongoEditorHistoryRepository } from 'rawnode/editor' | Server | Configured RawMongo runtime | Preferred production adapter |
| `EditorOutboxRepository` | `src/editor/src/editor/storage/EditorOutboxRepository.js` | import { EditorOutboxRepository } from 'rawnode/editor' | Server | Concrete adapter | Preferred public contract |
| `RawMongoEditorOutboxRepository` | `src/editor/src/editor/storage/RawMongoEditorOutboxRepository.js` | import { RawMongoEditorOutboxRepository } from 'rawnode/editor' | Server | Configured RawMongo runtime | Preferred production adapter |
| `EditorCacheRepository` | `src/editor/src/editor/storage/EditorCacheRepository.js` | import { EditorCacheRepository } from 'rawnode/editor' | Server | Cache client contract | Preferred public API |
| `EditorUnitOfWork` | `src/editor/src/editor/application/EditorUnitOfWork.js` | import { EditorUnitOfWork } from 'rawnode/editor' | Server | Repository/history/outbox/schema/config | Preferred public API |
| `EditorOutboxWorker` | `src/editor/src/editor/application/EditorOutboxWorker.js` | import { EditorOutboxWorker } from 'rawnode/editor' | Server worker | Outbox + Events | Preferred public API |
| `EditorProtocol` | `src/editor/src/editor/protocol/EditorProtocol.js` | import { EditorProtocol } from 'rawnode/editor' | Server | Protocol versions 1 and 2 | Preferred Core protocol |
| `RevisionService` | `src/editor/src/editor/history/RevisionService.js` | import { RevisionService } from 'rawnode/editor' | Server | History repository | Preferred public API |
| `DiffService` | `src/editor/src/editor/history/DiffService.js` | import { DiffService } from 'rawnode/editor' | Server | None | Preferred public API |
| `HtmlRenderer` | `src/editor/src/editor/renderers/HtmlRenderer.js` | import { HtmlRenderer } from 'rawnode/editor' | Server | Schema + security policy | Preferred public API |
| `PlainTextRenderer` | `src/editor/src/editor/renderers/PlainTextRenderer.js` | import { PlainTextRenderer } from 'rawnode/editor' | Server | Schema | Preferred public API |
| `MarkdownRenderer` | `src/editor/src/editor/renderers/MarkdownRenderer.js` | import { MarkdownRenderer } from 'rawnode/editor' | Server | Schema + security policy | Preferred public API |
| `JsonRenderer` | `src/editor/src/editor/renderers/JsonRenderer.js` | import { JsonRenderer } from 'rawnode/editor' | Server | Schema | Preferred public API |
| `EditorSecurityPolicy` | `src/editor/src/editor/security/EditorSecurityPolicy.js` | import { EditorSecurityPolicy } from 'rawnode/editor' | Server | Security configuration | Preferred public API |
| `TrustedEditorHtml` | `src/editor/src/editor/security/EditorSecurityPolicy.js` | import { TrustedEditorHtml } from 'rawnode/editor' | Server | Explicit trusted content authority | Restricted public capability |
| `EditorAuthorizer` | `src/editor/src/editor/security/EditorAuthorizer.js` | import { EditorAuthorizer } from 'rawnode/editor' | Server | Application policy/Auth/Access | Preferred public API |
| `EditorRateLimiter` | `src/editor/src/editor/security/EditorRateLimiter.js` | import { EditorRateLimiter } from 'rawnode/editor' | Server | Optional shared store adapter | Preferred public API |
| `EditorMetrics` | `src/editor/src/editor/observability/EditorMetrics.js` | import { EditorMetrics } from 'rawnode/editor' | Server | None | Preferred public API |
| `EditorAudit` | `src/editor/src/editor/observability/EditorAudit.js` | import { EditorAudit } from 'rawnode/editor' | Server | Optional sink/Events | Preferred public API |
| `EditorHealth` | `src/editor/src/editor/observability/EditorHealth.js` | import { EditorHealth } from 'rawnode/editor' | Server | Services to probe | Preferred public API |
| `EditorRealtimeBridge` | `src/editor/src/editor/realtime/EditorRealtimeBridge.js` | import { EditorRealtimeBridge } from 'rawnode/editor' | Server | Existing WebSocket server | Preferred Core realtime bridge |
| `ConnectionRegistry` | `src/editor/src/editor/realtime/ConnectionRegistry.js` | import { ConnectionRegistry } from 'rawnode/editor' | Server | None | Preferred public API |
| `EditorController` | `src/editor/src/editor/http/EditorController.js` | import { EditorController } from 'rawnode/editor' | Server HTTP | EditorEngine and request context | Preferred public API |
| `registerEditorRoutes` | `src/editor/src/editor/http/routes.js` | import { registerEditorRoutes } from 'rawnode/editor' | Server HTTP | RawNode router + Editor services | Preferred public API |
| `EditorServiceProvider` | `src/editor/src/editor/EditorServiceProvider.js` | import { EditorServiceProvider } from 'rawnode/editor' | Server framework | RawNode container | Module provider; Foundation provider preferred in full framework |
| `RawEditor` | `src/editor/resources/assets/js/editor/RawEditor.js` | import { RawEditor } from 'rawnode/editor/client' | Browser | DOM + HTTP Editor API | Preferred public Client API |
| `RawEditorState` | `src/editor/resources/assets/js/editor/RawEditorState.js` | import { RawEditorState } from 'rawnode/editor/client' | Browser or Node-compatible tests | None | Preferred public Client API |
| `EditorRealtimeClient (compatibility)` | `src/editor/resources/assets/js/editor/EditorRealtimeClient.js` | import { EditorRealtimeClient } from 'rawnode/editor/client' | Browser | Native WebSocket endpoint | Compatibility API for direct sockets |
| `OfflineOperationQueue` | `src/editor/resources/assets/js/editor/transport/OfflineOperationQueue.js` | import { OfflineOperationQueue } from 'rawnode/editor/client' | Browser or Node-compatible tests | Storage adapter for durability | Preferred public Client API |
| `ClientSchema` | `src/editor/resources/assets/js/editor/schema/ClientSchema.js` | import { ClientSchema } from 'rawnode/editor/client' | Browser or Node-compatible tests | None | Preferred public Client API |
| `EditorCommandChain` | `src/editor/resources/assets/js/editor/RawEditor.js` | import { EditorCommandChain } from 'rawnode/editor/client' | Browser or Node-compatible tests | RawEditor-compatible object | Preferred public Client API |
| `EditorCodePreview` | `src/editor/resources/assets/js/editor/components/EditorCodePreview.js` | import { EditorCodePreview } from 'rawnode/editor/client' | Browser | DOM | Preferred public Client API |
| `KeyedRenderer` | `src/editor/resources/assets/js/editor/rendering/KeyedRenderer.js` | No public root export | Browser | RawEditor internal use | Internal Client API; do not import in applications |
| `MemoryEditorRepository` | `src/editor/src/editor/testing/MemoryEditorRepository.js` | import { MemoryEditorRepository } from 'rawnode/editor/testing' | Node tests | None | Preferred Testing API |
| `MemoryEditorHistoryRepository` | `src/editor/src/editor/testing/MemoryEditorHistoryRepository.js` | import { MemoryEditorHistoryRepository } from 'rawnode/editor/testing' | Node tests | None | Preferred Testing API |
| `MemoryEditorOutboxRepository` | `src/editor/src/editor/testing/MemoryEditorOutboxRepository.js` | import { MemoryEditorOutboxRepository } from 'rawnode/editor/testing' | Node tests | None | Preferred Testing API |
| `FakeClock` | `src/editor/src/editor/testing/FakeClock.js` | import { FakeClock } from 'rawnode/editor/testing' | Node tests | None | Preferred Testing API |
| `DeterministicEditorIdGenerator` | `src/editor/src/editor/testing/DeterministicEditorIdGenerator.js` | import { DeterministicEditorIdGenerator } from 'rawnode/editor/testing' | Node tests | None | Preferred Testing API |
| `FakeEditorTransport` | `src/editor/src/editor/testing/FakeEditorTransport.js` | import { FakeEditorTransport } from 'rawnode/editor/testing' | Node tests | None | Preferred Testing API |
| `EditorFactory` | `src/editor/src/editor/testing/EditorFactory.js` | import { EditorFactory } from 'rawnode/editor/testing' | Node tests | None | Preferred Testing API |
| `createEditorTestHarness` | `src/editor/src/editor/testing/EditorFactory.js` | import { createEditorTestHarness } from 'rawnode/editor/testing' | Node tests | None | Preferred Testing API |
| `EditorAssertions` | `src/editor/src/editor/testing/EditorAssertions.js` | import { EditorAssertions } from 'rawnode/editor/testing' | Node tests | None | Preferred Testing API |
| `EditorKernel` | `src/editor/enterprise/EditorKernel.js` | No current root package export; use application-local source only | Server | Explicit application integration | Internal API / Application extension |
| `DocumentTree` | `src/editor/enterprise/model/DocumentTree.js` | No current root package export; use application-local source only | Server | Explicit application integration | Internal API / Application extension |
| `EditorTransaction` | `src/editor/enterprise/model/EditorTransaction.js` | No current root package export; use application-local source only | Server/Client transaction model | Explicit application integration | Internal API / Application extension |
| `RebaseEngine` | `src/editor/enterprise/collaboration/RebaseEngine.js` | No current root package export; use application-local source only | Server | Explicit application integration | Internal API / Application extension |
| `CommentService` | `src/editor/enterprise/collaboration/CommentService.js` | No current root package export; use application-local source only | Server | Explicit application integration | Internal API / Application extension |
| `EditorialWorkflow` | `src/editor/enterprise/workflow/EditorialWorkflow.js` | No current root package export; use application-local source only | Server | Explicit application integration | Internal API / Application extension |
| `ExtensionRegistry` | `src/editor/enterprise/extensions/ExtensionRegistry.js` | No current root package export; use application-local source only | Server | Explicit application integration | Internal API / Application extension |
| `PresenceService` | `src/editor/enterprise/realtime/PresenceService.js` | No current root package export; use application-local source only | Server | Explicit application integration | Internal API / Application extension |
| `EditorRealtimeGateway` | `src/editor/enterprise/realtime/EditorRealtimeGateway.js` | No current root package export; use application-local source only | Server | Explicit application integration | Internal API / Application extension |
| `registerEditorRealtimeRoutes` | `src/editor/enterprise/realtime/registerEditorRealtimeRoutes.js` | No current root package export; use application-local source only | Server | Explicit application integration | Internal API / Application extension |
| `EditorTelemetry` | `src/editor/enterprise/observability/EditorTelemetry.js` | No current root package export; use application-local source only | Server | Explicit application integration | Internal API / Application extension |
| `EditorStudioServiceProvider` | `src/editor/enterprise/providers/EditorStudioServiceProvider.js` | No current root package export; use application-local source only | Server framework | Explicit application integration | Internal API / Application extension |
| `RawSocketTransport` | `resources/assets/js/editor/enterprise/RawSocketTransport.js` | Dynamic browser alias only after Studio provider/import-map integration | Browser | Studio assets + import map | Browser import-map API / Application extension |
| `Enterprise EditorRealtimeClient` | `resources/assets/js/editor/enterprise/EditorRealtimeClient.js` | Dynamic browser alias only after Studio provider/import-map integration | Browser | Studio assets + import map | Browser import-map API / Application extension |
| `EditorStudioApplication` | `resources/assets/js/editor/studio/EditorStudioApplication.js` | Dynamic browser alias only after Studio provider/import-map integration | Browser | Studio assets + import map | Browser import-map API / Application extension |
| `RawEditorStudioElement` | `resources/assets/js/editor/studio/RawEditorStudioElement.js` | Dynamic browser alias only after Studio provider/import-map integration | Browser | Studio assets + import map | Browser import-map API / Application extension |
| `StudioCommandRegistry` | `resources/assets/js/editor/studio/CommandRegistry.js` | Dynamic browser alias only after Studio provider/import-map integration | Browser | Studio assets + import map | Browser import-map API / Application extension |
| `EditorPluginHost` | `resources/assets/js/editor/studio/EditorPluginHost.js` | Dynamic browser alias only after Studio provider/import-map integration | Browser | Studio assets + import map | Browser import-map API / Application extension |

Machine-readable copies: [`API-MATRIX.json`](API-MATRIX.json) and [`API-MATRIX.csv`](API-MATRIX.csv).

## 2. Core, Client, Enterprise, and Studio Boundaries

| Layer | Owns | Does not own | Preferred entry |
|---|---|---|---|
| Core | Schema, document, operations, repositories, rendering, history, protocol, security, health | Browser DOM, caret, Studio panels | `rawnode/editor` or `#editor` in-app |
| Client | Editable canvas, selection, optimistic state, commands, offline queue | Server identity, authorization, canonical version | `rawnode/editor/client` or a verified browser import-map alias |
| Enterprise | Nested transactions, rebase, comments, workflow, extensions, protocol v3, enterprise realtime adapters | Physical server/listener ownership | Application-local source in this release |
| Studio | First-party shell, panels, palette, outline, comments/revisions/workflow UI | Character/text-node reactive ownership | Studio assets exposed by View/import map |

Canonical ownership:

| Concern | Owner |
|---|---|
| Persisted document/version | EditorEngine + repository/RawMongo |
| Local optimistic document | RawEditorState |
| Editable DOM | RawEditor and keyed renderer |
| Caret/selection | Editor client selection subsystem |
| Studio shell/panels | RawNode Reactive components/store |
| Physical realtime socket | Existing RawSocketClient |
| Presence/cursors | Collaboration client/service |
| Initial HTML | RawNode View `.rnv` |
| Browser module resolution | ImportMapManager |
| Published output | Server renderers |

Preferred-versus-compatibility guidance:

| Use case | Preferred API | Compatibility API | Reason |
|---|---|---|---|
| Direct work | `EditorManager`/handle for scoped fluent work; `EditorEngine` for infrastructure | Direct repository mutation | Manager/engine preserve context, validation, history, outbox, and CAS |
| Protocol | Core v1/v2 for current Core HTTP/realtime; Enterprise v3 only in Enterprise gateway | Ad-hoc envelopes | Versioned contracts and compatibility boundaries |
| Realtime | Existing RawSocketClient + RawSocketTransport | Client `EditorRealtimeClient` native WebSocket | One connection owner, central reconnect/ACK/backpressure |
| Browser editor | Advanced public `<raw-editor>` | Older copied/browser barrel | Verified package export and richer client facilities |
| Studio | Studio provider + View/import map + editor adapter | Direct hand-wired panel DOM | Explicit ownership and lifecycle |
| Persistence | RawMongo repositories | Memory repositories | Durability, multi-process correctness, indexes |
| Side effects | Outbox + worker | Best-effort immediate events | Crash-safe delivery and idempotency |
| Browser import | Import-map alias | Hardcoded internal asset path | Stable application boundary and preload control |

## 3. Installation and Runtime Prerequisites

No npm dependency is added. The suite is designed to live inside the RawNode repository, where package self-reference resolves `rawnode/editor`.

```text
Node.js              Modern ESM runtime
RawNode Core          Required for framework examples
RawNode View          Required for RNV/browser pages
RawNode HTTP/Routes   Required for APIs
RawNode WebSocket     Required for realtime
RawSocketClient       Preferred browser transport
RawMongo              Required for durable production state
RawNode Events        Required for events/outbox delivery
RawNode Cache/Redis   Optional by policy; used for cache/fanout/shared limits
RawNode Auth/Access   Required by fail-closed enterprise profile
```

Run all Node and contract checks:

```bash
node tools/validate-examples.mjs
```

Real browser, Mongo, Redis, and network checks remain explicit deployment steps.

## 4. Verified Imports and Package Exports

Preferred public imports:

```js
import {
  EditorEngine,
  EditorManager,
  createDefaultEditorSchema,
  createEditorDocument,
  applyEditorOperationDetailed,
} from 'rawnode/editor';

import {
  RawEditor,
  RawEditorState,
  OfflineOperationQueue,
  ClientSchema,
  EditorCommandChain,
} from 'rawnode/editor/client';

import {
  MemoryEditorRepository,
  MemoryEditorHistoryRepository,
  MemoryEditorOutboxRepository,
  createEditorTestHarness,
} from 'rawnode/editor/testing';

import editorConfig from 'rawnode/editor/config';
```

Inside a RawNode server application, `#editor` is the canonical framework alias. Browser aliases are import-map entries, not Node imports. The example alias `#editor-client` maps to `/assets/js/editor/index.js` only after the application declares it.

Do not write:

```js
import { EditorKernel } from 'rawnode/editor/enterprise';
```

That export does not exist in the supplied root package. The Enterprise examples import their bundled application-local source explicitly.

## 5. Configuration Reference by Example

The Foundation production contract is demonstrated in [Examples 11–12](examples/editor/06-framework-provider/README.md), durable configuration in [Examples 13–15](examples/editor/07-rawmongo/README.md), browser aliases in [Examples 18 and 35](examples/editor/09-browser-embed/README.md), and the complete profiles in both applications.

| Category | Representative current keys | Purpose |
|---|---|---|
| Enable/profile | `EDITOR_ENABLED`, `EDITOR_PROFILE`, `EDITOR_STRICT_CONFIG` | Lifecycle and Core profile |
| Startup | `EDITOR_FAIL_FAST`, `EDITOR_EAGER_ENGINE`, `EDITOR_BOOT_TIMEOUT_MS` | Bound startup and fail-fast policy |
| Drift | `EDITOR_CONFIG_DRIFT_POLICY` | Detect effective configuration change |
| Dependencies | `EDITOR_REQUIRE_MONGO/EVENTS/ROUTER/REALTIME_SERVER/CACHE/AUTHORIZATION_INTEGRATION` | Enterprise readiness contract |
| Persistence | `EDITOR_ATOMIC`, `EDITOR_TRANSACTION_FALLBACK` | Transaction/CAS behavior |
| History | `EDITOR_REVISIONS`, `EDITOR_INTEGRITY_CHAIN` | Revision durability/integrity |
| Outbox | `EDITOR_OUTBOX`, `EDITOR_OUTBOX_WORKER`, `EDITOR_REQUIRE_OUTBOX_WORKER` | Durable event delivery |
| Security | `EDITOR_REQUIRE_AUTH`, `EDITOR_AUTHORIZATION_DEFAULT`, `EDITOR_ALLOW_RAW_HTML`, `EDITOR_DATA_IMAGES` | Fail-closed access/content policy |
| Tenancy | `EDITOR_TENANCY`, `EDITOR_TENANCY_REQUIRED` | Required scope contract |
| Enterprise client | `EDITOR_ACK_TIMEOUT`, `EDITOR_MAX_PENDING`, `EDITOR_PRESENCE_TTL` | ACK/queue/presence bounds |
| Studio | `EDITOR_STUDIO_PATH`, `EDITOR_REALTIME_NAMESPACE` | Application routes/namespace |
| Observability | `EDITOR_METRICS_ENABLED`, `EDITOR_EVENTS_ENABLED` | Metrics/events |

Core supports `compat`, `production`, `collaborative`, `readonly`, and `testing`. `enterprise` is a Foundation compatibility alias for `production`; Core has no `strict` profile in the supplied source.

The complete non-secret environment payload is in [`examples/editor/06-framework-provider/.env.example`](examples/editor/06-framework-provider/.env.example).

## 6. Beginner Examples

### Example 01 — Inspecting the Public API

- **Layer:** Core, Client, Testing, Config
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/00-api-surface/src/inspect-api.mjs`](examples/editor/00-api-surface/src/inspect-api.mjs)
- **Test:** [`examples/editor/00-api-surface/tests/inspect-api.test.mjs`](examples/editor/00-api-surface/tests/inspect-api.test.mjs)
- **Expected:** JSON reports non-zero export counts, no missing required symbols, the active collection, and the absence of a public Enterprise export.
- **Why:** The public Core, Client, Testing, and Config exports were imported and asserted in Node.
- **Complete files and runbook:** [`examples/editor/00-api-surface/README.md`](examples/editor/00-api-surface/README.md)

### Example 02 — Creating a Document

- **Layer:** Core
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/01-document-basics/src/create-document.mjs`](examples/editor/01-document-basics/src/create-document.mjs)
- **Test:** [`examples/editor/01-document-basics/tests/create-document.test.mjs`](examples/editor/01-document-basics/tests/create-document.test.mjs)
- **Expected:** A normalized version-0 document with five block types, tenant/workspace scope, stable IDs, and ISO timestamps.
- **Why:** Document creation and deterministic identity assertions passed.
- **Complete files and runbook:** [`examples/editor/01-document-basics/README.md`](examples/editor/01-document-basics/README.md)

### Example 03 — Normalizing Existing Data

- **Layer:** Core
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/01-document-basics/src/normalize-existing.mjs`](examples/editor/01-document-basics/src/normalize-existing.mjs)
- **Test:** [`examples/editor/01-document-basics/tests/normalize-existing.test.mjs`](examples/editor/01-document-basics/tests/normalize-existing.test.mjs)
- **Expected:** JSON shows normalized valid data, generated IDs, clamped/defaulted fields, preserved unknown blocks, and migrated legacy field names.
- **Why:** Valid, missing-ID, unknown-block, and legacy-field shapes were normalized and asserted.
- **Complete files and runbook:** [`examples/editor/01-document-basics/README.md`](examples/editor/01-document-basics/README.md)

### Example 04 — Applying Operations

- **Layer:** Core
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/02-operations/src/all-core-operations.mjs`](examples/editor/02-operations/src/all-core-operations.mjs)
- **Test:** [`examples/editor/02-operations/tests/all-core-operations.test.mjs`](examples/editor/02-operations/tests/all-core-operations.test.mjs)
- **Expected:** The final document is the replacement document and the operation log shows monotonically increasing versions plus inverse operations.
- **Why:** Every operation currently listed in VALID_EDITOR_OPERATIONS is exercised by the example and assertions passed.
- **Complete files and runbook:** [`examples/editor/02-operations/README.md`](examples/editor/02-operations/README.md)

### Example 05 — Conflict Detection

- **Layer:** Core
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/02-operations/src/conflict-detection.mjs`](examples/editor/02-operations/src/conflict-detection.mjs)
- **Test:** [`examples/editor/02-operations/tests/conflict-detection.test.mjs`](examples/editor/02-operations/tests/conflict-detection.test.mjs)
- **Expected:** JSON contains EDITOR_CONFLICT with clientVersion/serverVersion details and retryable=true.
- **Why:** A stale baseVersion produced the current EditorConflictError contract.
- **Complete files and runbook:** [`examples/editor/02-operations/README.md`](examples/editor/02-operations/README.md)


## 7. Intermediate Server Examples

### Example 09 — In-Memory Standalone Editor

- **Layer:** Core + Testing
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/05-memory-engine/src/standalone-engine.mjs`](examples/editor/05-memory-engine/src/standalone-engine.mjs)
- **Test:** [`examples/editor/05-memory-engine/tests/standalone-engine.test.mjs`](examples/editor/05-memory-engine/tests/standalone-engine.test.mjs)
- **Expected:** JSON reports a committed title update, HTML output, health, and metrics; all resources close.
- **Why:** Create, apply, get, render, and close were run against the official memory harness.
- **Complete files and runbook:** [`examples/editor/05-memory-engine/README.md`](examples/editor/05-memory-engine/README.md)

### Example 10 — EditorManager and DocumentHandle

- **Layer:** Core + Testing
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/05-memory-engine/src/manager-and-handle.mjs`](examples/editor/05-memory-engine/src/manager-and-handle.mjs)
- **Test:** [`examples/editor/05-memory-engine/tests/manager-and-handle.test.mjs`](examples/editor/05-memory-engine/tests/manager-and-handle.test.mjs)
- **Expected:** JSON shows a scoped document handle, committed mutation, rendered HTML, revision data, and refreshed state.
- **Why:** Manager/handle context propagation, create, apply, get, render, refresh, revision lookup, and restore workaround were asserted.
- **Complete files and runbook:** [`examples/editor/05-memory-engine/README.md`](examples/editor/05-memory-engine/README.md)


The engine is the infrastructure boundary; the manager/document handle is the scoped developer-experience boundary. Neither should be bypassed with direct repository writes for normal mutations.

## 8. Rendering and Schema Examples

### Example 06 — Rendering

- **Layer:** Core
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/03-renderers/src/render-all-formats.mjs`](examples/editor/03-renderers/src/render-all-formats.mjs)
- **Test:** [`examples/editor/03-renderers/tests/render-all-formats.test.mjs`](examples/editor/03-renderers/tests/render-all-formats.test.mjs)
- **Expected:** JSON contains sanitized HTML, Markdown, plain text, and structured JSON for the same canonical document.
- **Why:** HTML, Markdown, plain text, and JSON renderer outputs were asserted.
- **Complete files and runbook:** [`examples/editor/03-renderers/README.md`](examples/editor/03-renderers/README.md)

### Example 07 — Custom Server Block

- **Layer:** Core
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/04-custom-schema/src/custom-callout-block.mjs`](examples/editor/04-custom-schema/src/custom-callout-block.mjs)
- **Test:** [`examples/editor/04-custom-schema/tests/custom-callout-block.test.mjs`](examples/editor/04-custom-schema/tests/custom-callout-block.test.mjs)
- **Expected:** A custom callout block normalizes and renders without modifying Editor Core.
- **Why:** Schema registration, normalization, rendering, and unknown-block preservation were asserted.
- **Complete files and runbook:** [`examples/editor/04-custom-schema/README.md`](examples/editor/04-custom-schema/README.md)

### Example 08 — Custom Mark

- **Layer:** Core + Client schema
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/04-custom-schema/src/custom-highlight-mark.mjs`](examples/editor/04-custom-schema/src/custom-highlight-mark.mjs)
- **Test:** [`examples/editor/04-custom-schema/tests/custom-highlight-mark.test.mjs`](examples/editor/04-custom-schema/tests/custom-highlight-mark.test.mjs)
- **Expected:** A highlighted text leaf is accepted by both the server schema and the browser ClientSchema contract.
- **Why:** Server mark registration and client schema registration were asserted.
- **Complete files and runbook:** [`examples/editor/04-custom-schema/README.md`](examples/editor/04-custom-schema/README.md)


Published pages should render on the server and omit the editing runtime. Custom schemas require both server validation/rendering and, when editable in-browser, matching ClientSchema registration.

## 9. Persistence and RawMongo Examples

### Example 13 — RawMongo Persistence

- **Layer:** Core + RawMongo
- **Runtime:** RawNode application + RawMongo
- **Accuracy:** **Source-verified**; **Deployment validation required**
- **Entrypoint:** [`examples/editor/07-rawmongo/src/rawmongo-persistence.mjs`](examples/editor/07-rawmongo/src/rawmongo-persistence.mjs)
- **Test:** [`examples/editor/07-rawmongo/tests/rawmongo-contract.test.mjs`](examples/editor/07-rawmongo/tests/rawmongo-contract.test.mjs)
- **Expected:** The example pings RawMongo, creates a durable document, commits an atomic operation, writes history/outbox data, and closes the engine.
- **Why:** Constructor/import contracts were checked; no real Mongo deployment was available in this response.
- **Complete files and runbook:** [`examples/editor/07-rawmongo/README.md`](examples/editor/07-rawmongo/README.md)

### Example 14 — Migrations

- **Layer:** Core + RawMongo schema
- **Runtime:** RawNode migration runner
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/07-rawmongo/src/migrations.mjs`](examples/editor/07-rawmongo/src/migrations.mjs)
- **Test:** [`examples/editor/07-rawmongo/tests/migration-indexes.test.mjs`](examples/editor/07-rawmongo/tests/migration-indexes.test.mjs)
- **Expected:** Four Editor collections exist with tenant/workspace, operation identity, revision timeline, and outbox indexes.
- **Why:** A Schema double captured all expected collections and enterprise indexes.
- **Complete files and runbook:** [`examples/editor/07-rawmongo/README.md`](examples/editor/07-rawmongo/README.md)

### Example 15 — Cache and Outbox

- **Layer:** Core + Cache + Events
- **Runtime:** Node.js / RawNode application
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/07-rawmongo/src/cache-and-outbox.mjs`](examples/editor/07-rawmongo/src/cache-and-outbox.mjs)
- **Test:** [`examples/editor/07-rawmongo/tests/cache-and-outbox.test.mjs`](examples/editor/07-rawmongo/tests/cache-and-outbox.test.mjs)
- **Expected:** JSON shows a cache hit, invalidation miss, delivered outbox event, and healthy closed worker.
- **Why:** Cache envelope behavior, invalidation, outbox delivery, worker start, and shutdown were executed.
- **Complete files and runbook:** [`examples/editor/07-rawmongo/README.md`](examples/editor/07-rawmongo/README.md)


Durability model:

```text
Editor document   canonical current state
Operation log     idempotency, replay, audit
Revision snapshot bounded restore/replay cost
Outbox            crash-safe external side effects
Cache             disposable derived acceleration
Events            immediate best-effort notification
```

## 10. Framework and Service-Provider Examples

### Example 11 — Framework Service Provider

- **Layer:** Framework + Core
- **Runtime:** RawNode application
- **Accuracy:** **Source-verified**; **Integration example**; **Executed in this response**
- **Entrypoint:** [`examples/editor/06-framework-provider/src/provider-quickstart.mjs`](examples/editor/06-framework-provider/src/provider-quickstart.mjs)
- **Test:** [`examples/editor/06-framework-provider/tests/provider-contract.test.mjs`](examples/editor/06-framework-provider/tests/provider-contract.test.mjs)
- **Expected:** The application resolves editor/editor.manager, reports startup/readiness/liveness, emits diagnostics, and tears down once.
- **Why:** Provider bindings and helper contracts were checked in Node; full boot still requires the RawNode application provider graph.
- **Complete files and runbook:** [`examples/editor/06-framework-provider/README.md`](examples/editor/06-framework-provider/README.md)

### Example 12 — Configuration Profiles

- **Layer:** Framework + Core
- **Runtime:** Node.js / RawNode application
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/06-framework-provider/src/configuration-profiles.mjs`](examples/editor/06-framework-provider/src/configuration-profiles.mjs)
- **Test:** [`examples/editor/06-framework-provider/tests/configuration-profiles.test.mjs`](examples/editor/06-framework-provider/tests/configuration-profiles.test.mjs)
- **Expected:** JSON describes compat, production, collaborative, readonly, and testing profiles; no nonexistent Core strict profile is invented.
- **Why:** The exact Core profiles were constructed and validated; Foundation enterprise aliasing is documented separately.
- **Complete files and runbook:** [`examples/editor/06-framework-provider/README.md`](examples/editor/06-framework-provider/README.md)


The current Foundation provider advertises 37 bindings:

| Binding | Role |
|---|---|
| `editor` | Editor runtime/service |
| `editor.provider` | Editor runtime/service |
| `editor.config` | Editor runtime/service |
| `editor.settings` | Editor runtime/service |
| `editor.schema` | Editor runtime/service |
| `editor.repository` | Editor runtime/service |
| `editor.history` | Editor runtime/service |
| `editor.outbox` | Editor runtime/service |
| `editor.cache` | Editor runtime/service |
| `editor.authorizer` | Editor runtime/service |
| `editor.rateLimiter` | Editor runtime/service |
| `editor.metrics` | Editor runtime/service |
| `editor.metrics.snapshot` | Editor runtime/service |
| `editor.audit` | Editor runtime/service |
| `editor.protocol` | Editor runtime/service |
| `editor.unitOfWork` | Editor runtime/service |
| `editor.manager` | Editor runtime/service |
| `editor.realtime` | Editor runtime/service |
| `editor.outbox.worker` | Editor runtime/service |
| `editor.runtime` | Editor runtime/service |
| `editor.startup` | Foundation diagnostic/command |
| `editor.readiness` | Foundation diagnostic/command |
| `editor.liveness` | Foundation diagnostic/command |
| `editor.capabilities` | Editor runtime/service |
| `editor.dependencies` | Editor runtime/service |
| `editor.boot.report` | Foundation diagnostic/command |
| `editor.config.fingerprint` | Editor runtime/service |
| `editor.actions` | Editor runtime/service |
| `editor.errors` | Editor runtime/service |
| `editor.health` | Editor runtime/service |
| `editor.inspect` | Foundation diagnostic/command |
| `editor.diagnostics` | Foundation diagnostic/command |
| `editor.prometheus` | Foundation diagnostic/command |
| `editor.ready` | Editor runtime/service |
| `command.editor.providerDoctor` | Foundation diagnostic/command |
| `command.editor.providerHealth` | Foundation diagnostic/command |
| `command.editor.providerConfig` | Foundation diagnostic/command |

Startup, readiness, and liveness are distinct. Production should route traffic only when readiness succeeds; liveness should not be overloaded with dependency health.

## 11. HTTP API Examples

### Example 16 — HTTP API

- **Layer:** Core + HTTP
- **Runtime:** RawNode HTTP server
- **Accuracy:** **Source-verified**; **Integration example**; **Executed in this response**
- **Entrypoint:** [`examples/editor/08-http-api/src/register-http-api.mjs`](examples/editor/08-http-api/src/register-http-api.mjs)
- **Test:** [`examples/editor/08-http-api/tests/route-surface.test.mjs`](examples/editor/08-http-api/tests/route-surface.test.mjs)
- **Expected:** The documented create/read/update/delete/render/history/revision/restore endpoints return the current response and ETag contracts.
- **Why:** The registered route surface and HTTP method/path contracts were checked; network requests need a running app.
- **Complete files and runbook:** [`examples/editor/08-http-api/README.md`](examples/editor/08-http-api/README.md)

### Example 17 — Custom HTTP Controller

- **Layer:** Core + HTTP
- **Runtime:** RawNode HTTP server
- **Accuracy:** **Source-verified**; **Integration example**; **Executed in this response**
- **Entrypoint:** [`examples/editor/08-http-api/routes/custom.js`](examples/editor/08-http-api/routes/custom.js)
- **Test:** [`examples/editor/08-http-api/tests/custom-controller-contract.test.mjs`](examples/editor/08-http-api/tests/custom-controller-contract.test.mjs)
- **Expected:** A custom route creates an authoritative server context, reads bounded JSON, invokes EditorController, and maps structured errors.
- **Why:** Controller/context/request-reader/response-helper contracts were statically asserted.
- **Complete files and runbook:** [`examples/editor/08-http-api/README.md`](examples/editor/08-http-api/README.md)


Current automatic route surface:

```text
POST   /api/editor
GET    /api/editor/health
POST   /api/editor/v2/:id/operations
GET    /api/editor/v2/:id/operations
POST   /api/editor/:id/ops
GET    /api/editor/:id/render
GET    /api/editor/:id/history
GET    /api/editor/:id/operations
GET    /api/editor/:id/revisions
GET    /api/editor/:id/revisions/:version
POST   /api/editor/:id/revisions/:version/restore
GET    /api/editor/:id
POST   /api/editor/:id
DELETE /api/editor/:id
```

Use ETag/`If-Match` or explicit `baseVersion` preconditions. A stale write maps to HTTP 409 through `EditorConflictError`.

## 12. Browser and RNV Examples

### Example 18 — Minimal Browser Embed

- **Layer:** Client + View
- **Runtime:** Browser + RawNode View
- **Accuracy:** **Source-verified**; **Integration example**
- **Entrypoint:** [`examples/editor/09-browser-embed/resources/views/editor/demo.rnv`](examples/editor/09-browser-embed/resources/views/editor/demo.rnv)
- **Test:** [`examples/editor/09-browser-embed/tests/browser-contract.test.mjs`](examples/editor/09-browser-embed/tests/browser-contract.test.mjs)
- **Expected:** The page loads one <raw-editor>, fetches the document, owns its canvas, and emits ready/error events.
- **Why:** The RNV/import-map/canvas-ownership contract test passed; no real browser was run.
- **Complete files and runbook:** [`examples/editor/09-browser-embed/README.md`](examples/editor/09-browser-embed/README.md)

### Example 19 — Programmatic RawEditor Usage

- **Layer:** Client
- **Runtime:** Browser
- **Accuracy:** **Source-verified**; **Integration example**
- **Entrypoint:** [`examples/editor/09-browser-embed/resources/assets/js/programmatic-editor.js`](examples/editor/09-browser-embed/resources/assets/js/programmatic-editor.js)
- **Test:** [`examples/editor/09-browser-embed/tests/programmatic-contract.test.mjs`](examples/editor/09-browser-embed/tests/programmatic-contract.test.mjs)
- **Expected:** The caller mounts an editor, sets state, queues a title operation, flushes, toggles readonly, and disposes subscriptions/DOM.
- **Why:** Current RawEditor method names and cleanup calls were contract-tested; no browser DOM behavior was claimed as passed.
- **Complete files and runbook:** [`examples/editor/09-browser-embed/README.md`](examples/editor/09-browser-embed/README.md)


Browser validation remains manual:

| Scenario | Status here | Pass condition |
|---|---|---|
| Loading | Not claimed as passed here | Import map appears before the first module; no unresolved module/MIME error. |
| Initial document | Not claimed as passed here | Server document/version appears once and no duplicate editor instance is created. |
| Editing | Not claimed as passed here | Text and block commands update local state and submit one operation identity. |
| Caret behavior | Not claimed as passed here | Caret remains at the logical location across keyed updates. |
| Selection | Not claimed as passed here | Forward/backward and cross-mark selections survive rendering. |
| IME composition | Not claimed as passed here | Composition is not interrupted or duplicated by external DOM morphing. |
| Paste | Not claimed as passed here | Plain/rich clipboard paths sanitize and create valid operations. |
| Keyboard navigation | Not claimed as passed here | Toolbar, palette, blocks, dialogs, and canvas are keyboard reachable. |
| Offline | Not claimed as passed here | Operations persist locally and visible status reports offline/pending state. |
| Reconnect | Not claimed as passed here | One RawSocket reconnects; queued operations replay once and ACKs reconcile. |
| Duplicate listeners | Not claimed as passed here | Navigation/remount does not multiply event handlers or requests. |
| Mobile layout | Not claimed as passed here | Canvas and panels remain usable at narrow viewport sizes. |
| Accessibility | Not claimed as passed here | Labels, focus order, live status, contrast, and reduced motion are checked. |
| Cleanup | Not claimed as passed here | Unmount removes subscriptions, observers, timers, overlays, and editor-owned handlers. |

RawNode Live or Reactive may own surrounding regions, but neither may independently morph the active editor-owned canvas.

## 13. Client State, Commands, and Offline Examples

### Example 20 — RawEditorState

- **Layer:** Client
- **Runtime:** Node.js-compatible client state
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/10-client-state/src/state-reconciliation.mjs`](examples/editor/10-client-state/src/state-reconciliation.mjs)
- **Test:** [`examples/editor/10-client-state/tests/state-reconciliation.test.mjs`](examples/editor/10-client-state/tests/state-reconciliation.test.mjs)
- **Expected:** JSON reports a ready/rebased snapshot, one pending retry, duplicate suppression, status phases, and zero subscribers after cleanup.
- **Why:** Optimistic enqueue, sending, acknowledgement, duplicate remote application, retry, requeue, rebase, and cleanup were executed.
- **Complete files and runbook:** [`examples/editor/10-client-state/README.md`](examples/editor/10-client-state/README.md)

### Example 21 — Browser Operation Helpers

- **Layer:** Client
- **Runtime:** Node.js-compatible client helpers / Browser
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/11-offline/src/operation-factories.mjs`](examples/editor/11-offline/src/operation-factories.mjs)
- **Test:** [`examples/editor/11-offline/tests/operation-factories.test.mjs`](examples/editor/11-offline/tests/operation-factories.test.mjs)
- **Expected:** JSON lists correctly versioned update/insert/remove/move/text/title/meta/mark operations with client-generated IDs.
- **Why:** The exported browser operation factories were invoked and shapes asserted.
- **Complete files and runbook:** [`examples/editor/11-offline/README.md`](examples/editor/11-offline/README.md)

### Example 22 — Command Chaining

- **Layer:** Client
- **Runtime:** Node.js-compatible client API / Browser
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/11-offline/src/command-chain.mjs`](examples/editor/11-offline/src/command-chain.mjs)
- **Test:** [`examples/editor/11-offline/tests/command-chain.test.mjs`](examples/editor/11-offline/tests/command-chain.test.mjs)
- **Expected:** The recorded call order demonstrates focus, insert, move, mark, undo, redo, save, and run without invented methods.
- **Why:** The current EditorCommandChain methods were executed against a complete editor double.
- **Complete files and runbook:** [`examples/editor/11-offline/README.md`](examples/editor/11-offline/README.md)

### Example 23 — ClientSchema

- **Layer:** Client
- **Runtime:** Node.js-compatible client API / Browser
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/11-offline/src/client-schema.mjs`](examples/editor/11-offline/src/client-schema.mjs)
- **Test:** [`examples/editor/11-offline/tests/client-schema.test.mjs`](examples/editor/11-offline/tests/client-schema.test.mjs)
- **Expected:** JSON reports a compiled callout block, mark, command, and deterministic client schema snapshot.
- **Why:** Block/mark registration, compile, create, update, command, and snapshot were executed.
- **Complete files and runbook:** [`examples/editor/11-offline/README.md`](examples/editor/11-offline/README.md)

### Example 24 — OfflineOperationQueue

- **Layer:** Client
- **Runtime:** Node.js-compatible queue / Browser storage adapter
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/11-offline/src/offline-operation-queue.mjs`](examples/editor/11-offline/src/offline-operation-queue.mjs)
- **Test:** [`examples/editor/11-offline/tests/offline-operation-queue.test.mjs`](examples/editor/11-offline/tests/offline-operation-queue.test.mjs)
- **Expected:** JSON shows bounded durable queue transitions and a restored snapshot without duplicate operation identity.
- **Why:** Enqueue, persistence, restore, sending, retry, rebase, remove, and clear were executed with a durable adapter double.
- **Complete files and runbook:** [`examples/editor/11-offline/README.md`](examples/editor/11-offline/README.md)


The optimistic flow is:

```text
command -> operation identity -> RawEditorState enqueue
        -> OfflineOperationQueue persist
        -> transport request/ACK
        -> server canonical version
        -> acknowledge/rebase/remove durable queue item
```

## 14. WebSocket and RawSocketClient Examples

### Example 25 — Realtime Using the Compatibility Client

- **Layer:** Client compatibility
- **Runtime:** Browser WebSocket
- **Accuracy:** **Source-verified**; **Compatibility example**
- **Entrypoint:** [`examples/editor/12-realtime/src/compatibility-websocket-client.js`](examples/editor/12-realtime/src/compatibility-websocket-client.js)
- **Test:** [`examples/editor/12-realtime/tests/compatibility-websocket-client.test.mjs`](examples/editor/12-realtime/tests/compatibility-websocket-client.test.mjs)
- **Expected:** The legacy client connects directly, sends join/operation messages, receives updates, and closes—use only where RawSocketClient is unavailable.
- **Why:** Native WebSocket construction and cleanup were contract-tested; no network/browser connection was opened.
- **Complete files and runbook:** [`examples/editor/12-realtime/README.md`](examples/editor/12-realtime/README.md)

### Example 26 — Realtime Using RawSocketClient

- **Layer:** Client + Enterprise transport
- **Runtime:** Browser + RawSocketClient
- **Accuracy:** **Source-verified**; **Integration example**; **Deployment validation required**
- **Entrypoint:** [`examples/editor/12-realtime/src/rawsocket-transport.js`](examples/editor/12-realtime/src/rawsocket-transport.js)
- **Test:** [`examples/editor/12-realtime/tests/rawsocket-transport.test.mjs`](examples/editor/12-realtime/tests/rawsocket-transport.test.mjs)
- **Expected:** One physical RawSocket connection is shared; transport delegates connect/on/off/request/close and the document client reconciles ACKs.
- **Why:** Transport delegation and enterprise client contracts were executed with a fake RawSocket client; a live network was not used.
- **Complete files and runbook:** [`examples/editor/12-realtime/README.md`](examples/editor/12-realtime/README.md)


The compatibility client creates a native WebSocket. The preferred Enterprise path receives an already-created RawSocketClient and delegates transport concerns, preventing duplicate physical connections.

## 15. Collaboration, Presence, and Rebase Examples

### Example 27 — Presence and Remote Cursors

- **Layer:** Enterprise + Client UI integration
- **Runtime:** Node.js service + Browser rendering
- **Accuracy:** **Source-verified**; **Executed in this response**; **Deployment validation required**
- **Entrypoint:** [`examples/editor/13-collaboration/src/presence-service.mjs`](examples/editor/13-collaboration/src/presence-service.mjs)
- **Test:** [`examples/editor/13-collaboration/tests/presence-service.test.mjs`](examples/editor/13-collaboration/tests/presence-service.test.mjs)
- **Expected:** Presence snapshots contain scoped users/selections and expire after TTL; browser overlays render without mutating canonical content.
- **Why:** Presence join/update/leave/expiry behavior was executed; remote cursor painting remains a manual browser validation item.
- **Complete files and runbook:** [`examples/editor/13-collaboration/README.md`](examples/editor/13-collaboration/README.md)

### Example 28 — Enterprise Transactions and Rebase

- **Layer:** Enterprise
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/13-collaboration/src/transactions-and-rebase.mjs`](examples/editor/13-collaboration/src/transactions-and-rebase.mjs)
- **Test:** [`examples/editor/13-collaboration/tests/transactions-and-rebase.test.mjs`](examples/editor/13-collaboration/tests/transactions-and-rebase.test.mjs)
- **Expected:** JSON shows committed block operations plus rebased/dropped operations with explicit reasons.
- **Why:** Nested immutable transactions and deterministic concurrent rebase behavior were executed.
- **Complete files and runbook:** [`examples/editor/13-collaboration/README.md`](examples/editor/13-collaboration/README.md)


Presence is ephemeral and throttled. Transactions are durable/versioned. Remote cursor decorations should be overlay UI; they must not become document content or mutate the selection-owned text DOM.

## 16. Comments, Revisions, Diff, and Workflow Examples

### Example 29 — Comments

- **Layer:** Enterprise
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/14-comments/src/comments.mjs`](examples/editor/14-comments/src/comments.mjs)
- **Test:** [`examples/editor/14-comments/tests/comments.test.mjs`](examples/editor/14-comments/tests/comments.test.mjs)
- **Expected:** JSON contains an anchored thread lifecycle and emitted comment events.
- **Why:** Create/reply/resolve/reopen/archive and authorization paths were executed against an async memory repository.
- **Complete files and runbook:** [`examples/editor/14-comments/README.md`](examples/editor/14-comments/README.md)

### Example 30 — Revisions and Diff

- **Layer:** Core
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/15-revisions/src/revisions-diff-restore.mjs`](examples/editor/15-revisions/src/revisions-diff-restore.mjs)
- **Test:** [`examples/editor/15-revisions/tests/revisions-diff-restore.test.mjs`](examples/editor/15-revisions/tests/revisions-diff-restore.test.mjs)
- **Expected:** JSON contains revision timeline, structured diff, and restored document version. The active EditorEngine history() shadowing gap is bypassed explicitly.
- **Why:** RevisionService, DiffService, repository-backed history, and restore were executed.
- **Complete files and runbook:** [`examples/editor/15-revisions/README.md`](examples/editor/15-revisions/README.md)

### Example 31 — Editorial Workflow

- **Layer:** Enterprise
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/16-workflow/src/editorial-workflow.mjs`](examples/editor/16-workflow/src/editorial-workflow.mjs)
- **Test:** [`examples/editor/16-workflow/tests/editorial-workflow.test.mjs`](examples/editor/16-workflow/tests/editorial-workflow.test.mjs)
- **Expected:** A draft moves through review/approval/publication; an invalid transition raises a structured workflow error.
- **Why:** Allowed/denied transitions, actor metadata, reasons, and workflow events were executed.
- **Complete files and runbook:** [`examples/editor/16-workflow/README.md`](examples/editor/16-workflow/README.md)


Workflow transitions in the supplied Enterprise implementation:

```text
draft             -> in_review | archived
in_review         -> draft | approved | changes_requested | archived
changes_requested -> draft | in_review | archived
approved          -> published | draft | archived
published         -> archived | draft
archived          -> draft
```

## 17. Extensions, Blocks, Marks, and Studio Examples

### Example 32 — Extension or Plugin

- **Layer:** Enterprise SDK
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**; **Application extension**
- **Entrypoint:** [`examples/editor/21-extensions-studio/src/extension-registry.mjs`](examples/editor/21-extensions-studio/src/extension-registry.mjs)
- **Test:** [`examples/editor/21-extensions-studio/tests/extension-registry.test.mjs`](examples/editor/21-extensions-studio/tests/extension-registry.test.mjs)
- **Expected:** JSON shows a deterministic compiled extension snapshot and hook/setup/teardown order.
- **Why:** Dependency ordering, node/mark/command contributions, setup, hooks, collision detection, and reverse teardown were executed.
- **Complete files and runbook:** [`examples/editor/21-extensions-studio/README.md`](examples/editor/21-extensions-studio/README.md)

### Example 33 — Editor Studio

- **Layer:** Studio
- **Runtime:** Browser + RawNode application
- **Accuracy:** **Source-verified**; **Application extension**; **Integration example**
- **Entrypoint:** [`examples/editor/21-extensions-studio/src/studio-commands.mjs`](examples/editor/21-extensions-studio/src/studio-commands.mjs)
- **Test:** [`examples/editor/21-extensions-studio/tests/studio-commands.test.mjs`](examples/editor/21-extensions-studio/tests/studio-commands.test.mjs)
- **Expected:** Commands, panels, and capability-gated plugins register without taking ownership of the editor canvas.
- **Why:** Studio command registry and plugin-host contracts were executed in Node; the complete UI needs a browser.
- **Complete files and runbook:** [`examples/editor/21-extensions-studio/README.md`](examples/editor/21-extensions-studio/README.md)

### Example 34 — RawNode Reactive Integration

- **Layer:** Studio + Reactive
- **Runtime:** Browser
- **Accuracy:** **Source-verified**; **Integration example**
- **Entrypoint:** [`examples/editor/22-reactive-view/resources/assets/js/editor-shell.js`](examples/editor/22-reactive-view/resources/assets/js/editor-shell.js)
- **Test:** [`examples/editor/22-reactive-view/tests/reactive-shell-contract.test.mjs`](examples/editor/22-reactive-view/tests/reactive-shell-contract.test.mjs)
- **Expected:** Reactive owns toolbar/panels/status; RawEditor exclusively owns the editable subtree.
- **Why:** Ownership boundaries and cleanup calls were contract-tested; no browser rendering was claimed.
- **Complete files and runbook:** [`examples/editor/22-reactive-view/README.md`](examples/editor/22-reactive-view/README.md)

### Example 35 — RawNode View and Import Maps

- **Layer:** Studio + View
- **Runtime:** RawNode View + Browser
- **Accuracy:** **Source-verified**; **Integration example**
- **Entrypoint:** [`examples/editor/22-reactive-view/resources/views/editor/studio.rnv`](examples/editor/22-reactive-view/resources/views/editor/studio.rnv)
- **Test:** [`examples/editor/22-reactive-view/tests/view-importmap-contract.test.mjs`](examples/editor/22-reactive-view/tests/view-importmap-contract.test.mjs)
- **Expected:** The import map renders before modules and the Studio shell loads through canonical browser aliases.
- **Why:** Import-map ordering, aliases, preloads, and RNV module placement were contract-tested.
- **Complete files and runbook:** [`examples/editor/22-reactive-view/README.md`](examples/editor/22-reactive-view/README.md)


Extensions compile into deterministic indexed contributions. Studio plug-ins are capability-gated. Reactive controls shell state; the specialized Editor renderer owns the canvas.

## 18. Security, Auth, Access, and Multi-Tenancy Examples

### Example 36 — Authentication and Authorization

- **Layer:** Core + Auth + Access
- **Runtime:** Node.js / RawNode application
- **Accuracy:** **Source-verified**; **Executed in this response**; **Integration example**
- **Entrypoint:** [`examples/editor/17-security/src/authorization-integration.mjs`](examples/editor/17-security/src/authorization-integration.mjs)
- **Test:** [`examples/editor/17-security/tests/authorization-integration.test.mjs`](examples/editor/17-security/tests/authorization-integration.test.mjs)
- **Expected:** Authorized editors pass and unauthenticated/unauthorized actors receive structured 401/403 outcomes.
- **Why:** Fail-closed policy behavior and actor/action/resource propagation were executed; real Auth/Access middleware is deployment-specific.
- **Complete files and runbook:** [`examples/editor/17-security/README.md`](examples/editor/17-security/README.md)

### Example 37 — Multi-Tenancy

- **Layer:** Core + application scope
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**; **Application extension**
- **Entrypoint:** [`examples/editor/18-tenancy/src/multi-tenant-scope.mjs`](examples/editor/18-tenancy/src/multi-tenant-scope.mjs)
- **Test:** [`examples/editor/18-tenancy/tests/multi-tenant-scope.test.mjs`](examples/editor/18-tenancy/tests/multi-tenant-scope.test.mjs)
- **Expected:** Two tenants persist independent documents with the same logical ID; no browser-supplied scope is trusted.
- **Why:** The same document ID was isolated across tenant/workspace scopes and cross-scope lookup failed.
- **Complete files and runbook:** [`examples/editor/18-tenancy/README.md`](examples/editor/18-tenancy/README.md)

### Example 38 — Security

- **Layer:** Core + Enterprise security
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/17-security/src/security-failure-cases.mjs`](examples/editor/17-security/src/security-failure-cases.mjs)
- **Test:** [`examples/editor/17-security/tests/security-failure-cases.test.mjs`](examples/editor/17-security/tests/security-failure-cases.test.mjs)
- **Expected:** Dangerous inputs fail closed or sanitize to the documented fallback; trusted HTML remains an explicit capability.
- **Why:** Unsafe URLs, attributes, raw HTML boundaries, payload limits, and blocked keys were exercised.
- **Complete files and runbook:** [`examples/editor/17-security/README.md`](examples/editor/17-security/README.md)

### Example 39 — Rate Limiting

- **Layer:** Core
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/17-security/src/rate-limiting.mjs`](examples/editor/17-security/src/rate-limiting.mjs)
- **Test:** [`examples/editor/17-security/tests/rate-limiting.test.mjs`](examples/editor/17-security/tests/rate-limiting.test.mjs)
- **Expected:** The configured limit admits initial operations and raises EDITOR_RATE_LIMIT with retry details after exhaustion.
- **Why:** Admission, exhaustion, retry metadata, and reset behavior were executed.
- **Complete files and runbook:** [`examples/editor/17-security/README.md`](examples/editor/17-security/README.md)


Security invariants:

1. Actor, tenant, workspace, authorization, timestamp, and canonical version are server-derived.
2. Authorization is checked for every read/mutation/comment/workflow/realtime action.
3. Tenant/workspace are present in durable indexes and repository context.
4. Raw HTML is disabled unless an explicit trusted producer and policy are configured.
5. Payload/document/block/depth limits are enforced before expensive work.
6. Multi-node rate limits use shared state.

## 19. Events, Outbox, Metrics, Audit, and Health Examples

### Example 40 — Metrics, Audit, Health, and Diagnostics

- **Layer:** Core + Foundation
- **Runtime:** Node.js / RawNode application
- **Accuracy:** **Source-verified**; **Executed in this response**; **Integration example**
- **Entrypoint:** [`examples/editor/19-observability/src/metrics-audit-health.mjs`](examples/editor/19-observability/src/metrics-audit-health.mjs)
- **Test:** [`examples/editor/19-observability/tests/metrics-audit-health.test.mjs`](examples/editor/19-observability/tests/metrics-audit-health.test.mjs)
- **Expected:** JSON includes counters, timings, audit records, health checks, and redacted diagnostic shapes.
- **Why:** Core counters/timers/audit/health were executed; provider Prometheus/diagnostics require the full container.
- **Complete files and runbook:** [`examples/editor/19-observability/README.md`](examples/editor/19-observability/README.md)

### Example 41 — Events

- **Layer:** Core + Events + Outbox
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/19-observability/src/events-and-outbox.mjs`](examples/editor/19-observability/src/events-and-outbox.mjs)
- **Test:** [`examples/editor/19-observability/tests/events-and-outbox.test.mjs`](examples/editor/19-observability/tests/events-and-outbox.test.mjs)
- **Expected:** Immediate events may be transient; outbox events persist identity and are delivered idempotently.
- **Why:** Best-effort events and durable outbox delivery were executed and contrasted.
- **Complete files and runbook:** [`examples/editor/19-observability/README.md`](examples/editor/19-observability/README.md)


Use immediate Events for low-latency notification and the outbox for required delivery. Event receipt alone is not proof of durable state; the committed repository version is authoritative.

## 20. Console Command Examples

### Example 42 — Console Commands

- **Layer:** Core + Foundation Console
- **Runtime:** RawNode Console
- **Accuracy:** **Source-verified**; **Executed in this response**; **Integration example**
- **Entrypoint:** [`examples/editor/20-testing/src/console-commands.mjs`](examples/editor/20-testing/src/console-commands.mjs)
- **Test:** [`examples/editor/20-testing/tests/console-commands.test.mjs`](examples/editor/20-testing/tests/console-commands.test.mjs)
- **Expected:** JSON lists all Core generation/doctor/import/export/history/restore/prune/migrate commands and Foundation provider diagnostics commands.
- **Why:** Every current command signature was extracted into the example and asserted; invoking real commands needs an application.
- **Complete files and runbook:** [`examples/editor/20-testing/README.md`](examples/editor/20-testing/README.md)


Exact current signatures:

| Signature | Example |
|---|---|
| `editor:compact {id} {--keep=250} {--tenant=} {--workspace=} {--dry-run}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:doctor {--json}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:export {id} {--format=json} {--path=} {--tenant=} {--workspace=}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:history {id} {--tenant=} {--limit=50}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:import {path} {--id=} {--tenant=} {--workspace=} {--max-bytes=10485760}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:inspect {id} {--tenant=} {--full}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:migrate-schema {--tenant=} {--workspace=} {--limit=1000} {--dry-run}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:prune {id} {--days=365} {--tenant=} {--workspace=} {--operations} {--revisions} {--dry-run}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:restore {id} {version} {--tenant=} {--actor=}` | See [Example 42](examples/editor/20-testing/README.md) |
| `make:editor-block {name} {--client} {--test}` | See [Example 42](examples/editor/20-testing/README.md) |
| `make:editor-mark {name}` | See [Example 42](examples/editor/20-testing/README.md) |
| `make:editor-policy {name=EditorPolicy}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:provider:doctor {--retries=0} {--prometheus}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:provider:health {--retries=0} {--full}` | See [Example 42](examples/editor/20-testing/README.md) |
| `editor:provider:config {--dependencies}` | See [Example 42](examples/editor/20-testing/README.md) |

Data-changing commands should run under the Console environment, required-service, confirmation, and command-lock policies already provided by RawNode Console.

## 21. Testing Examples

### Example 43 — Testing

- **Layer:** Testing
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/20-testing/src/testing-utilities.mjs`](examples/editor/20-testing/src/testing-utilities.mjs)
- **Test:** [`examples/editor/20-testing/tests/testing-utilities.test.mjs`](examples/editor/20-testing/tests/testing-utilities.test.mjs)
- **Expected:** A deterministic document/operation test runs without Mongo, Redis, browser, or network services.
- **Why:** Memory repositories, fake clock/IDs/transport, factory/harness, and assertions were executed.
- **Complete files and runbook:** [`examples/editor/20-testing/README.md`](examples/editor/20-testing/README.md)

### Example 44 — Error Handling

- **Layer:** Core + HTTP
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/20-testing/src/error-handling.mjs`](examples/editor/20-testing/src/error-handling.mjs)
- **Test:** [`examples/editor/20-testing/tests/error-handling.test.mjs`](examples/editor/20-testing/tests/error-handling.test.mjs)
- **Expected:** JSON maps Editor errors to 400/401/403/404/409/413/415/422/429/503/500 contracts.
- **Why:** The current error classes, HTTP statuses, codes, retryability, and safe serialization were asserted.
- **Complete files and runbook:** [`examples/editor/20-testing/README.md`](examples/editor/20-testing/README.md)

### Example 45 — Graceful Shutdown

- **Layer:** Core + Foundation lifecycle
- **Runtime:** Node.js
- **Accuracy:** **Source-verified**; **Executed in this response**
- **Entrypoint:** [`examples/editor/20-testing/src/graceful-shutdown.mjs`](examples/editor/20-testing/src/graceful-shutdown.mjs)
- **Test:** [`examples/editor/20-testing/tests/graceful-shutdown.test.mjs`](examples/editor/20-testing/tests/graceful-shutdown.test.mjs)
- **Expected:** Resources close once, subsequent close is safe, and no timer/listener/worker remains owned by the example.
- **Why:** Single-flight close, worker stop, pending cleanup, and idempotent repeated shutdown were executed.
- **Complete files and runbook:** [`examples/editor/20-testing/README.md`](examples/editor/20-testing/README.md)


The official testing surface removes external infrastructure while retaining real Editor behavior. Keep browser correctness, RawMongo transaction behavior, Redis fanout, and real network backpressure as separate integration/deployment suites.

## 22. Complete Article Editor Application

Directory: [`examples/editor/article-editor/`](examples/editor/article-editor/README.md)

```text
├── .env.example
├── app/Editor/Blocks/ArticleCalloutBlock.js
├── app/Http/Controllers/ArticleApiController.js
├── app/Http/Controllers/ArticleEditorController.js
├── app/Models/Article.js
├── app/Providers/ArticleEditorServiceProvider.js
├── config/editor.js
├── config/importmap.js
├── database/migrations/20260731010000_create_articles_collection.js
├── resources/assets/css/article-editor.css
├── resources/assets/js/article-editor.js
├── resources/views/articles/edit.rnv
├── resources/views/articles/show.rnv
├── resources/views/layouts/editor.rnv
├── routes/web.js
├── routes/ws.js
└── tests/article-editor.test.js
```

The app demonstrates article creation/editing, debounced autosave, published server HTML, RawMongo-backed model/document state, revision access, conflict response, a custom callout block, browser embed, routes, migration, and tests. Every file payload and exact runbook is in the application README.

Authority flow:

```text
Browser RawEditor -> operation/baseVersion -> ArticleApiController
                  -> server actor/scope -> EditorEngine/RawMongo
                  -> revision/outbox -> ACK/document version
                  -> published HtmlRenderer projection
```

## 23. Complete Enterprise Collaborative Studio

Directory: [`examples/editor/enterprise-studio/`](examples/editor/enterprise-studio/README.md)

```text
├── .env.example
├── app/Editor/Extensions/DocumentationExtension.js
├── app/Http/Controllers/StudioController.js
├── app/Policies/DocumentationEditorPolicy.js
├── app/Providers/DocumentationStudioServiceProvider.js
├── app/Services/EditorScope.js
├── app/Services/RedisEditorFanout.js
├── app/Services/ScopedDocumentService.js
├── app/Services/ScopedTransactionService.js
├── config/editor.js
├── config/importmap.js
├── database/migrations/20260731020000_create_documentation_studio_collections.js
├── resources/assets/css/documentation-studio.css
├── resources/assets/js/documentation-studio/editor-adapter.js
├── resources/assets/js/documentation-studio/main.js
├── resources/views/layouts/studio.rnv
├── resources/views/studio/index.rnv
├── routes/web.js
├── routes/ws.js
└── tests/enterprise-studio.test.mjs
```

The app demonstrates application-local Enterprise/Studio, protocol v3, RawSocketClient ownership, backend WS routing/ACKs, offline replay adapter, reconnect, presence, remote-cursor integration boundary, comments, revisions/diff/restore integration, workflow, Auth/Access, tenant/workspace scope, RawMongo adapters, Redis fanout, metrics/health/audit, structured errors, and teardown.

It includes `EditorScope` plus scoped document/transaction adapters because the current Enterprise gateway does not itself make browser tenant/workspace claims authoritative.

The complete shared Enterprise/Studio source payload is in [`ENTERPRISE-APPLICATION-SOURCE.md`](ENTERPRISE-APPLICATION-SOURCE.md).

## 24. Production Deployment Guide

Deployment order:

1. Validate non-secret environment and secret references.
2. Boot Config/Foundation in production profile and verify the Editor fingerprint.
3. Apply migrations and verify all indexes.
4. Verify RawMongo and, where selected, Redis connectivity.
5. Verify Auth/Access and server scope middleware before exposing routes.
6. Start HTTP/WebSocket through the existing RawNode/Unified owner only.
7. Start exactly the intended outbox worker ownership model.
8. Run readiness, API, realtime, browser, failure, and shutdown tests in staging.
9. Enable traffic gradually and watch metrics/audit/outbox lag.

| Concern | Development | Production | Verification |
|---|---|---|---|
| Environment | Local non-secret defaults; optional memory services | Strict parsed env, secrets in secret layer, drift policy error | Run editor:provider:config and environment audit |
| Configuration | compat/testing where appropriate | production profile; fail-fast; strict limits | Provider fingerprint and startup report |
| Migrations | May use memory fixture | Apply Editor collections/indexes before traffic | List indexes and run migration dry-run |
| RawMongo | Optional memory repository | Required durable repository/history/outbox; transactions when atomic=true | Mongo ping, repository health, CAS integration test |
| Redis | Optional | Required only for selected cache/fanout/limiter policies | Redis health and multi-node fanout test |
| Auth/Access | Development test actor only | Authenticated identity and fail-closed policy | 401/403 integration tests |
| Tenant scope | Optional in single-tenant demo | Server-derived tenant/workspace required and indexed | Cross-tenant same-ID isolation test |
| WebSocket origins | Loopback/dev origins | Explicit HTTPS origins; proxy/trust settings reviewed | Rejected-origin and authenticated-upgrade tests |
| Payload limits | Developer-friendly bounded values | Document/block/request/WS limits enforced | 413/422 adversarial tests |
| Rate limits | Memory limiter | Shared limiter for multi-node deployments | Burst and retry-after test |
| Trusted HTML | Disabled | Disabled unless a narrowly scoped trusted producer exists | Unsafe URL/attribute/raw-HTML tests |
| CSP | Report-only or relaxed dev policy | Nonce/hash-based CSP; no unsafe-eval; approved asset origins | Browser console and CSP report review |
| Metrics/logs | Console snapshots | Bounded-cardinality metrics and structured redacted logs | Prometheus scrape and log redaction test |
| Audit | Optional memory sink | Durable append-only sink with retention/access controls | Create/update/restore/workflow audit review |
| Outbox worker | Same-process allowed | Single ownership per partition or lease-based workers | Duplicate delivery/idempotency and failover test |
| Multi-node fanout | Not needed | Redis/events bridge with node identity and loop prevention | Two-node collaboration test |
| Health | Basic Core health | Separate startup/readiness/liveness with deadlines | Orchestrator probe test |
| Shutdown | Ctrl-C | Drain/stop worker, leave rooms, close Editor, transport, DB/cache within deadline | SIGTERM integration test |
| Backups | Disposable fixtures | RawMongo backup plus restore drill; outbox/revision retention coordinated | Staging restore verification |
| Schema upgrades | Manual fixtures | Versioned migration, old-document read tests, rollback plan | Compatibility suite and canary |

Rollback must account for schema compatibility, new writes, outbox state, and client protocol versions—not just application files.

## 25. API-to-Example Index

| API | Examples | Canonical source | Stability |
|---|---|---|---|
| `EditorEngine` | [#9](#example-09-in-memory-standalone-editor), [#13](#example-13-rawmongo-persistence), [#45](#example-45-graceful-shutdown) | `src/editor/src/editor/core/EditorEngine.js` | Preferred public API |
| `EditorSchema` | [#7](#example-07-custom-server-block), [#8](#example-08-custom-mark) | `src/editor/src/editor/core/Schema.js` | Preferred public API |
| `createDefaultEditorSchema` | [#2](#example-02-creating-a-document), [#3](#example-03-normalizing-existing-data), [#4](#example-04-applying-operations), [#7](#example-07-custom-server-block) | `src/editor/src/editor/core/Schema.js` | Preferred public API |
| `createEditorDocument` | [#2](#example-02-creating-a-document), [#4](#example-04-applying-operations) | `src/editor/src/editor/core/Document.js` | Preferred public API |
| `normalizeEditorDocument` | [#3](#example-03-normalizing-existing-data) | `src/editor/src/editor/core/Document.js` | Preferred public API |
| `applyEditorOperation` | [#4](#example-04-applying-operations) | `src/editor/src/editor/core/Operation.js` | Preferred public API |
| `applyEditorOperationDetailed` | [#4](#example-04-applying-operations), [#5](#example-05-conflict-detection) | `src/editor/src/editor/core/Operation.js` | Preferred public API |
| `EditorManager` | [#10](#example-10-editormanager-and-documenthandle), [#11](#example-11-framework-service-provider) | `src/editor/src/editor/application/EditorManager.js` | Preferred public API |
| `EditorDocumentHandle` | [#10](#example-10-editormanager-and-documenthandle) | `src/editor/src/editor/application/EditorManager.js` | Preferred public API |
| `EditorRepository` | [#13](#example-13-rawmongo-persistence) | `src/editor/src/editor/storage/EditorRepository.js` | Preferred public contract |
| `RawMongoEditorRepository` | [#13](#example-13-rawmongo-persistence) | `src/editor/src/editor/storage/RawMongoEditorRepository.js` | Preferred production adapter |
| `EditorHistoryRepository` | [#30](#example-30-revisions-and-diff) | `src/editor/src/editor/storage/EditorHistoryRepository.js` | Preferred public contract |
| `RawMongoEditorHistoryRepository` | [#13](#example-13-rawmongo-persistence) | `src/editor/src/editor/storage/RawMongoEditorHistoryRepository.js` | Preferred production adapter |
| `EditorOutboxRepository` | [#15](#example-15-cache-and-outbox), [#41](#example-41-events) | `src/editor/src/editor/storage/EditorOutboxRepository.js` | Preferred public contract |
| `RawMongoEditorOutboxRepository` | [#13](#example-13-rawmongo-persistence), [#15](#example-15-cache-and-outbox) | `src/editor/src/editor/storage/RawMongoEditorOutboxRepository.js` | Preferred production adapter |
| `EditorCacheRepository` | [#15](#example-15-cache-and-outbox) | `src/editor/src/editor/storage/EditorCacheRepository.js` | Preferred public API |
| `EditorUnitOfWork` | [#13](#example-13-rawmongo-persistence) | `src/editor/src/editor/application/EditorUnitOfWork.js` | Preferred public API |
| `EditorOutboxWorker` | [#15](#example-15-cache-and-outbox), [#41](#example-41-events), [#45](#example-45-graceful-shutdown) | `src/editor/src/editor/application/EditorOutboxWorker.js` | Preferred public API |
| `EditorProtocol` | [#16](#example-16-http-api) | `src/editor/src/editor/protocol/EditorProtocol.js` | Preferred Core protocol |
| `RevisionService` | [#30](#example-30-revisions-and-diff) | `src/editor/src/editor/history/RevisionService.js` | Preferred public API |
| `DiffService` | [#30](#example-30-revisions-and-diff) | `src/editor/src/editor/history/DiffService.js` | Preferred public API |
| `HtmlRenderer` | [#6](#example-06-rendering), [#7](#example-07-custom-server-block) | `src/editor/src/editor/renderers/HtmlRenderer.js` | Preferred public API |
| `PlainTextRenderer` | [#6](#example-06-rendering) | `src/editor/src/editor/renderers/PlainTextRenderer.js` | Preferred public API |
| `MarkdownRenderer` | [#6](#example-06-rendering) | `src/editor/src/editor/renderers/MarkdownRenderer.js` | Preferred public API |
| `JsonRenderer` | [#6](#example-06-rendering) | `src/editor/src/editor/renderers/JsonRenderer.js` | Preferred public API |
| `EditorSecurityPolicy` | [#6](#example-06-rendering), [#38](#example-38-security) | `src/editor/src/editor/security/EditorSecurityPolicy.js` | Preferred public API |
| `TrustedEditorHtml` | [#38](#example-38-security) | `src/editor/src/editor/security/EditorSecurityPolicy.js` | Restricted public capability |
| `EditorAuthorizer` | [#36](#example-36-authentication-and-authorization) | `src/editor/src/editor/security/EditorAuthorizer.js` | Preferred public API |
| `EditorRateLimiter` | [#39](#example-39-rate-limiting) | `src/editor/src/editor/security/EditorRateLimiter.js` | Preferred public API |
| `EditorMetrics` | [#40](#example-40-metrics,-audit,-health,-and-diagnostics) | `src/editor/src/editor/observability/EditorMetrics.js` | Preferred public API |
| `EditorAudit` | [#40](#example-40-metrics,-audit,-health,-and-diagnostics) | `src/editor/src/editor/observability/EditorAudit.js` | Preferred public API |
| `EditorHealth` | [#40](#example-40-metrics,-audit,-health,-and-diagnostics) | `src/editor/src/editor/observability/EditorHealth.js` | Preferred public API |
| `EditorRealtimeBridge` | [#26](#example-26-realtime-using-rawsocketclient), [#41](#example-41-events) | `src/editor/src/editor/realtime/EditorRealtimeBridge.js` | Preferred Core realtime bridge |
| `ConnectionRegistry` | [#26](#example-26-realtime-using-rawsocketclient), [#27](#example-27-presence-and-remote-cursors) | `src/editor/src/editor/realtime/ConnectionRegistry.js` | Preferred public API |
| `EditorController` | [#17](#example-17-custom-http-controller) | `src/editor/src/editor/http/EditorController.js` | Preferred public API |
| `registerEditorRoutes` | [#16](#example-16-http-api) | `src/editor/src/editor/http/routes.js` | Preferred public API |
| `EditorServiceProvider` | [#11](#example-11-framework-service-provider) | `src/editor/src/editor/EditorServiceProvider.js` | Module provider; Foundation provider preferred in full framework |
| `RawEditor` | [#18](#example-18-minimal-browser-embed), [#19](#example-19-programmatic-raweditor-usage) | `src/editor/resources/assets/js/editor/RawEditor.js` | Preferred public Client API |
| `RawEditorState` | [#20](#example-20-raweditorstate) | `src/editor/resources/assets/js/editor/RawEditorState.js` | Preferred public Client API |
| `EditorRealtimeClient (compatibility)` | [#25](#example-25-realtime-using-the-compatibility-client) | `src/editor/resources/assets/js/editor/EditorRealtimeClient.js` | Compatibility API for direct sockets |
| `OfflineOperationQueue` | [#24](#example-24-offlineoperationqueue), [#26](#example-26-realtime-using-rawsocketclient) | `src/editor/resources/assets/js/editor/transport/OfflineOperationQueue.js` | Preferred public Client API |
| `ClientSchema` | [#8](#example-08-custom-mark), [#23](#example-23-clientschema) | `src/editor/resources/assets/js/editor/schema/ClientSchema.js` | Preferred public Client API |
| `EditorCommandChain` | [#22](#example-22-command-chaining) | `src/editor/resources/assets/js/editor/RawEditor.js` | Preferred public Client API |
| `EditorCodePreview` | [#18](#example-18-minimal-browser-embed) | `src/editor/resources/assets/js/editor/components/EditorCodePreview.js` | Preferred public Client API |
| `KeyedRenderer` | [#18](#example-18-minimal-browser-embed), [#34](#example-34-rawnode-reactive-integration) | `src/editor/resources/assets/js/editor/rendering/KeyedRenderer.js` | Internal Client API; do not import in applications |
| `MemoryEditorRepository` | [#1](#example-01-inspecting-the-public-api), [#2](#example-02-creating-a-document), [#9](#example-09-in-memory-standalone-editor), [#43](#example-43-testing) | `src/editor/src/editor/testing/MemoryEditorRepository.js` | Preferred Testing API |
| `MemoryEditorHistoryRepository` | [#1](#example-01-inspecting-the-public-api), [#2](#example-02-creating-a-document), [#9](#example-09-in-memory-standalone-editor), [#43](#example-43-testing) | `src/editor/src/editor/testing/MemoryEditorHistoryRepository.js` | Preferred Testing API |
| `MemoryEditorOutboxRepository` | [#1](#example-01-inspecting-the-public-api), [#2](#example-02-creating-a-document), [#9](#example-09-in-memory-standalone-editor), [#43](#example-43-testing) | `src/editor/src/editor/testing/MemoryEditorOutboxRepository.js` | Preferred Testing API |
| `FakeClock` | [#1](#example-01-inspecting-the-public-api), [#2](#example-02-creating-a-document), [#9](#example-09-in-memory-standalone-editor), [#43](#example-43-testing) | `src/editor/src/editor/testing/FakeClock.js` | Preferred Testing API |
| `DeterministicEditorIdGenerator` | [#1](#example-01-inspecting-the-public-api), [#2](#example-02-creating-a-document), [#9](#example-09-in-memory-standalone-editor), [#43](#example-43-testing) | `src/editor/src/editor/testing/DeterministicEditorIdGenerator.js` | Preferred Testing API |
| `FakeEditorTransport` | [#1](#example-01-inspecting-the-public-api), [#2](#example-02-creating-a-document), [#9](#example-09-in-memory-standalone-editor), [#43](#example-43-testing) | `src/editor/src/editor/testing/FakeEditorTransport.js` | Preferred Testing API |
| `EditorFactory` | [#1](#example-01-inspecting-the-public-api), [#2](#example-02-creating-a-document), [#9](#example-09-in-memory-standalone-editor), [#43](#example-43-testing) | `src/editor/src/editor/testing/EditorFactory.js` | Preferred Testing API |
| `createEditorTestHarness` | [#1](#example-01-inspecting-the-public-api), [#2](#example-02-creating-a-document), [#9](#example-09-in-memory-standalone-editor), [#43](#example-43-testing) | `src/editor/src/editor/testing/EditorFactory.js` | Preferred Testing API |
| `EditorAssertions` | [#1](#example-01-inspecting-the-public-api), [#2](#example-02-creating-a-document), [#9](#example-09-in-memory-standalone-editor), [#43](#example-43-testing) | `src/editor/src/editor/testing/EditorAssertions.js` | Preferred Testing API |
| `EditorKernel` | [#28](#example-28-enterprise-transactions-and-rebase), [#32](#example-32-extension-or-plugin), [#33](#example-33-editor-studio) | `src/editor/enterprise/EditorKernel.js` | Internal API / Application extension |
| `DocumentTree` | [#28](#example-28-enterprise-transactions-and-rebase) | `src/editor/enterprise/model/DocumentTree.js` | Internal API / Application extension |
| `EditorTransaction` | [#28](#example-28-enterprise-transactions-and-rebase) | `src/editor/enterprise/model/EditorTransaction.js` | Internal API / Application extension |
| `RebaseEngine` | [#28](#example-28-enterprise-transactions-and-rebase) | `src/editor/enterprise/collaboration/RebaseEngine.js` | Internal API / Application extension |
| `CommentService` | [#29](#example-29-comments) | `src/editor/enterprise/collaboration/CommentService.js` | Internal API / Application extension |
| `EditorialWorkflow` | [#31](#example-31-editorial-workflow) | `src/editor/enterprise/workflow/EditorialWorkflow.js` | Internal API / Application extension |
| `ExtensionRegistry` | [#32](#example-32-extension-or-plugin) | `src/editor/enterprise/extensions/ExtensionRegistry.js` | Internal API / Application extension |
| `PresenceService` | [#27](#example-27-presence-and-remote-cursors) | `src/editor/enterprise/realtime/PresenceService.js` | Internal API / Application extension |
| `EditorRealtimeGateway` | [#26](#example-26-realtime-using-rawsocketclient), [#27](#example-27-presence-and-remote-cursors), [#28](#example-28-enterprise-transactions-and-rebase) | `src/editor/enterprise/realtime/EditorRealtimeGateway.js` | Internal API / Application extension |
| `registerEditorRealtimeRoutes` | [#26](#example-26-realtime-using-rawsocketclient) | `src/editor/enterprise/realtime/registerEditorRealtimeRoutes.js` | Internal API / Application extension |
| `EditorTelemetry` | [#40](#example-40-metrics,-audit,-health,-and-diagnostics) | `src/editor/enterprise/observability/EditorTelemetry.js` | Internal API / Application extension |
| `EditorStudioServiceProvider` | [#33](#example-33-editor-studio), [#35](#example-35-rawnode-view-and-import-maps) | `src/editor/enterprise/providers/EditorStudioServiceProvider.js` | Internal API / Application extension |
| `RawSocketTransport` | [#26](#example-26-realtime-using-rawsocketclient) | `resources/assets/js/editor/enterprise/RawSocketTransport.js` | Browser import-map API / Application extension |
| `Enterprise EditorRealtimeClient` | [#26](#example-26-realtime-using-rawsocketclient) | `resources/assets/js/editor/enterprise/EditorRealtimeClient.js` | Browser import-map API / Application extension |
| `EditorStudioApplication` | [#33](#example-33-editor-studio), [#34](#example-34-rawnode-reactive-integration) | `resources/assets/js/editor/studio/EditorStudioApplication.js` | Browser import-map API / Application extension |
| `RawEditorStudioElement` | [#33](#example-33-editor-studio) | `resources/assets/js/editor/studio/RawEditorStudioElement.js` | Browser import-map API / Application extension |
| `StudioCommandRegistry` | [#33](#example-33-editor-studio) | `resources/assets/js/editor/studio/CommandRegistry.js` | Browser import-map API / Application extension |
| `EditorPluginHost` | [#33](#example-33-editor-studio) | `resources/assets/js/editor/studio/EditorPluginHost.js` | Browser import-map API / Application extension |

The machine-readable mapping is in [`API-MATRIX.json`](API-MATRIX.json).

## 26. Validation Status and Known Environment Requirements

Validation performed for this package:

- **95/95 Node and source-contract test records passed across 88 test files.**
- All 45 catalog entries are represented.
- Public Core/Client/Testing imports were loaded through the current package exports.
- **398 JavaScript/ESM files were syntax-checked.**
- Zero npm dependencies are declared.
- Complete application contract tests passed.
- No browser success is inferred from Node tests.
- No real RawMongo, Redis, HTTP listener, WebSocket listener, or browser was available for deployment validation.

Known source-backed caveats:

- `EditorEngine` currently shadows its prototype `history()` method with the `history` repository property. Use `RevisionService`/`editor.history` until fixed in Core.
- `FakeClock.now()` is numeric; pass a Date-returning clock wrapper for deterministic document timestamps.
- Core unsafe URLs fall back to `#`; Enterprise safe rendering falls back to `''`.
- In-memory document version starts at `0`.
- Outbox processing requires `EditorOutboxWorker.start()`.
- Enterprise/Studio server imports are application-local in this release.

See [`VALIDATION.md`](VALIDATION.md) and [`VALIDATION.json`](VALIDATION.json) after running the included validator.

## 27. Final Usage Checklist

- [x] 1. ['Latest source audited before examples', 'Canonical and legacy APIs separated', 'Core/Client/Enterprise/Studio separated', 'Documented imports resolve in their declared runtime', 'Documented methods exist', 'Configuration keys are source-backed', 'Command signatures are exact', '60-second standalone example included', 'Framework quick start included', 'Document creation demonstrated', 'Normalization demonstrated', 'Every public operation demonstrated', 'Conflict handling demonstrated', 'HTML/text/Markdown/JSON rendering demonstrated', 'Custom server block demonstrated', 'Custom client schema demonstrated', 'Custom mark demonstrated', 'Memory persistence demonstrated', 'RawMongo persistence demonstrated', 'Migrations/indexes demonstrated', 'Manager/document handle demonstrated', 'Provider bindings documented', 'HTTP routes demonstrated', 'ETag/preconditions documented', '<raw-editor> demonstrated', 'Programmatic client demonstrated', 'RawEditorState reconciliation demonstrated', 'Offline queue demonstrated', 'Native WebSocket labeled compatibility', 'RawSocketClient used for preferred Enterprise path', 'No duplicate WebSocket created', 'Presence demonstrated', 'Remote-cursor integration provided for browser validation', 'Concurrent transactions demonstrated', 'Rebase demonstrated', 'Comments demonstrated', 'Revisions/diff demonstrated', 'Restore demonstrated', 'Workflow demonstrated', 'Extensions demonstrated', 'Studio integration demonstrated', 'Reactive does not own the editor canvas', 'RNV/import maps demonstrated', 'Auth/Access enforced server-side', 'Tenant isolation tested', 'Security failures demonstrated', 'Rate limiting demonstrated', 'Events/outbox demonstrated', 'Metrics/audit/health/diagnostics demonstrated', 'Every current Editor command documented', 'Testing utilities demonstrated', 'Error classes/codes mapped', 'Graceful shutdown demonstrated', 'Article app complete', 'Enterprise Studio app complete', 'Prerequisites/run commands provided', 'Expected results provided', 'Verification steps provided', 'Browser results not falsely claimed', 'Deployment requirements identified', 'No external dependency introduced', 'Current Editor Core not modified for convenience', 'No invented API in guide', 'No placeholder code in generated examples', 'How and why explained']

Unchecked items are deployment/browser validations rather than missing source. The reusable source, tests, configuration, and exact payloads are under [`examples/editor/`](examples/editor/README.md).
