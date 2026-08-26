

You are the Lead Architect, Principal Maintainer, and Documentation Author for **RawNode Live**.

Using the **latest uploaded source code as the sole source of truth**, create the definitive RawNode Live handbook, cookbook, examples suite, integration guide, and production operations manual—from the smallest server-rendered Counter component to a complete enterprise, multi-tenant, clustered, realtime, offline-aware, SDSPA application.

The authoritative sources include:

* `rawnode-src-live-full-code.txt` — canonical server implementation
* `rawnode-resources-assets-js-live-full-code.txt` — canonical browser implementation
* the latest `resources/assets/js/live.js`
* the latest `resources/assets/js/rawnode-live-page.js`
* the latest `resources/assets/js/rawnode-sdspa.js`
* the latest `resources/assets/js/rawnode-reactive.js`
* the complete `resources/assets/js/live/` module graph
* the complete RawSocketClient browser graph
* `LiveServiceProvider.js`
* `config/live.js`
* `config/importmap.js`
* `config/sdspa.js`
* the current `.rnv` Live layouts
* the current Routes, HTTP, WebSocket, Unified, View, Reactive, SDSPA, Events, Redis, Cache, Session, Auth, Access, Validator, FS, RawMongo, Console, Test, and Foundation implementations wherever they materially affect Live
* the current package imports and exports
* every current Live command
* every current Live test, fixture, benchmark, type declaration, manifest, compatibility adapter, and example
* the supplied `.env.dev/48-live-sdspa.env`

The original wording referring to an “FS module” is incorrect. This task concerns **RawNode Live only**, with SDSPA included as a closely integrated but independently owned navigation system.

Do not rely on remembered APIs, older uploads, generic Livewire or LiveView conventions, or APIs that merely seem likely to exist.

Every import, export, constructor, method, directive, modifier, lifecycle hook, browser global, configuration key, service binding, route, protocol packet, event, error code, command, return shape, and cleanup method must be verified against the latest source before it appears in an example.

# Primary Objective

Create a progressive body of complete examples covering:

```text
RawNode Live Server Core
    LiveComponent
    LiveRuntime
    LiveProtocolRouter
    LiveConnection
    ComponentRegistry
    actions
    forms
    rendering
    signed snapshots
    operation scheduling
    idempotency
    resume
    state
    rooms
    broadcasting
    clustering

RawNode Live Browser
    live.js
    LiveClientTransport
    RawSocketClient
    LiveBrowserControlPlane
    LiveOperationJournal
    component discovery
    directives
    loading state
    DOM patches
    ownership
    Reactive integration
    batching
    streams
    optimistic state
    offline behavior
    multi-tab coordination
    forms
    uploads
    diagnostics

RawNode Live Pages
    initial SSR
    full-page Live
    Live layouts
    LivePageRenderer
    rawnode-live-page.js
    SDSPA integration
    page navigation
    head state
    history
    scroll
    focus
    accessibility

Production and Enterprise Operations
    Auth
    Access
    Session
    Validator
    Redis state
    cluster fanout
    tenant rooms
    health
    metrics
    events
    internal routes
    asset publication
    Console
    testing
    graceful shutdown
```

The final guide must teach:

1. what runs on the server;
2. what runs in the browser;
3. what state is authoritative;
4. what state is local or optimistic;
5. how Live components are registered and rendered;
6. how browser actions reach the server;
7. how signed state is verified;
8. how acknowledgements and delivery states work;
9. how components reconnect and resume;
10. how Live works inside full pages and SDSPA pages;
11. how persistence, broadcasting, rooms, and clustering work;
12. how to deploy and operate Live safely.

Do not merely enumerate methods.

Produce:

* a progressive tutorial;
* a task-oriented cookbook;
* an API reference through examples;
* a troubleshooting guide;
* at least two complete applications;
* complete automated tests;
* browser validation procedures;
* a production deployment checklist.

# 1. Source Canonicalization

The uploaded sources may include:

* current canonical files;
* earlier versions;
* copied files;
* generated files;
* compatibility entrypoints;
* legacy browser transports;
* old Reactive Live runtimes;
* module-local providers;
* Foundation provider re-exports;
* multiple files named `live.js`.

Before writing examples, determine the active implementation through:

1. package exports;
2. package imports;
3. the current `#live` mapping;
4. browser import-map entries;
5. `LiveServiceProvider` imports and bindings;
6. the current asset publisher;
7. layout script paths;
8. route registration;
9. tests importing the implementation;
10. actual browser boot paths.

Classify every important surface as:

| Classification              | Meaning                              |
| --------------------------- | ------------------------------------ |
| Preferred public server API | Use in normal server examples        |
| Preferred browser API       | Use in current browser examples      |
| Framework alias             | Use inside RawNode applications      |
| Full-page adapter           | Use for Live pages                   |
| SDSPA adapter               | Use only where SDSPA owns navigation |
| Compatibility API           | Supported but not preferred          |
| Legacy browser runtime      | Migration examples only              |
| Internal API                | Do not recommend directly            |
| Inactive or copied file     | Do not use                           |

Explicitly resolve:

* which `live.js` is canonical;
* whether the latest public browser client is version 4 while the wire protocol is version 3;
* which client owns the physical WebSocket;
* which reconnect implementation is active;
* which offline queue is authoritative;
* which code owns acknowledgements;
* whether legacy `WebSocketClient` paths remain active;
* whether older Reactive Live runtimes are compatibility-only;
* which provider is canonical;
* which layouts are currently active.

Do not mix APIs from two generations in one example.

# 2. Current Capability Baseline

Before creating examples, document the verified current capability baseline.

At minimum, inspect and classify:

## Server

* `LiveRuntime`
* `LiveProtocolRouter`
* `LiveConnection`
* `LiveComponent`
* `ComponentRegistry`
* `LiveActionDefinition`
* `action()`
* `resolveLiveAction()`
* `LiveForm`
* `form()`
* `LiveOperationLedger`
* `LiveActionScheduler`
* `LiveResumeRegistry`
* `LiveMetrics`
* `LiveRoomPolicy`
* `LiveStateStore`
* `MemoryLiveStateStore`
* `RedisLiveStateStore`
* `LiveCluster`
* `LivePageRenderer`
* `createLivePageRenderer()`
* signed snapshots
* legacy checksums
* protocol encoding and normalization
* delivery states
* capability negotiation
* request sequencing
* state revisions
* idempotency
* navigation
* browser events
* room signals
* broadcasting

