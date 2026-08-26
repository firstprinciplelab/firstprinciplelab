

You are the Lead Architect, Principal Maintainer, and Documentation Author for **RawNode Editor**.

Using the **latest uploaded source code as the sole source of truth**, create the definitive usage guide, cookbook, examples suite, and integration handbook for RawNode Editor—from the smallest standalone example to a complete production-grade, multi-tenant, realtime, offline-capable enterprise Editor Studio.

The authoritative files include:

* `rawnode-src-editor-full-code.txt`
* `rawnode-resources-assets-js-editor-full-code.txt`
* `editor.enterprise.js`
* `editor.js`
* the latest `EditorServiceProvider`
* the latest Foundation integration
* the current package exports
* the current browser import map
* the current migrations
* the current HTTP and WebSocket routing systems
* all current Editor tests, type declarations, benchmarks, validation reports, examples, and documentation

The filename `rawnode-resources-assets-js-editor-full-code.xt` is a typo. Use the latest uploaded `.txt` file.

Do not rely on remembered APIs, earlier uploads, generic editor conventions, or APIs from Gutenberg, ProseMirror, Lexical, Tiptap, CKEditor, Editor.js, or another framework.

Every import, constructor, method, option, route, event, operation, binding, return shape, configuration key, and command must be verified against the latest source.

# Primary Objective

Produce a complete, progressive body of **real RawNode Editor usage examples** covering:

```text
RawNode Editor Core
RawNode Editor Client
RawNode Editor Enterprise
RawNode Editor Studio
RawNode Framework integration
RawMongo persistence
HTTP integration
WebSocket and RawSocketClient integration
Offline operation handling
Collaboration
Comments
Revisions
Workflow
Extensions
Security
Authorization
Multi-tenancy
Observability
Console commands
Testing
Production deployment
```

The result must teach a developer:

1. what each layer does;
2. which layer they need;
3. how to install or expose it;
4. how to configure it;
5. how to create and mutate documents;
6. how to render and publish documents;
7. how to embed the browser editor;
8. how to add persistence;
9. how to add realtime collaboration;
10. how to operate the system safely in production.

Do not merely list APIs.

Build a **progressive learning path**, a **task-oriented cookbook**, and at least **two complete applications**.

# Non-Negotiable Constraints

* Use modern ESM throughout.
* Use primitive Node.js and existing RawNode modules only.
* Do not add npm dependencies.
* Do not use React, Vue, Svelte, Alpine, jQuery, Bootstrap, Tailwind, or another frontend framework.
* Do not use a third-party editor.
* Do not introduce a build-tool requirement.
* Do not invent package exports or browser aliases.
* Do not use internal paths when a public package export or canonical RawNode alias exists.
* Do not show deprecated APIs as the preferred approach.
* Do not mix compatibility APIs, Core APIs, Enterprise APIs, and Studio APIs without clearly identifying the boundary.
* Do not claim that an example was executed unless it was actually executed.
* Do not claim a browser scenario passed when it has not been tested in a real browser.
* Do not use placeholders, pseudocode, incomplete methods, or comments such as “implementation omitted.”
* Do not silently assume RawMongo, Redis, WebSocket, Auth, Access, View, or import-map bindings exist.
* Do not expose real secrets or recommend committing them.
* Do not make browser-supplied actor, tenant, workspace, authorization, version, or timestamp data authoritative.
* Preserve the zero-dependency philosophy of RawNode.

# Source Canonicalization Requirement

The uploaded source may contain:

* canonical files;
* compatibility files;
* previous enterprise overlays;
* directories named `pre-*`;
* copied files;
* old examples;
* transitional exports;
* legacy native-WebSocket implementations;
* newer RawSocketClient integrations.

Before producing examples, determine which files are active through:

1. package exports;
2. package imports;
3. service-provider bindings;
4. import-map entries;
5. HTTP route registration;
6. WebSocket route registration;
7. public `index.js` files;
8. tests that import the implementation;
9. current framework provider resolution.

Do not use a file merely because its name looks correct.

Explicitly classify every important surface as:

| Surface                      | Classification                              |
| ---------------------------- | ------------------------------------------- |
| Preferred public API         | Use in normal documentation                 |
| Framework alias              | Use inside RawNode applications             |
| Browser import-map API       | Use in `.rnv` browser examples              |
| Compatibility API            | Document separately                         |
| Standalone fallback          | Use only when framework services are absent |
| Internal API                 | Avoid in application examples               |
| Deprecated                   | Migration examples only                     |
| Inactive or pre-upgrade copy | Do not use                                  |

# Required Layer Separation

Every example must state which runtime layer it uses.

## Layer A — Editor Core

Headless, server-side functionality such as:

* schemas;
* documents;
* operations;
* engine;
* manager;
* document handles;
* repositories;
* rendering;
* history;
* revisions;
* protocol;
* security;
* metrics;
* audit;
* health.

## Layer B — Editor Client

Browser functionality such as:

* `<raw-editor>`;
* `RawEditor`;
* `RawEditorState`;
* browser operations;
* `EditorCommandChain`;
* `ClientSchema`;
* `OfflineOperationQueue`;
* selection and rendering;
* realtime client;
* code preview.

## Layer C — Editor Enterprise

Additive functionality such as:

* enterprise document model;
* transactions;
* rebase;
* comments;
* workflow;
* extensions;
* protocol versioning;
* safe rendering;
* telemetry;
* realtime adapters;
* enterprise testing utilities.

## Layer D — Editor Studio

The complete application integration such as:

* Studio page;
* Studio controller;
* Studio service provider;
* `.rnv` layout;
* browser shell;
* import-map aliases;
* HTTP route;
* WebSocket namespace and routes;
* comments UI;
* revisions UI;
* workflow UI;
* collaboration UI.

Do not present one layer’s API as if it were automatically available in another.

# API Verification Matrix

Before the examples, produce a verified matrix with these columns:

| Symbol or feature | Canonical source file | Public import | Runtime | Prerequisites | Stability |
| ----------------- | --------------------- | ------------- | ------- | ------------- | --------- |

Include at least:

* `EditorEngine`
* `EditorSchema`
* `createDefaultEditorSchema`
* `createEditorDocument`
* `normalizeEditorDocument`
* `applyEditorOperation`
* `applyEditorOperationDetailed`
* `EditorManager`
* `EditorDocumentHandle`
* `EditorRepository`
* `RawMongoEditorRepository`
* `EditorHistoryRepository`
* `RawMongoEditorHistoryRepository`
* `EditorOutboxRepository`
* `RawMongoEditorOutboxRepository`
* `EditorCacheRepository`
* `EditorUnitOfWork`
* `EditorOutboxWorker`
* `EditorProtocol`
* `RevisionService`
* `DiffService`
* all renderers
* `EditorSecurityPolicy`
* `EditorAuthorizer`
* `EditorRateLimiter`
* `EditorMetrics`
* `EditorAudit`
* `EditorHealth`
* `EditorRealtimeBridge`
* `registerEditorRoutes`
* `RawEditor`
* `RawEditorState`
* `EditorRealtimeClient`
* `OfflineOperationQueue`
* `ClientSchema`
* `EditorCommandChain`
* browser operations
* `RawSocketTransport`
* Studio runtime creation
* enterprise kernel
* extension registry
* comments service
* workflow service
* enterprise protocol
* Studio provider
* Studio controller

When duplicate names exist in Core and Enterprise, explain the distinction explicitly.

# Import Strategy

For each relevant API, document the correct import style.

## Framework server imports

Prefer canonical RawNode aliases such as:

```js
import {
  EditorEngine,
  createEditorDocument,
} from '#editor';
```

Only use this when the current package import map actually defines it.

## Published package imports

Show the current package-export form, for example:

```js
import {
  EditorEngine,
} from 'rawnode/editor';
```

Use the exact current package specifier.

## Browser imports

Use verified browser import-map aliases.

For example:

```js
import {
  RawEditor,
  RawEditorState,
} from '#editor-client';
```

This is illustrative only.

Inspect the real import map and enterprise Editor import-map helper, then use the actual aliases.

## Internal imports

Use relative internal imports only in:

* module-internal examples;
* direct source tests;
* migration examples where no public export exists.

Label them as internal and unsuitable for normal application code.

# Example Quality Contract

Every example must contain all of the following:

### Purpose

Explain what the example proves.

### Level

Classify it as:

* Beginner
* Intermediate
* Advanced
* Production
* Enterprise

### Runtime

Identify:

* Node server
* browser
* RawNode framework
* standalone module
* HTTP
* WebSocket
* console
* test

### Prerequisites

List required services, bindings, migrations, environment variables, and routes.

### Exact file structure

Show all files used by the example.

### Complete code

Provide the complete content of every file.

### Run commands

Provide exact commands.

### Expected result

Show expected output, HTTP response, browser behavior, database result, or event sequence.

### Execution flow

Explain the path through the Editor system.

### Failure behavior

Explain expected behavior for invalid input, conflicts, unavailable services, and cancellation.

### Cleanup

Close engines, workers, subscriptions, sockets, timers, repositories, and test resources.

### Production notes

Explain what must change before deployment.

### Verification

Provide a corresponding `node:test` test or a precise manual-browser validation procedure.

# Required Progressive Example Ladder

Create examples in the following progression.

## Example 1 — Inspecting the Public API

Show how to import the package and inspect its public surface without instantiating infrastructure.

Cover:

* Core package;
* browser package;
* testing package;
* configuration package;
* enterprise package where publicly exported.

Verify every import resolves.

## Example 2 — Creating a Document

Create a simple document with:

* title;
* paragraph;
* heading;
* quote;
* code block;
* image block where supported;
* metadata.

Use `createEditorDocument()` and the default schema.

Explain:

* stable document ID;
* block IDs;
* version;
* schema version;
* normalization;
* timestamps;
* unknown blocks.

## Example 3 — Normalizing Existing Data

Show normalization of:

* a valid document;
* missing IDs;
* malformed block data;
* unknown custom block;
* old document shape.

Show the exact normalized result.

Explain what is preserved, rejected, or rewritten.

## Example 4 — Applying Operations

Demonstrate every currently supported operation type.

At minimum, inspect and cover operations equivalent to:

* update block;
* insert block;
* remove block;
* move block;
* replace document;
* set metadata;
* set title;
* any Enterprise transaction operations present in the latest source.

For every operation, show:

* operation ID;
* document ID;
* base version;
* actor context;
* resulting version;
* inverse operation where supported;
* conflict behavior.

## Example 5 — Conflict Detection

Create two operations from the same base version.

Show:

* the first succeeding;
* the second failing as stale;
* the exact error class and code;
* how the client should reload, rebase, or retry;
* why blindly resubmitting is unsafe.

## Example 6 — Rendering

Render the same document as:

* HTML;
* plain text;
* Markdown;
* JSON.

Explain:

* safe escaping;
* trusted HTML;
* URL policy;
* unknown block output;
* published-content rendering;
* why the browser editor runtime is unnecessary on published pages.

## Example 7 — Custom Server Block

Register a complete custom block such as:

```text
acme.callout
```

Include:

* schema normalization;
* validation;
* plain-text rendering;
* HTML rendering;
* Markdown rendering where supported;
* metadata;
* unknown-version handling;
* tests.

Use the real `EditorSchema` registration API.

## Example 8 — Custom Mark

Register a custom inline mark using the real mark API.

Show:

* server schema registration;
* client schema registration if required;
* safe HTML rendering;
* plain-text behavior;
* browser editing behavior;
* round-trip serialization.

## Example 9 — In-Memory Standalone Editor

Build a complete standalone Editor engine using current memory testing repositories.

Include:

* engine creation;
* document creation;
* retrieval;
* operation application;
* history;
* rendering;
* health;
* shutdown.

Use only publicly exported testing utilities.

## Example 10 — EditorManager and DocumentHandle

Show the recommended higher-level API.

Cover all current methods exposed by:

* `EditorManager`;
* `EditorDocumentHandle`.

Demonstrate:

* opening a document;
* creating when missing;
* reading;
* updating;
* rendering;
* history;
* restore;
* refresh;
* context propagation.

Do not invent convenience methods.

## Example 11 — Framework Service Provider

Show complete RawNode framework integration.

Include:

* provider registration;
* configuration;
* resolving `editor`;
* resolving `editor.manager`;
* application helper usage;
* health;
* diagnostics;
* metrics;
* boot;
* shutdown.

Explain all Editor bindings exposed by the current provider.

## Example 12 — Configuration Profiles

Show:

* compatibility profile;
* enterprise profile;
* production profile;
* strict profile if available.

Include:

* `config/editor.js`;
* enterprise Editor configuration;
* `.env.example`;
* validation;
* redacted diagnostics.

Explain every configuration category actually present in the source.

## Example 13 — RawMongo Persistence

Build a complete persistent setup using RawMongo.

Include:

* database configuration;
* runtime configuration;
* document repository;
* history repository;
* outbox repository;
* migrations;
* indexes;
* connection lifecycle;
* operation persistence;
* revision persistence;
* idempotency.

Do not assume Mongoose APIs.

Use the exact current RawMongo repository constructors and methods.

## Example 14 — Migrations

Explain and demonstrate:

* fresh-install migrations;
* enterprise upgrade migration;
* document indexes;
* operation identity index;
* revision timeline index;
* outbox indexes;
* schema migration command.

Provide exact migration commands and expected collections.

## Example 15 — Cache and Outbox

Show:

* `EditorCacheRepository`;
* cache invalidation after mutation;
* outbox record creation;
* outbox worker;
* retry;
* failure;
* graceful shutdown;
* invocation-aware background startup.

Clearly distinguish:

* durable Editor state;
* cache;
* outbox;
* transient events.

## Example 16 — HTTP API

Create a complete HTTP example using the current RawNode HTTP router.

Cover the real routes exposed by `registerEditorRoutes()`.

Include:

* controller registration;
* request context;
* content negotiation;
* JSON request body;
* ETag;
* `If-Match`;
* stale-version response;
* 404;
* validation errors;
* payload limits;
* authentication;
* authorization.

Provide `curl` commands for every endpoint.

## Example 17 — Custom HTTP Controller

Show direct controller usage without automatic route registration.

Use:

* `EditorController`;
* `editorContextFromRequest`;
* request reader;
* response helpers;
* structured Editor errors.

Show how to integrate custom middleware.

## Example 18 — Minimal Browser Embed

Create a complete `.rnv` page containing:

```html
<raw-editor document-id="demo"></raw-editor>
```

Include:

* layout;
* import map;
* module preload;
* browser script;
* styles;
* HTTP route;
* page controller;
* Editor API endpoint.

The example must run without a frontend build step.

## Example 19 — Programmatic RawEditor Usage

Show imperative use of the browser API.

Cover methods that actually exist, such as:

* setting a document;
* reading state;
* applying a transaction;
* saving;
* changing readonly mode;
* disposal.

Verify method names against the latest `RawEditor` implementation.

## Example 20 — RawEditorState

Demonstrate:

* base document;
* optimistic operations;
* pending operations;
* acknowledgement;
* rejection;
* recomputation;
* duplicate operation detection;
* error state;
* subscribers;
* cleanup.

Include a test proving state reconciliation.

## Example 21 — Browser Operation Helpers

Demonstrate every public client operation helper.

Cover:

* operation creation;
* temporary IDs;
* base version;
* local application;
* inverse generation;
* acknowledgement reconciliation;
* retry safety.

## Example 22 — Command Chaining

Demonstrate `EditorCommandChain` using only methods actually present.

Show:

* a successful chain;
* conditional command execution;
* async commands where supported;
* failure behavior;
* transaction grouping.

## Example 23 — ClientSchema

Register matching client renderers for custom blocks and marks.

Show:

* `registerBlock`;
* `registerMark`;
* duplicate behavior;
* `compile`;
* element creation;
* incremental update;
* unknown block fallback.

Explain why server and client schema definitions must agree.

## Example 24 — OfflineOperationQueue

Build a durable offline example.

Cover:

* enqueue;
* inspect;
* replay;
* acknowledge;
* reject;
* maximum items;
* maximum bytes;
* persistence;
* reload recovery;
* unrecoverable conflict;
* cleanup.

Use the actual storage adapter implemented by the client package.

## Example 25 — Realtime Using the Compatibility Client

Document the current native-WebSocket compatibility path separately.

Clearly label:

* when it is used;
* its limitations;
* event names;
* reconnection behavior;
* queue behavior;
* migration path to RawSocketClient.

Do not present it as the preferred enterprise integration when the RawSocket transport is available.

## Example 26 — Realtime Using RawSocketClient

Create the recommended realtime example.

Use:

* RawSocketClient;
* RawSocket transport adapter;
* Editor realtime client;
* the current WebSocket namespace;
* backend WebSocket routes;
* frontend routing where supported;
* required acknowledgements;
* reconnect;
* operation replay;
* listener cleanup.

Do not create a second WebSocket.

Show the complete event flow.

## Example 27 — Presence and Remote Cursors

Create a two-client example showing:

* document join;
* presence snapshot;
* user joined;
* user left;
* local cursor;
* remote cursor;
* selection payload;
* throttling;
* disconnect cleanup.

Include payload limits and authorization.

## Example 28 — Enterprise Transactions and Rebase

Use the current enterprise transaction and rebase APIs.

Demonstrate:

* local transaction;
* remote transaction;
* concurrent edits;
* deterministic rebase;
* acknowledgement;
* canonical version;
* rejected transaction;
* recovery.

Do not call the algorithm CRDT or OT unless the source actually implements those semantics.

## Example 29 — Comments

Use the current comments service.

Demonstrate:

* creating a thread;
* replying;
* resolving;
* reopening;
* authorization;
* document and tenant scope;
* comment events;
* invalid anchors;
* tests.

## Example 30 — Revisions and Diff

Demonstrate:

* operation history;
* revision creation;
* cursor-based revision listing;
* revision comparison;
* diff output;
* restore;
* version increase;
* audit event;
* invalid restore.

## Example 31 — Editorial Workflow

Use the current workflow implementation.

Cover actual states and transitions.

Demonstrate:

* draft;
* review;
* approval;
* publishing or the equivalent supported states;
* transition authorization;
* invalid transition;
* workflow events;
* audit;
* multi-tenant context.

Do not invent workflow states not present in the source without clearly labeling them as application extensions.

## Example 32 — Extension or Plugin

Create a complete Editor extension using the real extension API.

Include:

* extension identity;
* version;
* server registration;
* client registration;
* block;
* mark;
* command;
* renderer;
* Studio contribution if supported;
* configuration;
* health;
* disposal;
* tests.

Explain trusted-code requirements.

## Example 33 — Editor Studio

Create a complete Studio page using:

* Studio provider;
* Studio controller;
* `.rnv` layout;
* import map;
* Studio runtime;
* `RawEditor`;
* toolbar;
* inspector;
* outline;
* connection status;
* save state;
* comments;
* revisions;
* workflow.

Use only current Studio exports and APIs.

Do not invent UI components that are not implemented. Build missing application UI from current primitives when necessary and label it as application code.

## Example 34 — RawNode Reactive Integration

Show how the Studio shell can use RawNode Reactive while `RawEditor` owns the editable canvas.

Use verified imports such as:

```js
import {
  signal,
  computed,
  effect,
  batch,
} from '#reactivity';

import domx from '#domx';
```

Demonstrate:

* connection state;
* toolbar state;
* active document;
* sidebar visibility;
* comments count;
* pending operations count;
* cleanup.

Do not let the reactive renderer independently replace the editor-owned canvas.

## Example 35 — RawNode View and Import Maps

Show:

* `.rnv` layout;
* `@importmap`;
* `@importmapPreload`;
* current Editor aliases;
* current Reactive aliases;
* client module loading;
* production import-map validation.

Explain the difference between:

* server `#editor`;
* browser Editor alias;
* package export;
* relative asset URL.

## Example 36 — Authentication and Authorization

Integrate RawNode Auth and Access.

Demonstrate abilities equivalent to:

```text
editor.document.view
editor.document.create
editor.document.update
editor.document.comment
editor.document.review
editor.document.publish
editor.document.restore
editor.document.export
```

Use actual APIs supported by the uploaded Auth and Access modules.

Show enforcement at:

* HTTP;
* WebSocket;
* engine/service;
* console where relevant.

Do not trust browser permissions.

## Example 37 — Multi-Tenancy

Create a tenant- and workspace-scoped example.

Show:

* context creation;
* repository queries;
* unique document identity;
* HTTP route;
* WebSocket room;
* comments;
* revisions;
* workflow;
* audit.

Include a test proving one tenant cannot access another tenant’s document.

## Example 38 — Security

Create examples for:

* safe text;
* safe URLs;
* disabled raw HTML;
* explicit trusted HTML;
* oversized document;
* oversized block;
* oversized operation;
* blocked prototype keys;
* actor impersonation rejection;
* stale version;
* operation-ID collision;
* unauthorized mutation;
* unsafe protocol URL.

