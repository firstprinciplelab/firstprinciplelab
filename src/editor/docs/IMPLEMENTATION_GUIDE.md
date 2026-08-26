# 1. Full Proposed Directory Structure

```text
src/editor/
├── EditorServiceProvider.js
├── application/
│   ├── EditorContext.js
│   ├── EditorManager.js
│   ├── EditorOutboxWorker.js
│   ├── EditorUnitOfWork.js
│   └── KeyedMutex.js
├── config/EditorConfig.js
├── console/
├── core/
├── history/
├── http/
├── observability/
├── protocol/
├── realtime/
├── renderers/
├── security/
├── storage/
└── testing/
resources/assets/js/editor/
├── components/EditorCodePreview.js
├── rendering/
├── schema/
├── transport/
├── EditorRealtimeClient.js
├── RawEditor.js
├── RawEditorState.js
├── operations.js
└── index.js
config/editor.js
database/migrations/20260714000000_upgrade_editor_enterprise.js
types/editor/
tests/editor/
integration/install-editor-upgrade.mjs
```

Framework-owned deterministic infrastructure lives in `src/editor`. Application blocks, marks, policies, and renderers remain userland services tagged into the container.

# 2. Architecture Overview

The HTTP/WebSocket/console boundaries create one trusted `EditorContext`. The engine authorizes through one policy surface, delegates mutation consistency to `EditorUnitOfWork`, persists through RawMongo adapters, and publishes committed effects through the outbox. The client keeps committed and optimistic state separate.

The complete flow and non-blocking guarantees are documented in `ARCHITECTURE.md`.

# 3. Core Implementation Steps

## Install the exact implementation

**File**: integration/install-editor-upgrade.mjs  
**Anchor**: Locate this exact state:

```text
The enterprise bundle has been extracted outside the RawNode framework root.
```

**Action**: Execute it in plan mode before applying it:

**Payload**:

```bash
node integration/install-editor-upgrade.mjs --root /path/to/rawnode --json
node integration/install-editor-upgrade.mjs --root /path/to/rawnode --apply --with-tests
```

The installer copies the exact implementation payloads. Manual package and provider anchors are recorded in `UPGRADE.md`.

## DI container

`EditorServiceProvider` binds configuration, compiled schema, repositories, outbox, cache, metrics, audit, authorizer, rate limiter, renderers, protocol, unit of work, engine, manager, realtime bridge, outbox worker, and console commands. Tagged `editor.block`, `editor.mark`, and `editor.extension` services are compiled deterministically.

## MVC and fluent application API

The HTTP controller maps requests to the engine. `app.editor()` returns the manager; `app.editor(id, context)` returns a fluent document handle supporting create, get, apply, save, delete, render, history, revisions, and restore.

## Routing and middleware

Existing routes remain. Additive routes expose create/delete, v2 operations, replay, history, revisions, restore, and health. Authentication and policy decisions are transport-independent and can still be combined with RawNode route middleware.

## Bootstrap and lifecycle

Providers register synchronously, then boot routes/realtime/outbox asynchronously. Teardown closes the outbox worker, detaches realtime listeners, and closes engine resources.

## Event system and queues

The outbox records `editor:document:updated` after the document commit. The worker dispatches through RawNode Events and retries failures with bounded exponential delay. Immediate in-process events remain compatibility signals rather than correctness dependencies.

## CLI

Commands use RawNode Console signatures and container tags. They cover doctor, inspect, history, restore, export, import, schema migration, compaction, pruning, and generators.

## Facades and helpers

The existing resolved engine remains valid. `app.editor()` adds Laravel-like fluency without requiring global mutable state.

# 4. Optimizations & Production Hardening

- Compare-and-swap writes and compound unique identities prevent lost updates.
- Leases and recent-operation recovery repair interrupted fallback commits.
- Block render caching and streaming output reduce repeated work and peak memory.
- Request, metadata, operation, document, render, replay, realtime, and offline limits prevent unbounded memory growth.
- Tenant/workspace scope is part of every persistent, cache, history, outbox, and realtime identity.
- Trusted server context owns actor and audit identity.
- Structured errors provide stable status/code/retry metadata.
- Metrics avoid high-cardinality user/document labels.
- Health distinguishes repository, history, outbox, schema, realtime, and cache readiness.

# 5. Modularity & DX

- Tagged extensions eliminate hardcoded application scanning in production.
- First-party declarations cover server, client, config, and testing surfaces.
- Memory repositories, fake clock, deterministic IDs, factory, assertions, and fake transport support fast isolated tests.
- Generators scaffold blocks, marks, and policies.
- The compatibility profile permits incremental adoption; the production profile fails closed.

# 6. Advanced Features Roadmap

The delivered foundation supports optional workflow, comments, suggestions, review states, immutable publishing, asset blocks, localization, search indexing, and a future operation-transform or CRDT collaboration driver. These features should remain separate extensions rather than increasing the default hot path.

# 7. Benchmarking & Validation Plan

The included validation checks syntax, strict declarations, compatibility, operation invariants, 50-writer contention, exactly-once retries, stale leases, post-CAS recovery, tenant isolation, schema migration, security, HTTP contracts, package exports, realtime teardown, client rebase/offline behavior, installer behavior, and test utilities.

Deployment validation should add:

- RawMongo replica-set transaction and fallback tests;
- multi-process and multi-host contention;
- real Redis cache/outbox/realtime fanout;
- browser IME, selection, clipboard, mobile, and accessibility runs;
- event-loop delay, heap, CPU, render, replay, and fanout benchmarks; and
- failure injection during reserve, CAS, revision, outbox, acknowledgement, reconnect, and shutdown.