## Browser

* `LiveClientTransport`
* `LiveOperationJournal`
* `LiveBrowserControlPlane`
* `LiveLifecycleBus`
* `LiveCapabilityRegistry`
* `LiveComponentScope`
* `LiveOwnershipRegistry`
* `LiveComponentGraph`
* `LiveDomState`
* `LiveTransitionCoordinator`
* `LiveMorphAdapter`
* `LivePatchPipeline`
* `LiveReactiveAdapter`
* `LiveCommandRegistry`
* `LiveCommandExecutor`
* client command built-ins
* `LiveRequestBundler`
* `LiveStreamController`
* `LiveOptimisticManager`
* `LiveOfflineCoordinator`
* `LiveTabCoordinator`
* `LiveFormController`
* `LiveUploadManager`
* `LiveBrowserDiagnostics`

## Browser global API

Verify and document all current APIs exposed through objects such as:

```text
RawNode.Live
RawNode.Browser
RawNode.join
RawNode.leave
RawNode.private
RawNode.navigate
RawNode.emit
RawNode.signal
RawNode.broadcast
RawNode.connectionState
RawNode.notifications
RawNode.command
RawNode.callOperation
RawNode.flushBatches
RawNode.stream
RawNode.streamPatch
RawNode.localState
RawNode.setLocalState
RawNode.optimistic
RawNode.offline
RawNode.forms
RawNode.uploads
RawNode.browserStats
```

Do not assume every symbol is globally exposed merely because its class is exported from a browser module.

# 3. Layer Boundaries

Every example must identify which layer it uses.

## Layer A — Server Component Core

Use for:

* component classes;
* state;
* props;
* actions;
* authorization;
* validation;
* rendering;
* state persistence;
* broadcasting;
* server events.

## Layer B — Live Wire Protocol

Use for:

* version negotiation;
* envelopes;
* tuples;
* delivery states;
* action IDs;
* render IDs;
* request sequencing;
* acknowledgements;
* resume;
* cancellation;
* stale revision handling.

## Layer C — Browser Runtime

Use for:

* connection;
* component discovery;
* directives;
* action dispatch;
* patch application;
* local UI state;
* loading state;
* batching;
* optimistic behavior;
* offline behavior;
* uploads;
* diagnostics.

## Layer D — Full-Page Live

Use for:

* server-rendered initial document;
* Live page layouts;
* page config;
* page adapter;
* title and head behavior;
* full-page navigation where SDSPA is not active.

## Layer E — Live Inside SDSPA

Use for:

* Live components embedded in SDSPA pages;
* Live component discovery after an SDSPA commit;
* persistent Live components;
* component cleanup after SDSPA navigation.

SDSPA must own broad page navigation when enabled.

Live must own component actions and component patches.

Do not let both systems intercept the same navigation.

## Layer F — Enterprise Runtime

Use for:

* Redis state;
* clustering;
* room presence;
* multi-node broadcasting;
* multi-tab coordination;
* offline operation reconciliation;
* monitoring;
* health;
* metrics;
* internal routes;
* production security.

# 4. Environment Contract

Use the supplied `.env.dev/48-live-sdspa.env` as an authoritative development environment input:

```dotenv
# =============================================================================
# RawNode Live and SDSPA
# =============================================================================

LIVE_BOOT_SUMMARY=true
LIVE_INTERNAL_ROUTES=true
LIVE_HEALTH_ROUTE=true
LIVE_METRICS_ROUTE=true

LIVE_CLUSTER_ENABLED=false
# LIVE_CLUSTER_ENABLED=true
# LIVE_CLUSTER_CHANNEL=rawnode:live

LIVE_TRACE=false

# -----------------------------------------------------------------------------
# SDSPA / Server Driven Single Page Application
# -----------------------------------------------------------------------------

SDSPA_ENABLED=true
SDSPA_BOOT_SUMMARY=true
SDSPA_FAIL_FAST=false
SDSPA_LAYOUT=layouts.app
SDSPA_TARGET="#app"
SDSPA_LAYOUT_TARGET="#rn-layout"
SDSPA_PRESERVE_SCROLL=true
SDSPA_MORPH=true
SDSPA_LAYOUT_ON_SPA=true
SDSPA_TITLE_STRATEGY=server
SDSPA_HEAD=true
SDSPA_HEAD_ATTR=data-rn-head
SDSPA_HEAD_MANAGE_ATTR=data-rn-spa-head
SDSPA_REGIONS=
SDSPA_MIDDLEWARE=
SDSPA_NAVIGATION=true
SDSPA_LINKS=true
SDSPA_FORMS=true
SDSPA_ALLOWED_PREFIXES=/
SDSPA_DENY=/admin/impersonate
SDSPA_CLIENT_SCRIPT=/assets/js/rawnode-sdspa.js
SDSPA_DIAGNOSTICS=false
SDSPA_INTERNAL_ROUTES=false
```

Explain:

* what each variable controls;
* which variables are consumed by Live;
* which variables are consumed by SDSPA;
* how higher-precedence local and secret layers override them;
* why `LIVE_SECRET` should normally live in a secret layer rather than this shared file;
* how `LIVE_INTERNAL_ROUTES`, `LIVE_HEALTH_ROUTE`, and `LIVE_METRICS_ROUTE` interact;
* why internal routes that are useful in development may need to be disabled or protected in production;
* what happens with `LIVE_CLUSTER_ENABLED=false`;
* what additional Redis configuration is required when clustering is enabled;
* how `LIVE_TRACE=false` affects server and browser diagnostics;
* why `SDSPA_TARGET` and `SDSPA_LAYOUT_TARGET` must match actual layout elements;
* why the selector values remain quoted;
* how `SDSPA_LAYOUT_ON_SPA` affects server responses;
* how `SDSPA_ALLOWED_PREFIXES` and `SDSPA_DENY` interact;
* why the configured SDSPA client script must exist and be published;
* how Live page navigation is disabled when SDSPA owns navigation;
* how Live components are rediscovered after SDSPA commits.