Show exact error classes and codes.

## Example 39 — Rate Limiting

Demonstrate:

* per-actor limits;
* per-document limits;
* HTTP limits;
* WebSocket limits;
* retry-after behavior;
* metrics;
* cleanup.

Use the current `EditorRateLimiter` API.

## Example 40 — Metrics, Audit, Health, and Diagnostics

Show:

* metrics snapshot;
* Prometheus output;
* audit events;
* health checks;
* diagnostics;
* readiness;
* degraded state;
* repository failure;
* realtime unavailable;
* redaction.

Use current provider bindings.

## Example 41 — Events

Show all meaningful Editor events that the current implementation emits.

For each event document:

* exact name;
* payload;
* timing;
* delivery guarantee;
* redaction;
* listener cleanup.

Provide a complete RawNode Events integration.

## Example 42 — Console Commands

Document every current Editor command.

Include commands such as those actually found in the source:

```text
editor:doctor
editor:inspect
editor:history
editor:restore
editor:export
editor:import
editor:migrate-schema
editor:compact
editor:prune
make:editor-block
make:editor-mark
make:editor-policy
```

Use exact signatures.

For each command show:

* purpose;
* arguments;
* options;
* output;
* JSON mode;
* failure behavior;
* required services;
* boot profile.

Finite Editor commands must not start HTTP, WebSocket, TCP, UDP, Unified, outbox workers, or watchers.

## Example 43 — Testing

Create examples using current Editor testing utilities:

* memory repositories;
* fake clock;
* deterministic IDs;
* fake transport;
* Editor factory;
* Editor test harness;
* Editor assertions.

Provide tests for:

* document creation;
* operation conflicts;
* rendering safety;
* RawMongo adapter contract;
* HTTP ETag;
* WebSocket acknowledgement;
* offline replay;
* comments;
* workflow;
* tenant isolation;
* cleanup.

## Example 44 — Error Handling

Create a centralized error-handling guide.

Map:

| Error class | Error code | HTTP status | WebSocket response | Client behavior |
| ----------- | ---------- | ----------: | ------------------ | --------------- |

Cover all current Editor error classes.

Show development versus production error output.

## Example 45 — Graceful Shutdown

Show correct cleanup of:

* Editor engine;
* outbox worker;
* repositories;
* RawMongo client;
* realtime bridge;
* RawSocketClient;
* browser listeners;
* observers;
* timers;
* offline queue;
* provider.

Prove shutdown is idempotent.

# Complete Application A — Article Editor

Build a complete, runnable beginner-to-intermediate application.

It must include:

```text
app/
├── Http/
│   └── Controllers/
│       ├── ArticleEditorController.js
│       └── ArticleApiController.js
├── Models/
│   └── Article.js
├── Providers/
│   └── ArticleEditorServiceProvider.js
config/
├── editor.js
└── importmap.js
database/
└── migrations/
resources/
├── views/
│   ├── layouts/
│   │   └── editor.rnv
│   └── articles/
│       ├── edit.rnv
│       └── show.rnv
└── assets/
    ├── css/
    │   └── article-editor.css
    └── js/
        └── article-editor.js
routes/
├── web.js
└── ws.js
tests/
└── article-editor.test.js
```

The application must demonstrate:

* create article document;
* edit;
* autosave;
* render published HTML;
* RawMongo persistence;
* revision history;
* conflict response;
* custom callout block;
* browser embed;
* tests.

# Complete Application B — Enterprise Collaborative Documentation Studio

Build a complete, runnable production-oriented application.

It must demonstrate:

* Editor Studio;
* RawMongo persistence;
* enterprise protocol;
* RawSocketClient;
* backend WebSocket routing;
* frontend WebSocket routing;
* acknowledgements;
* offline operation queue;
* reconnect replay;
* presence;
* remote cursors;
* comments;
* revisions;
* diff;
* restore;
* workflow;
* tenant and workspace isolation;
* Auth and Access;
* outbox;
* Redis fanout where supported;
* metrics;
* health;
* audit;
* structured errors;
* graceful shutdown.

Provide its complete directory tree and every required file.

# Example Directory Deliverable

Organize all examples into a reusable suite:

```text
examples/editor/
├── README.md
├── 00-api-surface/
├── 01-document-basics/
├── 02-operations/
├── 03-renderers/
├── 04-custom-schema/
├── 05-memory-engine/
├── 06-framework-provider/
├── 07-rawmongo/
├── 08-http-api/
├── 09-browser-embed/
├── 10-client-state/
├── 11-offline/
├── 12-realtime/
├── 13-collaboration/
├── 14-comments/
├── 15-revisions/
├── 16-workflow/
├── 17-security/
├── 18-tenancy/
├── 19-observability/
├── 20-testing/
├── article-editor/
└── enterprise-studio/
```

Every directory must contain:

```text
README.md
source files
tests
.env.example where needed
run instructions
expected output
```

# Documentation Style

The examples must be educational rather than merely declarative.

For important code, explain:

* why the API exists;
* what owns the state;
* what runs on the server;
* what runs in the browser;
* what is persisted;
* what is optimistic;
* what is authoritative;
* how cleanup works;
* where security is enforced;
* what the performance tradeoff is.

Avoid unexplained code dumps.

Do not repeatedly explain obvious JavaScript syntax.

# Preferred Versus Compatibility Guidance

Where multiple implementations exist, include a table:

| Use case | Preferred API | Compatibility API | Reason |
| -------- | ------------- | ----------------- | ------ |

At minimum, resolve:

* direct engine versus manager;
* Core protocol versus enterprise protocol;
* native WebSocket client versus RawSocket transport;
* basic `<raw-editor>` versus Studio runtime;
* direct routes versus Studio provider;
* memory repositories versus RawMongo repositories;
* best-effort events versus outbox;
* direct browser asset path versus import-map alias.

# Accuracy Labels

Label every example with one of:

* **Source-verified** — API exists in the current source.
* **Test-verified** — covered by current automated tests.
* **Executed in this response** — actually run successfully.
* **Integration example** — source-accurate but requires the full application.
* **Deployment validation required** — requires real RawMongo, Redis, browser, or network environment.
* **Compatibility example** — preserved but not preferred.
* **Application extension** — built on top of public APIs, not part of Editor Core.

Never mark an unexecuted example as tested.

# Browser Validation

For browser examples, provide a manual validation table covering:

* loading;
* initial document;
* editing;
* caret behavior;
* selection;
* IME composition;
* paste;
* keyboard navigation;
* offline;
* reconnect;
* duplicate listener prevention;
* mobile layout;
* accessibility;
* cleanup after navigation.

Do not claim these scenarios pass solely because the code compiles.

# Production Deployment Guide

Conclude with a real deployment guide covering:

* environment variables;
* production configuration;
* migrations;
* index verification;
* RawMongo connectivity;
* Redis connectivity where used;
* Auth and Access;
* WebSocket origins;
* payload limits;
* rate limits;
* trusted HTML;
* CSP;
* metrics;
* logs;
* audit;
* outbox worker ownership;
* multi-node fanout;
* health endpoints;
* graceful shutdown;
* backups;
* revision retention;
* schema migrations;
* rollback;
* staging validation.

Include a production readiness matrix:

| Concern | Development | Production | Verification |
| ------- | ----------- | ---------- | ------------ |

# Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical API Map**
2. **Core, Client, Enterprise, and Studio Boundaries**
3. **Installation and Runtime Prerequisites**
4. **Verified Imports and Package Exports**
5. **Configuration Reference by Example**
6. **Beginner Examples**
7. **Intermediate Server Examples**
8. **Rendering and Schema Examples**
9. **Persistence and RawMongo Examples**
10. **Framework and Service-Provider Examples**
11. **HTTP API Examples**
12. **Browser and RNV Examples**
13. **Client State, Commands, and Offline Examples**
14. **WebSocket and RawSocketClient Examples**
15. **Collaboration, Presence, and Rebase Examples**
16. **Comments, Revisions, Diff, and Workflow Examples**
17. **Extensions, Blocks, Marks, and Studio Examples**
18. **Security, Auth, Access, and Multi-Tenancy Examples**
19. **Events, Outbox, Metrics, Audit, and Health Examples**
20. **Console Command Examples**
21. **Testing Examples**
22. **Complete Article Editor Application**
23. **Complete Enterprise Collaborative Studio**
24. **Production Deployment Guide**
25. **API-to-Example Index**
26. **Validation Status and Known Environment Requirements**
27. **Final Usage Checklist**

