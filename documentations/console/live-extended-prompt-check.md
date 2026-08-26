
You are the Lead Architect and Principal Maintainer of **RawNode Live**.

Using the **latest uploaded server, browser, framework, configuration, provider, routing, and test sources as the sole implementation authority**, perform a complete audit and implement the next major generation of RawNode Live.

The goal is to evolve RawNode Live from an already powerful server-component and realtime runtime into a **complete, production-grade, enterprise-grade, zero-dependency application platform** with first-class support for:

1. nested components;
2. parent-child relationships;
3. typed and validated props;
4. parent-to-child and child-to-parent communication;
5. unrelated component communication;
6. backend model and collection binding;
7. forms and validation;
8. custom directives;
9. files, images, and uploads;
10. server-to-browser and browser-to-server events;
11. local Reactive state;
12. targeted DOM updates;
13. full-page rendering;
14. SDSPA integration;
15. persistence;
16. reconnect and resume;
17. offline-safe behavior;
18. multi-tab coordination;
19. presence and broadcasting;
20. multi-node clustering;
21. enterprise security;
22. observability;
23. testing;
24. developer tooling;
25. graceful lifecycle management.

This must be an additive, compatibility-first evolution.

Do not replace working RawNode Live behavior merely to imitate Laravel Livewire, Phoenix LiveView, Hotwire, or another system.

Do not add third-party npm packages.

Do not create a second WebSocket connection, a second reactive engine, a second browser router, or a second component registry.

# 1. Authoritative Source Files

Inspect the complete latest versions of all relevant files before proposing code, especially:

* `rawnode-src-live-full-code.txt`
* `rawnode-resources-assets-js-live-full-code.txt`
* `resources/assets/js/live.js`
* `resources/assets/js/rawnode-live-page.js`
* `resources/assets/js/rawnode-sdspa.js`
* `resources/assets/js/rawnode-reactive.js`
* the complete `resources/assets/js/live/` graph
* the complete RawSocketClient browser graph
* `resources/assets/js/app.js`
* `LiveServiceProvider.js`
* `ViewServiceProvider.js`
* `WebSocketServiceProvider.js`
* `EventServiceProvider.js`
* `config/live.js`
* `config/importmap.js`
* `config/sdspa.js`
* `config/ws.js`
* the current framework `package.json`
* the current `.rnv` layouts
* current Live components and views
* current View helpers and directives
* current HTTP and WebSocket routes  => done 
* current Reactive component runtime => done 
* current Reactive directive system => done 
* current SDSPA runtime
* current RawNode Events implementation => done 
* current RawNode Validator implementation => done 
* current RawNode Auth and Access implementations => done 
* current Session implementation => done 
* current RawMongo implementation => done 
* current RawNode FS implementation => done 
* current Redis implementation => done 
* current Console implementation => done 
* current Foundation lifecycle and invocation context => done 
* current tests, fixtures, benchmarks, type declarations, manifests, compatibility adapters, and examples

When several files have the same or similar names, identify the canonical implementation through:

1. package imports;
2. package exports;
3. browser import-map aliases;
4. provider imports;
5. provider bindings;
6. route registration;
7. asset publication;
8. layout script references;
9. test imports;
10. actual application boot paths.

Do not patch an inactive copy.

Do not combine APIs from different generations without an explicit compatibility adapter.

# 2. Current System Must Be Audited Before It Is Extended

The current implementation already appears to include significant functionality, including some or all of:

```text
LiveRuntime
LiveProtocolRouter
LiveConnection
LiveComponent
ComponentRegistry
LiveForm
LiveActionDefinition
LiveOperationLedger
LiveActionScheduler
LiveResumeRegistry
LiveStateStore
MemoryLiveStateStore
RedisLiveStateStore
LiveRoomPolicy
LiveMetrics
LiveCluster
LivePageRenderer
signed snapshots
protocol version negotiation
delivery states
request sequencing
idempotency
browser events
room signals
broadcasting
LiveClientTransport
LiveOperationJournal
LiveBrowserControlPlane
LiveComponentGraph
LiveOwnershipRegistry
LivePatchPipeline
LiveReactiveAdapter
LiveCommandRegistry
LiveRequestBundler
LiveStreamController
LiveOptimisticManager
LiveOfflineCoordinator
LiveTabCoordinator
LiveFormController
LiveUploadManager
LiveBrowserDiagnostics
```

For every item, classify it as:

* canonical;
* compatibility-only;
* complete;
* partially integrated;
* browser-only;
* server-only;
* duplicated;
* missing from public exports;
* missing from configuration;
* missing from tests;
* unsafe;
* production-ready.

Do not rebuild capabilities that already exist.

Do not assume that a browser-side component graph means the server already has a complete nested-component contract.

# 3. Existing Contracts That Must Be Preserved

Preserve current behavior and APIs for:

* existing generated Live components;
* `LiveComponent`;
* component keys;
* component views;
* component auto-registration;
* component aliases;
* explicit actions;
* action policies;
* signed snapshots;
* checksum compatibility;
* current protocol versions;
* current tuple compatibility;
* current action packet shapes;
* current browser event delivery;
* current persistence settings;
* current broadcast settings;
* current rooms;
* current state drivers;
* current Live pages;
* current SDSPA pages;
* current application helpers;
* current View helpers;
* current import aliases;
* current browser globals;
* current Console commands;
* current service bindings;
* current shutdown behavior.

Preserve component declarations such as:

```js
export default class Counter extends LiveComponent {
  static key = 'counter';
  static view = 'live.counter';
  static actions = ['increment', 'decrement', 'reset'];

  static shouldPersist = false;
  static persistScope = 'room';
  static persistKey = null;
  static persistFields = ['count'];

  static shouldBroadcast = true;
  static broadcastRoom = 'general';
  static broadcastFields = ['count'];

  async mount(props = {}) {
    await super.mount({
      count: 0,
      ...props,
    });

    return this;
  }
}
```

Preserve framework helpers such as:

```js
app.live();
app.liveComponent(name, props, options);
app.livePages();
app.livePage();
```

Preserve current browser compatibility surfaces where supported:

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

Any necessary breaking change requires:

* a compatibility profile;
* protocol negotiation;
* a migration adapter;
* an upgrade guide;
* tests for old and new behavior;
* a deprecation timeline.

# 4. Non-Negotiable Constraints

The completed system must remain:

* zero external dependencies;
* modern ESM;
* Node.js primitive based;
* RawNode-native;
* server-authoritative;
* build-free for ordinary applications;
* asynchronous;
* non-event-loop-blocking;
* stream-first for files;
* backpressure-aware;
* bounded under load;
* cancellation-aware;
* multi-tenant ready;
* multi-node ready;
* testable;
* observable;
* backward compatible.

Do not introduce:

* React;
* Vue;
* Svelte;
* Alpine;
* Socket.IO;
* Livewire packages;
* Phoenix packages;
* morphdom;
* state-management packages;
* upload packages;
* schema packages;
* event-bus packages;
* queue packages;
* reconnect packages;
* DOM test packages.

Do not use:

* `eval`;
* `new Function`;
* arbitrary method invocation;
* arbitrary module imports supplied by the browser;
* arbitrary server-supplied JavaScript;
* unbounded JSON parsing;
* unbounded queues;
* unbounded component trees;
* unbounded event history;
* unbounded pending acknowledgements;
* synchronous filesystem operations in hot paths;
* large file bodies inside ordinary Live action packets.

# 5. Product Definition

RawNode Live should become a complete platform with these explicit layers:

```text
RawNode Live Component Core
    component classes
    props
    state
    lifecycle
    actions
    forms
    validation
    model binding
    rendering
    child components
    error boundaries

RawNode Live Component Tree
    parent identity
    child identity
    root identity
    stable keys
    child slots
    ownership
    targeted updates
    tree revisions
    tree disposal

RawNode Live Protocol
    versioned envelopes
    component targeting
    prop revisions
    action requests
    acknowledgements
    events
    browser commands
    patches
    streams
    uploads
    resume
    errors

RawNode Live Browser
    one physical connection
    component graph
    directives
    action dispatch
    local state
    batching
    streams
    optimistic state
    offline policy
    multi-tab coordination
    forms
    uploads
    diagnostics

RawNode Live DOM
    keyed patching
    nested boundaries
    focused-input preservation
    selection preservation
    transitions
    permanent regions
    ignored regions
    Reactive islands
    Editor-owned regions

RawNode Live Integrations
    RawNode View
    RawNode Reactive
    RawNode SDSPA
    RawSocketClient
    RawNode Events
    RawNode Validator
    RawNode Auth
    RawNode Access
    RawNode Session
    RawMongo
    RawNode FS
    Redis
    RawNode Cache
    RawNode Console

RawNode Live Enterprise
    persistence
    distributed state
    presence
    cluster fanout
    security
    metrics
    health
    audit
    tracing
    DevTools
    testing
```

# 6. Competitive Research

Use current official documentation and release notes for:

* Laravel Livewire;
* Phoenix LiveView;
* Hotwire Turbo;
* htmx.

Create a source-cited capability matrix covering:

* nested components;
* props;
* component events;
* modelable child components;
* forms;
* validation;
* uploads;
* browser events;
* local state;
* lazy and deferred components;
* isolated updates;
* request bundling;
* streaming lists;
* navigation;
* reconnect;
* offline behavior;
* lifecycle hooks;
* custom directives;
* testing;
* observability;
* accessibility;
* multi-node deployment.

Classify every capability as:

* RawNode already supports;
* partially supported;
* parity-critical;
* RawNode differentiator;
* optional extension;
* intentionally excluded;
* deployment validation required.

Do not copy competitor APIs blindly.

Do not claim RawNode superiority without measurable evidence.

# 7. First-Class Component Tree

Implement a server-authoritative component tree.

Every mounted component must have a stable identity containing concepts such as:

```text
component name
component instance ID
root component ID
parent component ID
stable key
tree path
tree generation
component revision
props revision
state revision
render revision
```

The exact implementation must follow current protocol and browser graph conventions.

Requirements:

* root components;
* nested children;
* deeply nested children;
* conditional children;
* repeated children;
* keyed child lists;
* dynamic insertion;
* dynamic removal;
* dynamic movement;
* child replacement;
* child disposal;
* independent child updates;
* independent child loading state;
* independent child errors;
* independent child action queues;
* parent-owned and child-owned DOM boundaries;
* bounded depth;
* bounded children per component;
* bounded total nodes per tree.

A child component in a loop must have an explicit stable key.

Development may warn about a missing key.

Production or strict mode should reject ambiguous repeated children.

# 8. Server and Browser Tree Symmetry

The browser already has or may have a `LiveComponentGraph`.

Create a matching server-side tree contract.

Both sides should agree on:

```text
component ID
parent ID
child IDs
component key
component name
revision
generation
pending actions
ownership
connection state
```

The server must not treat nested children as anonymous HTML fragments.

The browser must not infer critical parent-child relationships solely from DOM position when the protocol can provide explicit identities.

Tree snapshots and diagnostics must be bounded.

# 9. Nested Rendering

A parent render must not destroy independently mounted child state.

Support an explicit child placeholder or component rendering mechanism.

Possible concepts include:

```rnv
@live('dashboard.stats', {
  projectId: project.id,
}, {
  key: `stats:${project.id}`,
})
```

or:

```rnv
<rn-live
  component="dashboard.stats"
  rn:key="stats:{{ project.id }}"
  :project-id="project.id"
/>
```

These examples are illustrative.

Choose the final syntax after auditing current View and Live directives.

Requirements:

* child component output has its own signed identity;
* parent output contains a stable child boundary;
* parent patching preserves unchanged child roots;
* child actions patch only the child when possible;
* parent rerender may update child props without resetting child-local state;
* removed children are disposed exactly once;
* nested children are rediscovered without duplicate mounts;
* child component HTML cannot escape its boundary.

# 10. Props Contract

Create a formal prop system.

Props should support:

* required props;
* optional props;
* default values;
* type validation;
* custom validation;
* coercion;
* aliases;
* serialization;
* maximum byte size;
* maximum nesting depth;
* sensitive props;
* immutable props;
* modelable props;
* parent-owned props;
* child-local state derived from props.

Illustrative component declaration:

```js
export default class ProjectCard extends LiveComponent {
  static props = {
    projectId: {
      type: 'string',
      required: true,
    },

    title: {
      type: 'string',
      default: '',
      maxBytes: 512,
    },

    readonly: {
      type: 'boolean',
      default: false,
    },
  };
}
```

Use a better syntax if it fits current RawNode conventions.

Props must be one-way by default:

```text
parent → child
```

A child must not mutate parent state merely by mutating a prop.

Two-way behavior must use an explicit model contract.

# 11. Prop Reconciliation

When a parent updates child props:

1. validate the new props;
2. compute a prop revision;
3. detect actual changes;
4. run an optional prop-change lifecycle hook;
5. preserve child-local state unless policy says otherwise;
6. rerender only the affected child;
7. reject stale prop updates;
8. avoid remounting unchanged children.

Define behavior for:

* removed props;
* changed keys;
* child replacement;
* default restoration;
* invalid props;
* sensitive props;
* async prop resolution;
* cancelled parent renders.

# 12. Slots and Composition

Evaluate first-class slots or named child-content regions.

Support where justified:

* default slot;
* named slots;
* fallback content;
* slot props;
* nested slots;
* conditional slot content;
* server-rendered slot fragments.

Define ownership clearly.

A slot must not become an arbitrary executable template supplied by the browser.

# 13. Parent-to-Child Communication

Support safe parent-to-child communication through:

1. prop updates;
2. targeted component events;
3. explicit child commands;
4. shared server-domain state where appropriate.

Do not expose arbitrary child methods.

Possible API concepts include:

```js
await this.emitToChild(
  'stats',
  'project:refresh',
  {
    projectId: this.state.projectId,
  },
);
```

or:

```js
await this.dispatchTo(
  {
    componentId: childId,
  },
  'project:refresh',
  payload,
);
```