Also document important current Live variables not present in this file, including verified variables for:

* enablement;
* secret/key ring;
* explicit actions;
* protocol limits;
* action timeout;
* state driver;
* state prefix;
* lock timeout;
* history;
* default room;
* operation/idempotency limits;
* scheduler;
* resume;
* component discovery;
* WebSocket and TCP attachment;
* metrics;
* cluster channel;
* Live page layouts and assets.

Do not invent environment keys.

# 5. Non-Negotiable Constraints

All examples must:

* use modern ESM;
* use primitive Node.js and existing RawNode modules only;
* introduce no external npm dependency;
* preserve the existing Live public API;
* preserve current protocol compatibility;
* use explicit action allowlists in production examples;
* preserve signed snapshot verification;
* use one physical browser WebSocket by default;
* use the canonical RawSocketClient transport;
* avoid duplicate reconnect loops;
* avoid duplicate heartbeat loops;
* avoid duplicate offline queues;
* avoid duplicate component discovery;
* avoid duplicate browser route registration;
* use bounded payloads and queues;
* use `AbortSignal` where supported;
* close resources deterministically;
* separate server-authoritative state from client-local state;
* enforce authorization on the server;
* avoid unsafe HTML for user content;
* avoid `eval` and `new Function`;
* avoid arbitrary client-chosen module imports;
* avoid arbitrary server method execution;
* avoid trusting client-supplied user, tenant, room, timestamp, revision, or permission data;
* avoid starting network transports from finite Console commands;
* avoid claiming browser scenarios passed unless they were executed in a real browser.

Do not add:

* Socket.IO;
* React;
* Vue;
* Svelte;
* Alpine;
* Livewire;
* Phoenix LiveView packages;
* morphdom;
* third-party reconnect packages;
* state-management libraries;
* upload libraries;
* validation libraries;
* browser test frameworks.

# 6. Verified Import Strategy

Before examples, produce a matrix:

| Symbol or feature | Canonical file | Public server import | Browser import or global | Prerequisites | Stability |
| ----------------- | -------------- | -------------------- | ------------------------ | ------------- | --------- |

Document correct imports for:

## RawNode application server

Use verified aliases, for example:

```js
import {
  LiveComponent,
  action,
  form,
} from '#live';
```

Use only aliases present in the current `package.json`.

## Published package

Document the exact published package import, if one exists.

Do not infer package names.

## Browser

Determine whether the preferred usage is:

* direct inclusion of the canonical `live.js`;
* import-map alias;
* direct browser-module import;
* global `RawNode.Live`;
* global browser control plane;
* or a combination.

Do not invent `#live-browser` or another alias without adding and verifying it.

## Reactive companion components

Verify the current alias for:

```js
import {
  LiveClientComponent,
} from '#reactive/live';
```

Use it only when the current import map and module graph support it.

# 7. Asset Publication

Document the current asset pipeline.

Cover:

```bash
node raw live:publish-assets
```

Explain:

* canonical source path;
* destination;
* published `live.js`;
* published `live/` module graph;
* published RawSocketClient graph;
* optional DevTools asset;
* asset manifest;
* SHA-256 hashes;
* browser client version;
* protocol version;
* `--clean`;
* `--dest`;
* `--source`;
* `--no-devtools`;
* `--json`.

Verify exact options.

Explain the distinction between:

```text
Live browser client version
Live protocol version
Live asset manifest version
RawSocketClient version
```

Provide a test that confirms every relative module imported by published `live.js` exists after publication.

# 8. Example Accuracy Labels

Label every example with one or more of:

* **Source-verified**
* **Test-verified**
* **Executed in this response**
* **Server-only**
* **Browser integration**
* **Framework integration**
* **Full-page Live**
* **SDSPA integration**
* **Production**
* **Enterprise**
* **External infrastructure required**
* **Real-browser validation required**
* **Compatibility example**
* **Application extension**

Never mark an example as executed or browser-verified unless it was actually run.

# 9. Required Format for Every Example

Every example must include:

### Purpose

What the example proves.

### Level

One of:

* Basic
* Intermediate
* Advanced
* Production
* Enterprise

### Runtime

Identify:

* Node server;
* RawNode framework;
* browser;
* WebSocket;
* SDSPA;
* Redis;
* RawMongo;
* Console;
* test.

### Prerequisites

List:

* service providers;
* routes;
* layouts;
* environment values;
* assets;
* state driver;
* Redis;
* migrations;
* Auth or Access;
* browser support.

### Directory structure

Show every file.

### Complete files

Provide complete code for every file.

### Run commands

Provide exact commands.

### Expected result

Show expected:

* rendered HTML;
* browser state;
* WebSocket packets;
* acknowledgement;
* delivery state;
* metric;
* room membership;
* persisted state;
* Console output;
* failure response.

### Execution flow

Explain the full path, for example:

```text
rn-click
    → Live browser action parser
    → operation ID
    → request scheduler
    → LiveClientTransport
    → RawSocketClient
    → WebSocket namespace
    → LiveProtocolRouter
    → signed snapshot verification
    → action authorization
    → action execution
    → render
    → response acknowledgement
    → patch pipeline
    → DOM update
```

### Failure behavior

Explain:

* validation failure;
* authorization denial;
* stale revision;
* acknowledgement timeout;
* disconnect;
* `outcomeUnknown`;
* retry;
* rollback;
* cleanup.

### Cleanup

Dispose:

* component scopes;
* browser listeners;
* timers;
* observers;
* transport ownership;
* pending acknowledgements;
* Redis subscriptions;
* state stores;
* cluster bridge.

### Production notes

Explain what changes in production.

### Verification

Provide a `node:test` test or exact browser validation steps.

# 10. Progressive Example Ladder

Create examples in this order.

## Example 1 — Public API Inspection