Do not bury the quick start.

After the initial source map, present the first runnable example immediately.

# Mandatory Code Presentation Protocol

For every new example file, use:

**File**: `path/to/file.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
// complete file
```

For every modification to an existing application or framework file, use:

**File**: `path/to/file.js`

**Anchor**: Locate this exact line or block:

```js
// exact source copied from the latest uploaded file
```

**Action**: Replace it with:

or:

**Action**: Insert before it:

or:

**Action**: Insert after it:

**Payload**:

```js
// complete replacement or insertion
```

Never use line numbers.

Never use approximate anchors.

Do not modify Editor Core merely to make an example easier.

When an example reveals a missing public API, document the gap separately instead of silently inventing the API.

# Code Completeness Rules

Do not use:

```js
// ...
// implementation omitted
// existing code
// configure as needed
// add your own logic
// TODO
```

Every file must be complete.

Every import must resolve.

Every referenced class must be imported or injected.

Every asynchronous resource must be closed.

Every test must contain real assertions.

Every `.rnv` file must include all required sections and scripts.

Every HTTP route must point to a real controller.

Every WebSocket route must point to a real handler.

Every environment variable must appear in `.env.example`.

# Final Acceptance Criteria

The work is complete only when:

1. The latest source was audited before writing examples.
2. Canonical and legacy APIs are clearly separated.
3. Core, Client, Enterprise, and Studio are clearly separated.
4. Every documented import actually resolves.
5. Every documented method exists.
6. Every configuration key exists.
7. Every command signature is exact.
8. A 60-second standalone example is provided.
9. A framework quick start is provided.
10. Document creation is demonstrated.
11. Normalization is demonstrated.
12. Every public operation is demonstrated.
13. Conflict handling is demonstrated.
14. HTML, text, Markdown, and JSON rendering are demonstrated.
15. Custom server blocks are demonstrated.
16. Custom client blocks are demonstrated.
17. Custom marks are demonstrated.
18. Memory persistence is demonstrated.
19. RawMongo persistence is demonstrated.
20. Migrations and indexes are demonstrated.
21. Manager and document-handle usage are demonstrated.
22. Provider bindings are documented.
23. HTTP routes are demonstrated.
24. ETags and preconditions are demonstrated.
25. `<raw-editor>` is demonstrated.
26. Programmatic client usage is demonstrated.
27. `RawEditorState` reconciliation is demonstrated.
28. Offline queue behavior is demonstrated.
29. Native WebSocket compatibility is labeled correctly.
30. RawSocketClient is used for the preferred enterprise example.
31. No duplicate WebSocket is created.
32. Presence is demonstrated.
33. Remote cursors are demonstrated.
34. Concurrent transaction handling is demonstrated.
35. Rebase behavior is demonstrated.
36. Comments are demonstrated.
37. Revisions and diff are demonstrated.
38. Restore is demonstrated.
39. Workflow is demonstrated.
40. Extensions are demonstrated.
41. Studio integration is demonstrated.
42. Reactive integration does not replace the editor canvas.
43. `.rnv` and import maps are demonstrated.
44. Auth and Access are enforced server-side.
45. Tenant isolation is tested.
46. Security failures are demonstrated.
47. Rate limiting is demonstrated.
48. Events and outbox are demonstrated.
49. Metrics, audit, health, and diagnostics are demonstrated.
50. Every current Editor console command is documented.
51. Testing utilities are demonstrated.
52. Error classes and codes are mapped.
53. Graceful shutdown is demonstrated.
54. The article editor application is complete.
55. The enterprise Studio application is complete.
56. All examples have prerequisites and run commands.
57. All examples have expected results.
58. All examples have verification steps.
59. Unexecuted browser scenarios are not falsely marked as passed.
60. Deployment-only requirements are clearly identified.
61. No external dependency is introduced.
62. No current Editor functionality is broken.
63. No invented API appears in the guide.
64. No placeholder code remains.
65. The examples teach both the “how” and the “why.”

The final result should function as the authoritative **RawNode Editor Handbook and Cookbook**: useful to a beginner embedding their first `<raw-editor>`, an advanced developer extending the document model, and an enterprise architect deploying a multi-tenant collaborative Editor Studio.