These are illustrative only.

The final API must be:

* typed or schema-validated;
* bounded;
* authorized;
* target-specific;
* revision-aware;
* observable;
* safe across reconnect.

# 14. Child-to-Parent Communication

Support child events that bubble to an owning parent.

Possible concepts:

```js
this.emitUp('item:selected', {
  itemId,
});
```

or a more explicit target-based API.

Requirements:

* event allowlist;
* event schema;
* payload limit;
* propagation control;
* one-level or ancestor bubbling;
* cancellation where justified;
* acknowledgement where required;
* exact event ordering;
* parent disposal handling;
* no arbitrary method dispatch.

# 15. Communication Between Unrelated Components

Support component communication through explicit scopes:

```text
component instance
component type
page
connection
session
user
room
tenant
application
```

Possible operations include:

```text
emitToInstance
emitToType
emitToPage
emitToRoom
broadcastToTenant
```

Choose final names after source audit.

Requirements:

* target validation;
* server authorization;
* tenant isolation;
* payload schema;
* payload byte limit;
* event version;
* delivery semantics;
* duplicate suppression;
* listener cleanup;
* no global DOM scans.

Unrelated component communication must not require direct object references across requests.

# 16. Component Event Registry

Create a formal event-listener contract.

Possible declaration:

```js
static listeners = {
  'cart:item-added': 'refreshCart',
  'profile:updated': 'reloadProfile',
};
```

Extend it where useful to support:

* source constraints;
* target scope;
* payload schema;
* authorization;
* once;
* priority;
* propagation;
* replay policy;
* timeout;
* error policy.

Listeners must be compiled and frozen in production.

Unknown listeners must not execute arbitrary methods.

# 17. Browser Events

Preserve and strengthen server-to-browser events.

Support safe event delivery to:

* component root;
* document;
* window;
* a declared ref;
* a registered client adapter.

Example concept:

```js
this.dispatchBrowser('toast:show', {
  type: 'success',
  message: 'Project saved.',
});
```

Requirements:

* event-name allowlists or namespace policies;
* bounded payloads;
* no secrets;
* no arbitrary HTML;
* no arbitrary JavaScript;
* lifecycle-aware listener cleanup;
* page and component ownership;
* structured diagnostics.

# 18. Safe Browser Commands

Use the current client-command registry rather than arbitrary JavaScript.

Support registered operations such as:

* focus;
* blur;
* select;
* scroll;
* add class;
* remove class;
* toggle class;
* set attribute;
* remove attribute;
* show;
* hide;
* transition;
* dispatch browser event;
* navigate;
* update local state.

Server responses must never contain executable JavaScript strings.

Commands must be:

* registered;
* schema-validated;
* bounded;
* ownership-aware;
* patch-aware;
* observable;
* disposable.

# 19. RawNode Events Integration

Define the boundary between Live component events and RawNode Events.

Use component events for:

* UI coordination;
* parent-child communication;
* page-local communication;
* room-local realtime behavior.

Use RawNode Events for:

* application domain events;
* cross-module communication;
* durable workflows;
* projections;
* outbox publishing;
* background processing.

Provide adapters such as:

```text
RawNode Event → targeted Live event
Live action success → RawNode domain event
RawNode outbox event → Live room broadcast
```

Do not make every UI event durable.

Do not describe an in-memory event emission as guaranteed delivery.

# 20. Transport Boundaries

Use the right transport for the right purpose.

## Browser communication

Use the canonical RawSocketClient/WebSocket path.

It must own:

* the physical WebSocket;
* reconnect;
* heartbeat;
* acknowledgement correlation;
* connection state;
* namespace state;
* backpressure;
* bounded outgoing queues.

## In-process communication

Use primitive Node.js events or RawNode Events.

## Multi-node communication

Use Redis pub/sub, Redis streams, or another existing RawNode distributed transport where justified.

## TCP and UDP

TCP and UDP may be used for internal server-to-server functionality only when they provide a real advantage.

Do not require TCP or UDP for ordinary browser Live components.

Do not create extra transport listeners.

# 21. Canonical Connection Ownership

There must be one physical WebSocket per application/origin/path/namespace by default.

The Live client should be an adapter over RawSocketClient.

The following must not create separate reconnect loops:

* Live;
* RawNode Reactive;
* RawNode Editor;
* SDSPA;
* application realtime code.

Support connection pooling and ownership reference counting.

Disposing one component must not close a shared socket still used by another owner.

# 22. Versioned Component Protocol

Extend the current protocol additively.

A component-targeted request should carry relevant concepts such as:

```js
{
  protocolVersion,
  capabilities,
  connectionId,
  requestId,
  operationId,
  actionId,
  renderId,

  treeId,
  treeGeneration,

  componentId,
  componentName,
  componentKey,
  parentId,

  baseRevision,
  propsRevision,
  stateRevision,

  action,
  params,
  sync,

  snapshot,
  signature,
  resumeToken,
}
```

A response should carry relevant concepts such as:

```js
{
  protocolVersion,
  requestId,
  operationId,
  actionId,
  renderId,

  treeId,
  componentId,
  parentId,

  status,
  delivery,
  revision,

  patch,
  html,
  props,
  state,
  snapshot,
  signature,

  childOperations,
  events,
  browserCommands,
  streams,
  errors,
}
```

Do not blindly adopt these exact fields.

Reconcile them with the current protocol.

Requirements:

* backward-compatible decoding;
* protocol negotiation;
* capability negotiation;
* per-component sequence;
* tree generation;
* stale-response detection;
* operation idempotency;
* bounded packets;
* structured errors;
* cancellation;
* resume.

# 23. Delivery Semantics

Preserve and document explicit delivery states such as:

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

Define correct retry behavior for every state.

An action that may have reached the server must retain its original operation ID during retry or resume.

Do not claim exactly-once network delivery.

The honest contract should be equivalent to:

```text
at-least-once transport possibility
+
idempotent operation identity
+
one canonical retained result
```

# 24. Component Lifecycle

Design one deterministic lifecycle.

Evaluate hooks such as:

```text
construct
boot
mount
hydrate
propsUpdating
propsUpdated
authorize
validate
beforeAction
action
afterAction
beforeRender
render
rendered
dehydrate
exception
unmount
dispose
```

Use only hooks with real value.

Specify:

* once-only hooks;
* per-request hooks;
* per-action hooks;
* per-render hooks;
* async hooks;
* cancellation;
* timeouts;
* error handling;
* nested ordering;
* parent-before-child order;
* child-before-parent teardown;
* cleanup registration;
* idempotent disposal.

# 25. Component Error Boundaries

Support:

* component-local error boundary;
* child error isolation;
* parent fallback UI;
* page-level fallback;
* transport errors;
* stale-state recovery;
* patch recovery;
* model-binding errors;
* validation errors;
* production-safe messages;
* development diagnostics.

A failed child must not necessarily destroy the entire page.

Error boundaries must not expose protected state or stack traces in production.

# 26. State Ownership

Define state categories explicitly:

```text
props
public server state
protected server state
private runtime state
persisted state
local browser state
optimistic browser state
derived state
model-bound state
```