Import and verify every public server symbol.

Inspect the browser export surface separately.

Verify:

* root server exports;
* protocol exports;
* testing exports;
* browser exports;
* provider export;
* config export;
* package aliases.

Do not instantiate network transports.

## Example 2 — Install and Publish Live

Demonstrate the current commands for:

```bash
node raw live:install
node raw live:publish-assets
node raw live:pages:install
node raw live:pages:doctor
```

Verify exact signatures and options.

Show generated directories and files.

## Example 3 — 60-Second Counter

Create the smallest complete server Live component.

Provide:

```text
app/Http/Live/Counter.js
resources/views/live/counter.rnv
routes/web.js
```

Demonstrate:

* `LiveComponent`;
* static key;
* static view;
* explicit actions;
* `mount()`;
* increment;
* decrement;
* reset;
* initial props;
* `rn-click` or the actual current directive;
* signed initial render;
* browser update.

## Example 4 — Rendering a Component Directly

Demonstrate:

```js
await app.liveComponent('counter', {
  count: 5,
});
```

Also demonstrate:

* `app.live()`;
* View `live()` helper;
* `@live(...)` directive;
* `liveScript()`;
* `livePageStyles()`;
* `livePageScripts()`.

Use exact verified APIs.

## Example 5 — Component Auto-Registration

Show:

* `app/Http/Live`;
* `app/Live`;
* nested directories;
* kebab naming;
* aliases;
* explicit component keys;
* duplicate behavior;
* production behavior;
* diagnostics.

## Example 6 — Component Lifecycle

Demonstrate every current lifecycle hook implemented by `LiveComponent`.

At minimum, inspect and cover:

* construction;
* mount;
* hydrate;
* dehydrate;
* render;
* browser event collection;
* disposal where supported.

Do not invent hooks.

Provide a call-order test.

## Example 7 — Props, State, and Synchronization

Demonstrate:

* initial props;
* public state;
* safe nested updates;
* sync allowlists;
* blocked paths;
* dirty values;
* state serialization;
* protected fields where supported;
* stale revision handling.

## Example 8 — Explicit Actions

Show:

```js
static actions = [
  'increment',
  'decrement',
  'reset',
];
```

Explain why production should not expose arbitrary public methods.

Test an unknown action.

## Example 9 — Fluent Action Policies

Use the current `action()` API.

Demonstrate:

* public/private;
* authentication requirement;
* ability requirement;
* middleware;
* rate limit;
* validation;
* custom handler.

Show the exact `LiveActionDefinition` methods.

## Example 10 — Action Parameters

Demonstrate:

* strings;
* numbers;
* booleans;
* arrays;
* safe objects;
* named and positional values where supported;
* maximum parameter limits;
* unsafe prototype-key rejection.

## Example 11 — Directive Syntax

Audit and demonstrate every current Live directive and alias.

At minimum, inspect:

```text
click
submit
change
input
blur
focus
keydown
keyup
model
poll
visible
intersect
loading
dirty
offline
target
ignore
navigate
```

Use only directives present in the source.

## Example 12 — Directive Modifiers

Document all supported modifiers.

Potential categories include:

```text
prevent
stop
self
once
window
document
outside
capture
passive
debounce
throttle
lazy
defer
enter
escape
repeat
```

Verify every modifier.

Provide tests for parsing and listener cleanup.

## Example 13 — Loading and Pending UI

Demonstrate:

* `aria-busy`;
* loading class;
* target disabling;
* action-specific targets;
* concurrent actions;
* acknowledgement success;
* failure cleanup;
* timeout cleanup.

## Example 14 — Polling

Use the actual poll directive.

Demonstrate:

* default interval;
* custom interval;
* pause when document is hidden;
* disconnected behavior;
* timer disposal;
* avoiding duplicate pollers after morphing.

## Example 15 — Intersection and Visibility

Demonstrate:

* one-time intersection;
* repeat mode;
* custom threshold or margin where supported;
* fallback without `IntersectionObserver`;
* observer cleanup.

## Example 16 — Server Forms

Use `LiveForm` and `form()`.

Demonstrate:

* initial values;
* rules;
* nested fields;
* `set()`;
* `get()`;
* dirty state;
* touched state;
* errors;
* reset;
* submit action;
* JSON representation.

## Example 17 — Browser Form Controller

Use the current `LiveFormController`.

Demonstrate:

* field discovery;
* server synchronization;
* debounce;
* client errors;
* server errors;
* pending state;
* successful submission;
* cancellation;
* cleanup.

## Example 18 — Validator Integration

Integrate RawNode Validator for production validation.

Show:

* server-side validation;
* structured validation errors;
* field error rendering;
* browser reconciliation;
* invalid nested paths;
* payload limits.

## Example 19 — Browser Events

Demonstrate a server component dispatching safe browser events.

Show:

* event name;
* bounded payload;
* browser listener;
* once listener;
* cleanup;
* production-safe payload.

## Example 20 — Rooms

Demonstrate:

* join;
* leave;
* default room;
* public room;
* user-private room;
* tenant room;
* room authorization;
* invalid room;
* room metrics.

Use server-derived identity.

## Example 21 — Signals and Broadcasting

Demonstrate:

```text
RawNode.signal
RawNode.broadcast
component browser events
server room broadcast
sender inclusion or exclusion
```

Use exact APIs.

## Example 22 — Memory State Persistence

Create a persisted Counter using:

```js
static shouldPersist = true;
```

Demonstrate:

* persistence scope;
* persistence key;
* persisted fields;
* reload;
* new browser tab;
* state expiry where supported;
* clearing state.

## Example 23 — Redis State Persistence

Configure `RedisLiveStateStore`.

Demonstrate:

* state prefix;
* TTL;
* lock wait;
* lock TTL;
* revision;
* write;
* read;
* conflict;
* cleanup;
* Redis outage behavior.

## Example 24 — Broadcast Configuration

Demonstrate:

```js
static shouldBroadcast = true;
static broadcastRoom = 'general';
static broadcastFields = ['count'];
```

Show two browser tabs receiving updates.

Test field allowlists.