Only safe serializable state may enter a signed snapshot.

Do not serialize:

* database connections;
* model instances;
* repositories;
* service instances;
* request objects;
* response objects;
* secrets;
* authorization decisions;
* functions;
* arbitrary class instances.

# 27. Sensitive State

Support field policies for:

* snapshot inclusion;
* browser visibility;
* persistence;
* broadcast;
* logging;
* diagnostics.

Possible declaration:

```js
static state = {
  email: {
    expose: true,
    persist: true,
  },

  resetToken: {
    expose: false,
    persist: false,
    redact: true,
  },
};
```

Use a better syntax if current RawNode conventions provide one.

Production must fail closed.

# 28. State Scopes

Define and support appropriate scopes:

```text
request
component
connection
session
user
room
tenant
global
```

For each scope, document:

* key derivation;
* ownership;
* TTL;
* serialization;
* locking;
* revisioning;
* cleanup;
* cluster behavior;
* tenant isolation.

# 29. Model Binding Architecture

Audit whether current `static model` scaffolding has a real runtime implementation.

Do not confuse generated metadata with working model binding.

Create a formal model-binding layer using current RawMongo conventions.

Possible architectural elements:

```text
LiveModelReference
LiveModelBinder
LiveCollectionBinding
LiveModelPolicy
LiveModelSnapshot
LiveModelConflictError
```

Names are illustrative.

A model reference should contain only safe identity and version metadata, for example:

```js
{
  type: 'User',
  id: '...',
  version: 17,
}
```

Do not serialize full ORM/model instances into Live snapshots.

# 30. Single Model Binding

Support:

* resolving a model by ID;
* route-derived identity;
* prop-derived identity;
* authorization;
* not-found handling;
* field allowlists;
* hidden fields;
* casts;
* dirty fields;
* validation;
* optimistic concurrency;
* model version;
* refresh;
* save;
* delete;
* transactions where supported;
* conflict recovery.

Illustrative component:

```js
export default class UserProfileForm extends LiveComponent {
  static model = {
    name: 'user',
    type: User,
    idFrom: 'props.userId',
    fields: [
      'name',
      'email',
    ],
    ability: 'users.update',
  };
}
```

Choose a better contract if appropriate.

# 31. Collection Binding

Support bounded collection binding with:

* filters;
* sort;
* projection;
* cursor pagination;
* page size;
* maximum page size;
* eager relation limits;
* streaming updates;
* empty state;
* loading state;
* refresh;
* insert;
* update;
* remove.

Do not load an entire collection into memory.

Do not place unbounded model arrays into signed snapshots.

# 32. Explicit Two-Way Modelable Components

Support a controlled mechanism for child components that behave like form inputs.

Possible concept:

```rnv
@live('form.address', {
  value: state.address,
}, {
  model: 'address',
})
```

The exact API must be designed after source inspection.

Requirements:

* explicit declaration;
* one modelable prop by default;
* parent authorization;
* schema validation;
* revision tracking;
* cycle detection;
* no arbitrary parent-path mutation;
* no prototype keys;
* no stale overwrite;
* child-local buffering where configured;
* debounce and lazy modes.

# 33. Unit of Work

For model mutations, integrate:

* validation;
* authorization;
* optimistic concurrency;
* RawMongo transaction or safe fallback;
* domain events;
* outbox where durability is required;
* rerender;
* broadcast;
* audit.

Do not emit a success UI before an irreversible model mutation is confirmed unless an explicit optimistic policy exists.

# 34. Directive System

Audit every current `rn:*` directive and modifier.

Create one canonical Live directive registry.

Do not hard-code every directive in one monolithic parser.

A custom directive should be able to expose hooks such as:

```js
{
  mount,
  update,
  beforeRequest,
  afterResponse,
  onPatch,
  unmount,
}
```

Use the current Reactive directive lifecycle and cleanup concepts where appropriate.

Do not duplicate Reactive behavior unnecessarily.

# 35. Directive Registration

Provide a public API equivalent to:

```js
liveDirectives.register('tooltip', factory);
liveDirectives.unregister('tooltip');
liveDirectives.has('tooltip');
liveDirectives.inspect('tooltip');
```

Use names consistent with current browser APIs.

Requirements:

* duplicate policy;
* production freeze;
* metadata;
* allowed modifiers;
* payload schema;
* ownership;
* cleanup;
* diagnostics;
* lazy loading through trusted import-map modules only.

# 36. Core Directives

Audit, preserve, and extend high-value directives including:

```text
rn:click
rn:submit
rn:change
rn:input
rn:blur
rn:focus
rn:keydown
rn:keyup
rn:model
rn:loading
rn:dirty
rn:offline
rn:target
rn:poll
rn:intersect
rn:init
rn:confirm
rn:transition
rn:stream
rn:ignore
rn:permanent
rn:key
rn:ref
rn:error
rn:upload
rn:preview
rn:navigate
rn:cloak
rn:lazy
rn:defer
```

Do not implement a directive merely because it appears in this list.

First determine:

* whether it already exists;
* whether Reactive already owns it;
* whether it belongs in Live Core;
* whether it belongs in an optional extension;
* whether it should be rejected.

# 37. Directive Modifiers

Support relevant modifiers such as:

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
arrowup
arrowdown
ctrl
meta
shift
alt
exact
number
boolean
trim
```

Requirements:

* no `eval`;
* safe parsing;
* bounded arguments;
* deterministic listener cleanup;
* no duplicate listeners after patching;
* clear development errors;
* production-safe failures.

# 38. Form System

Extend the existing `LiveForm` rather than introducing a disconnected form abstraction.

Support:

* nested fields;
* arrays;
* repeatable fields;
* dynamic rows;
* field defaults;
* field allowlists;
* validation rules;
* validation messages;
* validation attributes;
* error bags;
* touched state;
* dirty state;
* pending state;
* field-level validation;
* form-level validation;
* debounce;
* lazy model updates;
* submit-only updates;
* reset;
* partial reset;
* old values;
* cancellation;
* stale-form recovery;
* server-side authorization.

# 39. Validator Integration

Use RawNode Validator for server validation where appropriate.

Support:

* schema compilation;
* async validation;
* bounded rule execution;
* deadlines;
* field errors;
* global form errors;
* sanitization;
* coercion;
* strict unknown-key handling;
* custom validation messages;
* production redaction.

The browser may provide immediate UX validation, but the server remains authoritative.

# 40. Images and File Inputs

Provide directives and component APIs for:

* image selection;
* image preview;
* file selection;
* file list;
* upload progress;
* cancellation;
* retry;
* validation;
* removal;
* finalization.

Browser preview URLs must be revoked during cleanup.

Do not retain stale `Blob` or object URL references.

# 41. Upload Architecture

Large file bytes must use:

* HTTP streaming;
* multipart upload;
* or direct-to-storage upload through RawNode FS.

Use Live messages for:

* negotiation;
* validation;
* upload session creation;
* progress;
* finalization;
* cancellation;
* errors.

Do not send large files through ordinary Live action packets.

Support:

* maximum file count;
* maximum individual size;
* maximum total size;
* content-type allowlist;
* extension allowlist;
* checksums;
* tenant ownership;
* temporary upload IDs;
* expiry;
* cleanup;
* authorization;
* direct-to-storage presigning where supported;
* resumable multipart upload where supported.

# 42. Lazy and Deferred Components

Support:

* lazy-on-visible;
* lazy-on-idle;
* lazy-on-interaction;
* deferred-after-page-ready;
* manually triggered loading;
* placeholder views;
* loading skeletons;
* cancellation;
* timeout;
* retry.

A lazy child must retain a stable identity before it mounts.

Parent rerenders must not create duplicate lazy loads.

# 43. Isolated Components and Actions

Allow explicitly isolated updates.

Use isolation for:

* slow analytics panels;
* independent polling widgets;
* large table refreshes;
* long-running actions.

Isolation must not violate shared transaction ordering.

Document when isolation is unsafe.

# 44. Request Scheduling and Bundling

Build upon the current bounded action scheduler and browser request bundler.

Support:

* serial per-component actions;
* bounded global concurrency;
* bounded queue per component;
* action timeout;
* cancellation;
* isolated actions;
* latest-only actions;
* debounce;
* throttle;
* batch-compatible actions;
* batch size limits;
* batch byte limits;
* priority;
* fair scheduling;
* metrics.

Do not bundle actions whose ordering or transaction boundaries would become ambiguous.

# 45. Streaming Collections

Use the existing or current `LiveStreamController`.

Support:

```text
append
prepend
insert
update
remove
move
reset
limit
prune
```

Requirements:

* stable item keys;
* duplicate prevention;
* out-of-order protection;
* bounded client state;
* bounded server state;
* transitions;
* focus preservation;
* accessibility announcements;
* pagination compatibility.

# 46. Local Reactive State

Use RawNode Reactive for interactions that do not require a server roundtrip.

Examples:

* dropdown state;
* selected tab;
* modal visibility;
* temporary filter;
* hover state;
* local animation state;
* optimistic indicator;
* connection status.

Define a bridge between:

```text
server state
local state
optimistic state
derived state
synchronized state
```

Local Reactive state must not become authoritative for:

* authorization;
* payment state;
* database state;
* tenant identity;
* user identity;
* workflow approval;
* protected model fields.

# 47. DOM Ownership

There must be one owner for each DOM region.

| Region                | Owner                   |
| --------------------- | ----------------------- |
| Live root             | RawNode Live            |
| Nested Live root      | Child Live component    |
| Local Reactive island | RawNode Reactive        |
| Editor canvas         | RawNode Editor          |
| SDSPA page outlet     | RawNode SDSPA           |
| Persistent shell      | RawNode SDSPA/View      |
| Custom client widget  | Registered adapter      |
| Managed head          | SDSPA/View head manager |

Implement explicit markers or ownership contracts for:

* ignore children;
* ignore all patches;
* permanent nodes;
* Reactive-owned nodes;
* Editor-owned nodes;
* streamed regions;
* replace-only regions.

# 48. DOM Patching

Build upon the existing browser patch pipeline.

Requirements:

* keyed identity;
* nested component boundaries;
* focused input protection;
* cursor preservation;
* textarea selection;
* contenteditable selection;
* checkbox and radio correctness;
* selected option correctness;
* scroll preservation;
* custom-element safety;
* media state preservation;
* transitions;
* lifecycle hooks;
* script non-reexecution;
* child disposal;
* directive disposal;
* stale-patch rejection;
* cooperative scheduling.

Full `replaceWith()` should be a recovery or compatibility fallback, not the default production strategy.

# 49. Full-Page Live and SDSPA

Preserve initial server rendering.

When SDSPA is enabled:

```text
SDSPA owns broad page navigation.
Live owns component actions and component patches.
Reactive owns declared local islands.
```

Live must:

* mount components after SDSPA commits;
* preserve compatible persistent components;
* dispose removed components;
* avoid duplicate WebSocket connections;
* avoid duplicate global listeners;
* avoid intercepting SDSPA-owned links;
* avoid re-registering browser routes;
* support back/forward navigation;
* preserve first-load asset correctness.

# 50. Reconnect and Resume

Build upon the current resume registry and browser operation journal.

The client should retain bounded resume information such as:

```text
connection identity
tree identities
component identities
last acknowledged operation
last applied revision
joined rooms
pending safe operations
protocol capabilities
resume token
```

Reconnect flow:

1. reconnect through the canonical transport;
2. authenticate;
3. negotiate protocol;
4. submit resume token;
5. restore authorized rooms;
6. reconcile pending operations;
7. request missed updates;
8. rehydrate invalid components;
9. reject stale tree state;
10. avoid duplicate listeners.

# 51. Offline Policy

Support offline behavior only for explicitly safe actions.

Every action should be classifiable as:

```text
never queue
queue if idempotent
latest value wins
append safely
requires user confirmation
```

Offline storage must be bounded by:

* item count;
* bytes;
* age;
* per-component count;
* per-action count.

Never silently discard unsynchronized work.

Provide export or recovery when replay is impossible.

# 52. Multi-Tab Coordination

Use the existing tab coordinator and browser primitives.

Support:

* tab identity;
* heartbeat;
* leader election where useful;
* operation claims;
* duplicate action prevention;
* shared connection strategy where justified;
* stale-tab cleanup;
* BroadcastChannel fallback;
* storage-event fallback;
* complete teardown.

# 53. Rooms and Presence

Support:

* public rooms;
* private user rooms;
* tenant rooms;
* document rooms;
* component-instance rooms;
* presence snapshots;
* joined;
* left;
* heartbeat;
* stale-member expiration;
* capacity limits;
* authorization;
* bounded metadata.

Room identity must come from trusted server context.

Do not trust browser-supplied user or tenant IDs.

# 54. Cluster and Distributed State

Build upon current Redis state and Live cluster behavior.

Support:

* node identity;
* versioned cluster envelopes;
* room fanout;
* tenant scope;
* event ordering metadata;
* bounded deduplication;
* deduplication TTL;
* state revision;
* distributed locking;
* fencing tokens;
* lock-loss detection;
* stale-writer rejection;
* Redis reconnect;
* degraded mode;
* optional durable Redis stream;
* dead-letter handling;
* graceful shutdown.

Do not claim strict global ordering unless implemented and tested.

Redis must remain optional for single-node use.

# 55. Authentication, Access, and Session

Integrate with RawNode Auth, Access, and Session.

Enforce authorization at:

* page render;
* component mount;
* child mount;
* prop resolution;
* model resolution;
* action execution;
* event dispatch;
* event reception;
* room join;
* room broadcast;
* upload negotiation;
* upload finalization;
* persistence;
* diagnostics.

Possible abilities include:

```text
live.component.view
live.component.mount
live.component.action
live.component.event
live.model.read
live.model.update
live.room.join
live.room.broadcast
live.upload.create
live.state.inspect
live.state.flush
```

Ability names may be application conventions, but the enforcement mechanism must be real.

# 56. Multi-Tenancy

Every relevant Live identity must support tenant binding:

```text
snapshot
component tree
component instance
state key
model reference
room
event
operation
resume token
upload
cache entry
diagnostic record
```

Cross-tenant substitution must fail.

Tenant IDs must come from authenticated server context.

# 57. Snapshot Security

Signed snapshots must support:

* current protocol version;
* component name;
* component ID;
* parent ID;
* tree ID;
* tree generation;
* props revision;
* state revision;
* tenant binding;
* session/user binding where required;
* key ID;
* expiry;
* key rotation;
* canonical serialization;
* constant-time verification;
* replay controls;
* maximum bytes.

Preserve existing snapshot formats through compatibility decoding.

# 58. Threat Model

Test and defend against:

* snapshot tampering;
* snapshot replay;
* child snapshot used as parent;
* snapshot used for a different component;
* snapshot used in another tenant;
* forged component ID;
* forged parent ID;
* arbitrary action name;
* arbitrary listener method;
* arbitrary prop path;
* arbitrary parent model path;
* prototype pollution;
* mass assignment;
* model-ID substitution;
* stale revisions;
* duplicate operation collision;
* oversized props;
* oversized state;
* oversized HTML;
* oversized events;
* excessive tree depth;
* excessive children;
* event floods;
* action floods;
* reconnect floods;
* room spoofing;
* actor spoofing;
* unsafe browser commands;
* XSS;
* unsafe URLs;
* upload abuse;
* cluster-message forgery;
* secret leakage.

Production must fail closed.

# 59. Observability

Extend current metrics, health, diagnostics, tracing, and events.

Track:

```text
rawnode_live_components_registered
rawnode_live_component_trees_active
rawnode_live_components_active
rawnode_live_child_mounts_total
rawnode_live_child_unmounts_total
rawnode_live_prop_updates_total
rawnode_live_prop_validation_failures_total
rawnode_live_component_events_total
rawnode_live_component_event_failures_total
rawnode_live_actions_total
rawnode_live_action_duration_ms
rawnode_live_action_rejections_total
rawnode_live_action_duplicates_total
rawnode_live_action_timeouts_total
rawnode_live_pending_actions
rawnode_live_render_duration_ms
rawnode_live_patch_duration_ms
rawnode_live_patch_bytes
rawnode_live_snapshot_failures_total
rawnode_live_model_load_duration_ms
rawnode_live_model_conflicts_total
rawnode_live_validation_failures_total
rawnode_live_upload_bytes
rawnode_live_resume_success_total
rawnode_live_resume_failures_total
rawnode_live_offline_queue_items
rawnode_live_rooms
rawnode_live_presence_members
rawnode_live_cluster_messages_total
```

Do not use high-cardinality metric labels for:

* user ID;
* tenant ID;
* component instance ID;
* operation ID;
* full room name;
* full URL.

# 60. Diagnostics and DevTools

Provide development diagnostics for:

* component tree;
* parent and child identities;
* props;
* prop revisions;
* protected-state redaction;
* component state;
* pending actions;
* event timeline;
* model binding;
* render timing;
* patch timing;
* rooms;
* connection;
* reconnect;
* resume;
* offline queue;
* uploads;
* errors.

DevTools must:

* be disabled in production by default;
* use bounded history;
* redact sensitive state;
* avoid changing runtime behavior;
* use the existing connection;
* dispose cleanly.

# 61. Service Provider

The canonical `LiveServiceProvider` should expose or coordinate appropriate services such as:

```text
live
live.runtime
live.router
live.registry
live.treeRegistry
live.props
live.events
live.models
live.forms
live.validator
live.metrics
live.rooms
live.roomPolicy
live.state
live.operations
live.scheduler
live.resume
live.cluster
live.pages
live.pageRenderer
live.uploads
live.health
live.diagnostics
```

Use only bindings justified by the final architecture.

Requirements:

* `register()` performs no transport I/O;
* duplicate provider registration is safe;
* aliases resolve to canonical instances;
* background cluster work respects invocation context;
* finite Console commands start no background loop;
* teardown is idempotent;
* partial boot rolls back owned resources.

# 62. Configuration

Create one coherent, validated `config/live.js`.

Reconcile existing and new configuration for:

```text
enabled
profile
secret
keys
trace
protocol
limits
actions
components
tree
props
events
models
forms
validation
navigation
rooms
state
delivery
scheduler
resume
browser
directives
uploads
offline
multiTab
cluster
metrics
health
diagnostics
security
compatibility
pages
```

Every key must:

* have a documented type;
* have a safe default;
* be normalized once;
* have an environment override where useful;
* be consumed by runtime code;
* have a test;
* appear in diagnostics with secrets redacted.

Do not keep dead configuration.

# 63. Development Environment Baseline

Treat this development environment file as the current baseline:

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

Audit:

* which variables are consumed;
* which variables are unused;
* which important variables are missing;
* whether routes are safe for development;
* whether routes are safe for production;
* how Live and SDSPA navigation ownership is resolved;
* how cluster background work is suppressed when disabled;
* how secrets should be supplied from a secret layer;
* how Dotenv precedence applies.

Provide complete:

```text
.env.dev.example
.env.test.example
.env.production.example
```

Never place production secrets in the shared environment file.

# 64. CLI and Generators

Preserve current Live commands and generator behavior.

Audit exact command signatures.

Extend the generator coherently with commands or flags such as:

```bash
node raw make:live Dashboard
node raw make:live Dashboard --nested
node raw make:live Stats --parent=Dashboard
node raw make:live AddressInput --modelable=value
node raw make:live UserForm --model=User
node raw make:live FileUploader --upload
node raw make:live ActivityStream --stream
node raw make:live Analytics --lazy
node raw make:live TestComponent --tests
```

Potential dedicated commands:

```text
make:live-child
make:live-form
make:live-directive
make:live-policy
make:live-test
make:live-page
make:live-layout
```

Use only commands and flags implemented by the final system.

Generators must support:

* dry-run;
* force protection;
* atomic writes;
* nested names;
* safe paths;
* component key generation;
* parent metadata;
* prop definitions;
* actions;
* listeners;
* model binding;
* tests;
* view generation;
* no duplicate imports.

# 65. Type and IDE Support

Provide declarations and JSDoc for:

* component classes;
* component props;
* component state;
* tree records;
* lifecycle hooks;
* actions;
* events;
* listeners;
* forms;
* model binding;
* directives;
* browser commands;
* protocol packets;
* patches;
* uploads;
* rooms;
* resume;
* configuration;
* testing utilities.

Add strict NodeNext type-consumer tests.

Do not document an API that does not exist at runtime.

# 66. Required Demonstration Applications

## Application A — Nested Project Dashboard

Build a complete application containing:

```text
ProjectDashboard
├── ProjectHeader
├── ProjectFilters
├── ProjectStats
│   ├── MetricCard
│   ├── MetricCard
│   └── MetricCard
├── TaskList
│   └── TaskRow[]
├── ActivityStream
├── ProjectMembers
└── ProjectFileUploader
```

Demonstrate:

* nested components;
* props;
* prop updates;
* keyed repeated children;
* child events;
* parent events;
* unrelated component events;
* model binding;
* validation;
* streamed list updates;
* file uploads;
* optimistic actions;
* loading state;
* error boundaries;
* cleanup.

## Application B — Enterprise Multi-Tenant Operations Workspace

Demonstrate:

* authenticated users;
* tenant isolation;
* Access policies;
* Session;
* RawMongo models;
* Redis state;
* distributed rooms;
* cluster fanout;
* presence;
* offline-safe operations;
* multi-tab deduplication;
* uploads through RawNode FS;
* full-page SSR;
* SDSPA navigation;
* metrics;
* health;
* diagnostics;
* graceful shutdown.

# 67. Testing

Use `node:test`, current RawNode Test utilities, and first-party browser harnesses only.

Do not install DOM or browser test dependencies.

## Component-tree tests

Test:

1. root mount;
2. child mount;
3. grandchild mount;
4. stable IDs;
5. stable keys;
6. duplicate key rejection;
7. conditional child;
8. repeated children;
9. child movement;
10. child replacement;
11. child disposal;
12. parent rerender preserving child;
13. child update not rerendering parent;
14. tree-depth limit;
15. child-count limit;
16. tree-node limit.

## Prop tests

Test:

1. required props;
2. defaults;
3. types;
4. coercion;
5. custom validation;
6. byte limits;
7. sensitive props;
8. immutable props;
9. prop updates;
10. stale prop revision;
11. modelable prop;
12. unsafe path rejection.

## Communication tests

Test:

1. parent-to-child event;
2. child-to-parent event;
3. ancestor bubbling;
4. propagation stop;
5. target by instance;
6. target by type;
7. unrelated component;
8. page event;
9. room event;
10. tenant event;
11. unauthorized event;
12. invalid schema;
13. oversized payload;
14. removed target;
15. duplicate delivery.

## Model-binding tests

Test:

1. model resolution;
2. model not found;
3. authorization;
4. field allowlist;
5. hidden fields;
6. validation;
7. dirty tracking;
8. save;
9. delete;
10. stale version;
11. transaction failure;
12. domain event;
13. collection pagination;
14. relation bounds;
15. tenant isolation.

## Directive tests

Test:

1. registration;
2. duplicate registration;
3. parsing;
4. modifiers;
5. mount;
6. update;
7. unmount;
8. listener cleanup;
9. observer cleanup;
10. timer cleanup;
11. patch remount;
12. production freeze;
13. invalid directive;
14. unsafe arguments.

## Browser tests

Test:

1. one physical socket;
2. nested graph discovery;
3. targeted patch;
4. parent patch preserving child;
5. child removal;
6. focus preservation;
7. selection preservation;
8. forms;
9. validation errors;
10. browser events;
11. client commands;
12. batching;
13. streams;
14. optimistic rollback;
15. offline replay;
16. multi-tab claims;
17. uploads;
18. SDSPA navigation;
19. repeated navigation;
20. complete teardown.

## Cluster tests

Test:

1. multi-node broadcast;
2. duplicate cluster packet;
3. reordered packet;
4. stale state writer;
5. fencing;
6. Redis disconnect;
7. Redis reconnect;
8. presence expiry;
9. node shutdown;
10. bounded deduplication;
11. durable replay where enabled.

# 68. Security and Fuzzing

Create deterministic fuzz tests for:

* component tree manifests;
* prop payloads;
* component events;
* action packets;
* snapshots;
* nested sync paths;
* model references;
* directive attributes;
* room names;
* browser commands;
* upload metadata;
* cluster envelopes.

Properties:

* malformed input always settles;
* unsafe methods never execute;
* stale revisions never overwrite new state;
* duplicate operation IDs execute once;
* child state never crosses component boundaries;
* tenant data never crosses tenants;
* cleanup is idempotent;
* diagnostics never expose secrets;
* reconnect never duplicates listeners.

# 69. Browser Validation

Create a zero-dependency real-browser acceptance harness.

Where a Chromium-compatible browser is installed, use the Chrome DevTools Protocol through primitive Node.js and RawNode WebSocket facilities.

Do not install Playwright or Puppeteer.

Validate:

* nested mount;
* keyed children;
* child updates;
* parent updates;
* focus;
* text selection;
* forms;
* validation;
* uploads;
* offline;
* reconnect;
* multi-tab;
* SDSPA;
* accessibility;
* mobile;
* memory after repeated navigation.

Clearly label tests that were not actually executed.

# 70. Benchmarks

Create reproducible benchmarks for:

* root component render;
* 100 child components;
* 1,000 child components;
* nested depth;
* prop update;
* child action;
* parent action;
* unrelated component event;
* form validation;
* model load;
* model save;
* request batching;
* stream append;
* DOM patch;
* reconnect and resume;
* room broadcast;
* cluster fanout;
* memory per component;
* memory per component tree.

Record:

* Node version;
* browser version;
* operating system;
* hardware;
* payload size;
* component count;
* concurrency;
* p50;
* p95;
* p99;
* throughput;
* CPU;
* memory;
* event-loop delay;
* client patch time.

Do not make comparison claims without equivalent workloads.

# 71. Phased Delivery

## Phase 0 — Canonicalization and Baseline

* identify canonical server and browser paths;
* public API manifest;
* compatibility manifest;
* duplicate transport audit;
* duplicate navigation audit;
* baseline tests;
* baseline benchmarks.

## Phase 1 — Component Tree and Props

* server tree registry;
* child identity;
* stable keys;
* nested rendering;
* prop contracts;
* targeted child patches;
* tree protocol.

## Phase 2 — Component Communication and Lifecycle

* parent-child events;
* unrelated component events;
* event schemas;
* lifecycle hooks;
* error boundaries;
* observability.

## Phase 3 — Models, Forms, and Validation

* model references;
* RawMongo binding;
* collections;
* modelable children;
* form system;
* Validator integration;
* unit of work.

## Phase 4 — Directives and Browser Runtime

* directive registry;
* custom directives;
* DOM ownership;
* patching;
* local Reactive state;
* browser commands;
* transitions.

## Phase 5 — Files, Uploads, Offline, and Resume

* RawNode FS integration;
* multipart/direct uploads;
* offline policy;
* multi-tab coordination;
* reconnect;
* resume.

## Phase 6 — Enterprise Distribution and DX

* Redis state;
* cluster;
* presence;
* security hardening;
* metrics;
* diagnostics;
* DevTools;
* CLI;
* types;
* documentation;
* benchmarks.

Do not return incomplete fragments from every phase.

When the whole system cannot be completed in one response, fully complete the earliest unfinished phase and define exact interfaces for subsequent phases.

# 72. Required Implementation Process

Follow this order:

1. audit the source;
2. identify canonical implementations;
3. produce the capability and gap matrix;
4. write architecture decision records;
5. show the complete proposed directory tree;
6. define public contracts;
7. implement one complete vertical phase;
8. provide complete tests;
9. provide complete examples;
10. run or describe exact validation;
11. provide migration notes;
12. provide the acceptance checklist.

Do not begin with code.

# 73. Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical Runtime Map**
2. **Current Public and Compatibility Contract**
3. **Current Capability and Gap Matrix**
4. **Competitive Capability Matrix**
5. **Architecture Decision Records**
6. **Complete Proposed Directory Structure**
7. **Component Tree and Identity Architecture**
8. **Nested Rendering and DOM Boundaries**
9. **Props, Slots, and Modelable Contracts**
10. **Parent-Child and Cross-Component Communication**
11. **Component Lifecycle and Error Boundaries**
12. **State, Snapshots, Persistence, and Scopes**
13. **Backend Model and Collection Binding**
14. **Forms and Validator Integration**
15. **Directive and Custom Directive Architecture**
16. **Images, Files, and Uploads**
17. **Protocol, Delivery States, and Scheduling**
18. **Canonical RawSocketClient Transport**
19. **Browser Control Plane and DOM Patching**
20. **RawNode Reactive Integration**
21. **Full-Page Live and SDSPA Integration**
22. **Reconnect, Resume, Offline, and Multi-Tab**
23. **Rooms, Presence, Broadcasts, and Cluster**
24. **Security, Auth, Access, Session, and Tenancy**
25. **Events, Metrics, Health, Audit, and DevTools**
26. **Configuration, Service Provider, CLI, and Types**
27. **Complete Implementation**
28. **Complete Unit, Integration, Security, and Browser Tests**
29. **Complete Demonstration Applications**
30. **Benchmarks and Competitive Validation**
31. **Migration and Backward Compatibility**
32. **Run and Verification Procedure**
33. **Final Acceptance Checklist**

# 74. Mandatory Code-Change Protocol

For every modification to an existing file, use exactly:

**File**: `path/to/file.js`

**Anchor**: Locate this exact line or block:

```js
// exact existing source copied from the latest uploaded file
```

**Action**: Replace it with:

or:

**Action**: Insert before it:

or:

**Action**: Insert after it:

**Payload**:

```js
// complete production-ready implementation
```

For every new file, use exactly:

**File**: `path/to/new/file.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
// complete production-ready implementation
```

Never use line numbers.

Never use approximate anchors.

Never use anchors from older uploaded files.

Never use placeholders such as:

```js
// existing code
// omitted
// implementation here
// TODO
```

Every payload must be complete.

# 75. Overlay Deliverable

When practical, produce an additive upgrade package:

```text
rawnode-live-complete-platform/
├── src/
├── resources/
├── config/
├── database/
├── types/
├── tests/
├── examples/
├── benchmarks/
├── tools/
├── docs/
├── install.mjs
├── rollback.mjs
├── MANIFEST.json
└── README.md
```

The installer must support:

```bash
node install.mjs --root=/path/to/rawnode
node install.mjs --root=/path/to/rawnode --apply