## Example 25 — Protocol Version 3

Create a protocol-focused example.

Show:

* protocol negotiation;
* supported versions;
* client capabilities;
* object envelopes;
* tuple compatibility;
* request sequence;
* server sequence;
* connection ID;
* operation ID;
* render ID;
* stale revision;
* unsupported protocol response.

## Example 26 — Delivery States

Demonstrate all current delivery states:

```text
notAdmitted
queued
sent
written
possiblyExecuted
accepted
acknowledged
rejected
superseded
cancelled
outcomeUnknown
```

Explain the correct client behavior for each.

## Example 27 — Idempotent Actions

Submit the same operation ID twice.

Show:

* one canonical server execution;
* duplicate response;
* retained result;
* collision handling;
* bounded operation ledger.

## Example 28 — Ordered Actions

Submit several actions quickly to one component.

Demonstrate:

* per-component ordering;
* action sequence;
* concurrent unrelated components;
* stale response protection.

## Example 29 — Request Batching

Use `LiveRequestBundler`.

Demonstrate:

* compatible actions;
* flush;
* maximum batch size;
* maximum bytes;
* timeout;
* manual flush;
* per-action result;
* failure isolation.

## Example 30 — Streaming Collections

Use `LiveStreamController`.

Demonstrate:

* append;
* prepend;
* insert;
* update;
* remove;
* move;
* reset;
* duplicate item protection;
* bounded collection behavior.

## Example 31 — Local Browser State

Use the browser control plane:

```js
RawNode.localState(component);
RawNode.setLocalState(component, path, value);
```

Demonstrate state that must not make a server roundtrip, such as:

* open/closed sidebar;
* selected tab;
* temporary filter;
* hover state.

Explain why authorization state must remain server-owned.

## Example 32 — Safe Browser Commands

Use:

```js
RawNode.command(...);
```

Demonstrate only currently registered safe commands.

Potential operations include:

* focus;
* class toggle;
* attribute update;
* scroll;
* browser event dispatch;
* navigation.

Do not execute arbitrary JavaScript.

## Example 33 — Optimistic Actions

Use `LiveOptimisticManager`.

Demonstrate:

* optimistic state;
* pending state;
* acknowledgement reconciliation;
* rollback;
* rejection;
* timeout;
* `outcomeUnknown`;
* reconnect.

## Example 34 — Offline Coordination

Use `LiveOfflineCoordinator`.

Demonstrate:

* safe action queued while offline;
* unsafe action rejected from offline queue;
* item limit;
* byte limit;
* expiry;
* reconnect replay;
* discard;
* conflict;
* cleanup.

## Example 35 — Multi-Tab Coordination

Use `LiveTabCoordinator`.

Demonstrate:

* tab identity;
* heartbeat;
* leader;
* operation claim;
* duplicate submission prevention;
* tab close;
* stale peer pruning;
* BroadcastChannel fallback;
* cleanup.

## Example 36 — Uploads

Use `LiveUploadManager`.

Demonstrate:

* file validation;
* file-count limit;
* byte limit;
* content-type limit;
* extension limit;
* negotiation;
* chunking;
* progress;
* cancellation;
* finalization;
* checksum;
* error;
* cleanup.

Use RawNode FS or presigned storage for file bytes.

Do not send large file bodies through ordinary Live action packets.

## Example 37 — Canonical Transport

Demonstrate `LiveClientTransport` over RawSocketClient.

Prove:

* one physical socket;
* connection pooling;
* namespace/path;
* acknowledgements;
* reconnect;
* heartbeat ownership;
* bounded queue;
* room restoration;
* disposal of one owner without closing a shared socket prematurely.

## Example 38 — Resume After Reconnect

Demonstrate:

* resume token;
* last acknowledged action;
* pending operation reconciliation;
* room restoration;
* stale component invalidation;
* server restart behavior;
* failed resume fallback.

## Example 39 — Component Ownership and Patch Pipeline

Use:

* ownership registry;
* component graph;
* patch pipeline;
* DOM state preservation;
* transition coordinator.

Demonstrate:

* focused input;
* textarea selection;
* checkbox;
* select;
* scroll;
* ignored region;
* permanent region;
* removed component cleanup.

## Example 40 — Reactive Integration

Use RawNode Reactive for client-only behavior.

Show verified imports such as:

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
* local tab state;
* pending action count;
* client-only filter;
* cleanup.

Live must remain authoritative for protected server state.

## Example 41 — Paired Reactive Companion

Use the current `LiveClientComponent` integration.

Create:

```text
server Live component
+
Reactive browser companion
```

Demonstrate:

* server actions;
* local-only state;
* server reconciliation;
* no second WebSocket;
* no duplicate listeners;
* safe teardown.

## Example 42 — Full-Page Live

Create a complete page using:

* `LivePageRenderer`;
* Live page layout;
* `rawnode-live-page.js`;
* `livePageConfig`;
* Live page styles and scripts;
* initial SSR;
* connected actions;
* page health.

## Example 43 — Live Inside SDSPA

Create two SDSPA routes containing Live components.

Demonstrate:

* SDSPA owns navigation;
* Live broad SPA interception is disabled;
* Live components mount after SDSPA commit;
* persistent component remains alive;
* removed component is disposed;
* no duplicate transport;
* no manual page refresh;
* correct assets on first navigation;
* back and forward navigation.

## Example 44 — Auth and Session

Demonstrate a Live component requiring an authenticated session.

Show:

* initial render authorization;
* action authorization;
* disconnected session;
* expired session;
* browser-safe error;
* server log context.

## Example 45 — Access Abilities

Use `action().can(...)`.

Demonstrate abilities such as:

```text
live.component.view
live.component.update
live.room.join
live.room.broadcast
live.state.inspect
```

Use actual RawNode Access APIs.

The names may be application policy names, but enforcement must be real.

## Example 46 — Multi-Tenancy

Create a tenant-scoped component.

Demonstrate:

* server-resolved tenant;
* tenant state key;
* tenant room;
* tenant broadcast;
* cross-tenant denial;
* tenant-specific persistence;
* tenant-aware metrics without high-cardinality labels.