node rollback.mjs --root=/path/to/rawnode
node rollback.mjs --root=/path/to/rawnode --apply
```

Requirements:

* dry-run by default;
* backups;
* SHA-256 manifest;
* conflict detection;
* no overwrite without `--apply`;
* syntax verification;
* import verification;
* package-export verification;
* import-map verification;
* type verification;
* tests;
* rollback;
* zero external dependencies.

# 76. Final Acceptance Criteria

The upgrade is complete only when:

1. existing Live components still work;
2. existing component keys still resolve;
3. existing actions still work;
4. existing signed snapshots remain readable;
5. existing state persistence remains compatible;
6. existing broadcasting remains compatible;
7. existing full-page Live remains compatible;
8. existing SDSPA integration remains compatible;
9. root components work;
10. nested components work;
11. deeply nested components work within configured bounds;
12. repeated children require stable keys;
13. child identities survive parent rerenders;
14. unchanged child state survives parent rerenders;
15. child updates can target only the child;
16. removed children dispose exactly once;
17. duplicate child mounts do not occur;
18. parent-to-child prop updates work;
19. required props are validated;
20. default props work;
21. invalid props fail safely;
22. sensitive props are not exposed;
23. props are one-way by default;
24. explicit modelable props work;
25. parent-to-child events work;
26. child-to-parent events work;
27. unrelated component events work;
28. events are schema-validated;
29. event payloads are bounded;
30. unauthorized events fail closed;
31. arbitrary component methods cannot execute;
32. component lifecycle ordering is deterministic;
33. error boundaries isolate failing children;
34. model references resolve server-side;
35. full model instances are not serialized;
36. model fields use allowlists;
37. model authorization is enforced;
38. stale model writes are rejected;
39. collection binding is cursor-based and bounded;
40. forms support nested fields;
41. validation is server-authoritative;
42. error bags reconcile correctly;
43. custom directives can register;
44. directives clean up listeners and observers;
45. directive registries freeze in production;
46. no `eval` is used;
47. image previews revoke object URLs;
48. file uploads stream outside ordinary action packets;
49. uploads support progress and cancellation;
50. one browser WebSocket is used by default;
51. RawSocketClient owns reconnect and acknowledgements;
52. shared transport ownership is reference-counted;
53. per-component action ordering works;
54. bounded global concurrency works;
55. request batching is safe;
56. isolated actions work;
57. streaming collections are bounded;
58. local Reactive state works;
59. local state cannot replace protected server state;
60. focused inputs survive patches;
61. text selection survives patches where logically possible;
62. nested component boundaries survive patches;
63. Editor-owned regions are not morphed;
64. SDSPA remains the page-navigation owner;
65. reconnect restores authorized state;
66. resume reconciles pending operations;
67. offline replay uses original operation IDs;
68. unsafe actions are not queued offline;
69. multi-tab duplicate submission is prevented;
70. rooms are authorized;
71. tenant identity is server-derived;
72. presence expires stale members;
73. Redis state works when enabled;
74. single-node mode works without Redis;
75. cluster duplicates are suppressed;
76. stale distributed writers are rejected;
77. snapshot keys can rotate;
78. cross-component snapshot substitution fails;
79. cross-tenant snapshot substitution fails;
80. prototype-pollution attempts fail;
81. payload and tree limits are enforced;
82. internal routes are protected or disabled in production;
83. metrics avoid high-cardinality labels;
84. diagnostics redact sensitive values;
85. finite Live commands start no transports;
86. finite Live commands start no background cluster loops;
87. shutdown is idempotent;
88. all timers are cleaned up;
89. all observers are cleaned up;
90. all browser listeners are cleaned up;
91. all pending acknowledgements settle or cancel;
92. all shared transport owners release correctly;
93. all Redis subscriptions close;
94. no `MaxListenersExceededWarning` occurs;
95. type declarations match runtime APIs;
96. all tests pass;
97. browser validation status is reported honestly;
98. benchmarks are reproducible;
99. no external dependency is introduced;
100. no current working functionality is silently removed.

The completed system should establish **RawNode Live as a full application platform**, not merely a server-rendered component utility:

```text
nested
composable
model-aware
form-capable
upload-capable
locally reactive
server-authoritative
reconnect-safe
offline-aware
multi-tab-safe
multi-node-ready
secure
observable
build-free
zero-dependency
production-grade
enterprise-grade
```