## Example 47 — Clustering

Enable:

```dotenv
LIVE_CLUSTER_ENABLED=true
LIVE_CLUSTER_CHANNEL=rawnode:live
```

Demonstrate:

* two Live runtime nodes;
* Redis pub/sub;
* node identity;
* broadcast fanout;
* duplicate suppression;
* disconnect;
* reconnect;
* bounded seen-message history;
* degraded behavior without Redis;
* graceful cluster stop.

## Example 48 — Events

Document every meaningful Live server and browser lifecycle event.

For each event provide:

* exact name;
* payload;
* timing;
* pre-action or post-action;
* pre-render or post-render;
* delivery guarantee;
* redaction;
* listener cleanup.

## Example 49 — Metrics

Demonstrate:

* server metrics snapshot;
* Prometheus output;
* component count;
* action count;
* action duration;
* duplicate actions;
* timeouts;
* pending operations;
* state conflicts;
* room activity;
* cluster activity;
* browser statistics.

## Example 50 — Health and Internal Routes

Demonstrate:

* Live health endpoint;
* metrics endpoint;
* route enablement;
* authorization;
* development configuration;
* production configuration;
* disabled route behavior;
* redacted output.

Do not expose sensitive diagnostics publicly in production.

## Example 51 — Browser Diagnostics

Use `LiveBrowserDiagnostics` and:

```js
RawNode.browserStats();
```

Demonstrate:

* connection state;
* operation counts;
* batch counts;
* stream counts;
* optimistic actions;
* offline queue;
* uploads;
* component graph;
* bounded diagnostic history.

## Example 52 — Console Commands

Document every current Live command and exact signature.

At minimum, inspect:

```text
live:install
live:doctor
live:health
live:metrics
live:manifest
live:rooms
live:state
live:flush
live:inspect
live:action
live:publish-assets
live:pages:doctor
live:pages:install
make:live
```

For each provide:

* purpose;
* arguments;
* options;
* human output;
* JSON output;
* required services;
* boot profile;
* failure behavior;
* cleanup.

Finite Live commands must not start HTTP, WebSocket, TCP, UDP, Unified, Redis subscribers, cluster loops, watchers, or heartbeat timers.

## Example 53 — Runtime Testing

Use `node:test`.

Create tests for:

* signed initial render;
* explicit action;
* unknown action;
* tampered snapshot;
* stale snapshot;
* action idempotency;
* ordering;
* validation;
* authorization;
* persistence;
* broadcast;
* room policy;
* resume;
* cancellation.

## Example 54 — Browser Runtime Testing

Use first-party browser test helpers.

Test:

* boot once;
* component discovery;
* action parser;
* loading state;
* patch application;
* focus preservation;
* listener cleanup;
* batching;
* streaming;
* optimistic rollback;
* offline replay;
* multi-tab claims;
* uploads;
* transport pooling.

Do not install JSDOM or another DOM dependency.

## Example 55 — Error Handling

Create a full error matrix:

| Error class/code | Stage | Retryable | Delivery state | Browser behavior | Operator action |
| ---------------- | ----- | --------: | -------------- | ---------------- | --------------- |

Cover:

* invalid component;
* invalid action;
* denied action;
* validation failure;
* authentication failure;
* stale revision;
* invalid snapshot;
* expired snapshot;
* packet too large;
* timeout;
* cancellation;
* queue overflow;
* reconnect failure;
* resume failure;
* Redis failure;
* cluster failure;
* patch failure;
* upload failure.

## Example 56 — Graceful Shutdown

Show deterministic cleanup of:

* Live runtime;
* protocol router;
* state store;
* operation ledger;
* scheduler;
* resume registry;
* cluster;
* Redis subscriptions;
* browser control plane;
* transport ownership;
* tab coordinator;
* upload tasks;
* timers;
* observers;
* page adapter.

Call shutdown twice and prove idempotency.

# 11. Complete Application A — RawNode Live Workshop

Build a complete beginner-to-advanced teaching application.

Include:

```text
app/
├── Http/
│   ├── Controllers/
│   │   └── LiveWorkshopController.js
│   └── Live/
│       ├── Counter.js
│       ├── ContactForm.js
│       ├── TodoList.js
│       ├── PollingClock.js
│       ├── LazyPanel.js
│       └── FileUploader.js
├── Policies/
│   └── LiveWorkshopPolicy.js
└── Providers/
    └── LiveWorkshopServiceProvider.js

resources/
├── views/
│   ├── layouts/
│   │   └── live-workshop.rnv
│   └── live/
│       ├── workshop.rnv
│       ├── counter.rnv
│       ├── contact-form.rnv
│       ├── todo-list.rnv
│       ├── polling-clock.rnv
│       ├── lazy-panel.rnv
│       └── file-uploader.rnv
└── assets/
    ├── css/
    │   └── live-workshop.css
    └── js/
        └── live-workshop.js

routes/
├── web.js
└── ws.js

tests/
├── live-workshop.server.test.js
└── live-workshop.browser.test.js
```

It must demonstrate:

* Counter;
* explicit actions;
* forms;
* validation;
* loading states;
* polling;
* intersection;
* streamed list;
* optimistic update;
* offline behavior;
* upload;
* full-page rendering;
* SDSPA navigation;
* tests;
* cleanup.

# 12. Complete Application B — Enterprise Multi-Tenant Operations Workspace

Build a complete enterprise application demonstrating:

* tenant-aware Live components;
* authenticated users;
* Access policies;
* Session;
* RawMongo data;
* Redis Live state;
* Live cluster;
* room presence;
* private and tenant rooms;
* optimistic actions;
* offline-safe operations;
* multi-tab deduplication;
* batched actions;
* streaming activity feed;
* uploads through RawNode FS;
* full-page SSR;
* SDSPA navigation;
* metrics;
* health;
* audit/events;
* diagnostics;
* structured errors;
* graceful shutdown.

Suggested functional areas:

```text
tenant dashboard
live incident board
presence-aware support room
streaming activity timeline
file attachment panel
admin diagnostics panel
```

Provide the complete directory structure and every required file.

# 13. Example Suite Structure

Organize examples as:

```text
examples/live/
├── README.md
├── 00-api-surface/
├── 01-install-and-assets/
├── 02-counter/
├── 03-component-rendering/
├── 04-lifecycle/
├── 05-actions/
├── 06-directives/
├── 07-forms/
├── 08-validation/
├── 09-browser-events/
├── 10-rooms-and-broadcasts/
├── 11-memory-state/
├── 12-redis-state/
├── 13-protocol/
├── 14-delivery-and-idempotency/
├── 15-batching/
├── 16-streams/
├── 17-optimistic/
├── 18-offline/
├── 19-multi-tab/
├── 20-uploads/
├── 21-transport/
├── 22-resume/
├── 23-reactive-integration/
├── 24-full-page/
├── 25-sdspa/
├── 26-auth-and-access/
├── 27-tenancy/
├── 28-cluster/
├── 29-observability/
├── 30-console/
├── 31-testing/
├── live-workshop/
└── enterprise-workspace/
```

Each directory must contain:

```text
README.md
complete source files
tests
.env.example where required
run commands
expected output
cleanup instructions
validation status
```

# 14. Development, Test, and Production Configuration

Provide complete example configurations for:

## Development

* memory state;
* cluster disabled;
* trace optional;
* internal routes enabled;
* health and metrics enabled;
* boot summary enabled;
* SDSPA enabled;
* fail-fast disabled;
* development asset paths.

## Testing

* deterministic IDs;
* memory state;
* cluster disabled;
* no transport auto-start;
* no background loops;
* internal routes disabled unless explicitly tested;
* small queue limits;
* short deadlines;
* fake transport;
* complete teardown.

## Production

* dedicated Live secret or key ring;
* explicit actions enabled;
* strict payload limits;
* authenticated internal routes or routes disabled;
* Redis state where multi-node persistence is required;
* cluster enabled only with correct Redis lifecycle ownership;
* bounded operation ledger;
* bounded scheduler;
* bounded resume state;
* secure room policies;
* same-origin navigation;
* denied sensitive routes;
* metrics enabled;
* trace disabled or sampled;
* SDSPA diagnostics disabled;
* correct asset publication;
* production CSP;
* graceful shutdown.

Provide:

```text
.env.dev.example
.env.test.example
.env.production.example
```

Do not place production secrets in committed files.

# 15. Security Examples

Provide complete examples and tests for:

* unsigned state;
* tampered state;
* expired snapshot;
* wrong component snapshot;
* wrong component instance;
* wrong tenant snapshot;
* action not in allowlist;
* arbitrary method attempt;
* prototype-pollution path;
* excessive parameters;
* excessive packet size;
* excessive HTML size;
* unauthorized room;
* room identity spoofing;
* actor identity spoofing;
* stale revision;
* duplicate operation collision;
* unsafe browser command;
* unsafe navigation URL;
* cross-origin navigation;
* upload type violation;
* upload size violation;
* metrics and diagnostics redaction.

# 16. Browser Validation

Provide a real-browser validation matrix covering:

* first page load;
* WebSocket connection;
* Counter actions;
* focused input preservation;
* text selection;
* checkbox and select state;
* form validation;
* loading state;
* polling;
* intersection;
* offline transition;
* reconnect;
* resume;
* multi-tab behavior;
* uploads;
* SDSPA navigation;
* back and forward navigation;
* mobile;
* accessibility;
* repeated navigation;
* memory stability.

When a Chromium-compatible browser is available, use a zero-dependency Chrome DevTools Protocol harness.

Do not install Playwright or Puppeteer.

Clearly mark:

* executed and passed;
* automated but not executed;
* source-verified;
* manual validation required.

# 17. Testing Requirements

Use only:

* `node:test`;
* `node:assert`;
* existing RawNode Test utilities;
* first-party fake transports;
* first-party fake clocks;
* first-party DOM/browser harnesses;
* temporary files;
* memory state;
* local Redis only in explicitly gated integration tests.

Default tests must not require:

* Redis;
* MongoDB;
* a cloud account;
* a running production server.

External integration tests must be environment-gated.

Every significant example must test:

* success;
* invalid input;
* authorization;
* timeout or cancellation;
* cleanup;
* no duplicate listeners;
* no leaked active handles.

# 18. Benchmark Examples

Create reproducible benchmarks for:

* initial server render;
* signed snapshot creation;
* snapshot verification;
* single Counter action;
* 100 sequential actions;
* 100 concurrent independent components;
* request batching;
* 1,000 streamed rows;
* patch application;
* component discovery;
* browser command execution;
* state persistence;
* Redis state;
* room broadcast;
* cluster fanout;
* reconnect and resume;
* memory per component;
* memory per browser connection.

Record:

* Node version;
* browser version;
* operating system;
* hardware;
* concurrency;
* payload size;
* p50;
* p95;
* p99;
* throughput;
* memory;
* CPU;
* event-loop delay;
* browser patch duration.

Do not make superiority claims without comparable measurements.

# 19. Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical Runtime Map**
2. **Server, Protocol, Browser, Page, and Enterprise Boundaries**
3. **Verified Public API, Imports, Globals, and Bindings**
4. **Environment and Dotenv Layering**
5. **Installation and Asset Publication**
6. **60-Second Counter Quick Start**
7. **Component Registration, Rendering, and Lifecycle**
8. **Actions, Authorization, Middleware, and Validation**
9. **Directives, Modifiers, Polling, and Intersection**
10. **Forms and Browser Form State**
11. **Rooms, Signals, Broadcasts, and Presence**
12. **State Persistence and Redis**
13. **Protocol, Delivery States, Scheduling, and Idempotency**
14. **Browser Control Plane and Canonical Transport**
15. **Batching, Streaming, Optimistic, Offline, and Multi-Tab**
16. **Uploads and RawNode FS Integration**
17. **DOM Ownership, Patching, Transitions, and Reactive Integration**
18. **Full-Page Live and SDSPA Integration**
19. **Auth, Access, Session, and Multi-Tenancy**
20. **Cluster and Multi-Node Deployment**
21. **Events, Metrics, Health, Internal Routes, and Diagnostics**
22. **Console Commands**
23. **Testing and Real-Browser Validation**
24. **Complete RawNode Live Workshop**
25. **Complete Enterprise Operations Workspace**
26. **Production Deployment Guide**
27. **API-to-Example Index**
28. **Validation Status and External Requirements**
29. **Final Usage Checklist**

After the source audit and API map, present the Counter quick start immediately.

Do not bury the first runnable example under the enterprise sections.

# 20. Mandatory File Presentation Format

For every new example file, use:

**File**: `examples/live/02-counter/app/Http/Live/Counter.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
// complete file
```

For modifications to existing application or framework files, use:

**File**: `config/live.js`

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

Never use anchors from older uploads.

Do not modify RawNode Live Core merely to make an example easier.

When an example exposes a missing public API, document the gap instead of inventing the method.

# 21. Code Completeness

Do not use:

```js
// ...
// omitted for brevity
// existing code
// configure this yourself
// add your logic here
// TODO
```

Every example must include:

* complete imports;
* complete class definitions;
* complete `.rnv` templates;
* complete routes;
* complete browser modules;
* complete configuration;
* complete error handling;
* complete cleanup;
* real tests;
* exact commands;
* expected output.

Every referenced import must resolve.

Every route must point to a real handler.

Every directive must exist.

Every action must be explicitly exposed where required.

Every asynchronous resource must be closed.

# 22. Optional Downloadable Cookbook

When practical, produce:

```text
rawnode-live-complete-cookbook/
├── examples/
├── applications/
├── resources/
├── tests/
├── env/
├── docs/
├── tools/
├── MANIFEST.json
└── README.md
```

Include:

* source checks;
* relative-import checks;
* import-map checks;
* asset-publication checks;
* tests;
* SHA-256 manifest;
* no external dependencies.

# 23. Final Acceptance Criteria

The guide is complete only when:

1. The latest server source was audited.
2. The latest browser source was audited.
3. Canonical and legacy `live.js` files are distinguished.
4. The client release version and protocol version are distinguished.
5. Every public server export is documented.
6. Every public browser export is mapped.
7. Every provider binding is documented.
8. Every application helper is documented.
9. Every browser global is documented.
10. The import strategy is verified.
11. Asset publication is documented and tested.
12. A 60-second Counter works.
13. Initial props are demonstrated.
14. Explicit actions are demonstrated.
15. Fluent action policies are demonstrated.
16. Unknown actions are rejected.
17. Component lifecycle is demonstrated.
18. Safe nested state updates are demonstrated.
19. Directives are documented from source.
20. Modifiers are documented from source.
21. Loading state is demonstrated.
22. Polling is demonstrated.
23. intersection is demonstrated.
24. Server forms are demonstrated.
25. Browser form state is demonstrated.
26. Validator integration is demonstrated.
27. Browser events are demonstrated.
28. Rooms are demonstrated.
29. Signals are demonstrated.
30. Broadcasting is demonstrated.
31. Memory persistence is demonstrated.
32. Redis persistence is demonstrated.
33. Field-scoped persistence is demonstrated.
34. Broadcast field allowlists are demonstrated.
35. Protocol negotiation is demonstrated.
36. Delivery states are demonstrated.
37. Idempotent actions are demonstrated.
38. Ordered actions are demonstrated.
39. Request batching is demonstrated.
40. Streaming collections are demonstrated.
41. Local browser state is demonstrated.
42. Safe browser commands are demonstrated.
43. Optimistic actions are demonstrated.
44. Offline reconciliation is demonstrated.
45. Multi-tab coordination is demonstrated.
46. Uploads are demonstrated.
47. Upload bytes do not travel through ordinary action packets.
48. One physical browser WebSocket is used by default.
49. RawSocketClient owns reconnect and acknowledgements.
50. Shared socket ownership is demonstrated.
51. Resume after reconnect is demonstrated.
52. Component ownership is demonstrated.
53. Focus preservation is demonstrated.
54. Reactive integration is demonstrated.
55. Reactive state does not replace protected server state.
56. Paired client companions are demonstrated.
57. Full-page Live is demonstrated.
58. Live inside SDSPA is demonstrated.
59. SDSPA remains the page-navigation owner.
60. No duplicate browser connection is created.
61. Auth is enforced on the server.
62. Access abilities are enforced on the server.
63. Tenant isolation is tested.
64. Tenant room isolation is tested.
65. Cluster fanout is demonstrated.
66. Redis failure behavior is documented.
67. Events are documented.
68. Metrics are demonstrated.
69. Health is demonstrated.
70. Internal routes are secured or disabled in production.
71. Browser diagnostics are demonstrated.
72. Every current Live command is documented.
73. Finite Live commands start no transports.
74. Finite Live commands start no background cluster loop.
75. Machine-readable command output is valid.
76. Server tests use real assertions.
77. Browser tests cover cleanup.
78. Browser validation status is honest.
79. Error codes are mapped.
80. `outcomeUnknown` behavior is explained.
81. Graceful shutdown is demonstrated.
82. Shutdown is idempotent.
83. No duplicate listener remains.
84. No duplicate heartbeat remains.
85. No duplicate reconnect loop remains.
86. No duplicate component mount remains.
87. No timer leak remains.
88. No observer leak remains.
89. No pending acknowledgement leak remains.
90. No cluster subscription leak remains.
91. No `MaxListenersExceededWarning` occurs.
92. Development configuration is provided.
93. Test configuration is provided.
94. Production configuration is provided.
95. Secrets are never committed.
96. Complete starter and enterprise applications are included.
97. No external dependency is introduced.
98. No invented API appears.
99. No placeholder code remains.
100. Existing RawNode Live behavior is not broken.

The final result should function as the authoritative **RawNode Live Handbook and Cookbook**: approachable enough for a developer creating their first Counter, detailed enough for a team building full-page server-driven interfaces, and rigorous enough for an enterprise architect operating multi-tenant, clustered, resumable, observable Live applications.
