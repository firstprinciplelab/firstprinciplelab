
You are the Lead Architect and Principal Maintainer of **RawNode View**, **RawNode Reactive**, and the RawNode browser runtime.

Using the **latest uploaded source code as the sole implementation authority**, audit, design, and implement the next major generation of RawNode View as a complete **Universal View Platform**.

The objective is to preserve RawNode View as the canonical server-side rendering and template engine while giving `.rnv` views first-class, capability-scoped browser behavior through:

* SSR;
* browser hydration;
* fine-grained reactivity;
* local state;
* persisted state;
* cross-tab coordination;
* resources and data fetching;
* client caching;
* offline behavior;
* browser Models and Stores;
* realtime communication;
* DOM ownership;
* page lifecycle integration;
* Live component integration;
* SDSPA integration;
* Editor integration;
* production asset manifests;
* observability;
* testing;
* enterprise security.

The result should allow developers to author a server-rendered `.rnv` view once and selectively enhance it in the browser without changing RawNode View into a client-only framework and without creating another frontend runtime.

The final architecture should be called **RawNode Universal View** unless source inspection reveals a better existing canonical name.

# 1. Authoritative Source Files

Inspect the complete latest versions of all relevant sources before proposing or implementing changes, especially:

* `rawnode-src-view-full-code(20260806-050623).txt`
* `resources-assets-js-reactive-full-code(8).txt`
* `rawnode-src-live-full-code(20260806-050646).txt`
* `rawnode-resources-assets-js-live-full-code(20260806-050740).txt`
* `view(2).js`
* `importmap(20260806-050819).js`
* `reactivity(3).js`
* `resource.js`
* `cache-observer(1).js`
* `cache(5).js`
* `dom(2).js`
* `domx(3).js`
* `helpers(4).js`
* `html(3).js`
* `raw-socket-client.js`
* `Store(2).js`
* `Model(2).js`
* `Engine(3).js`
* `mvc(1).js`
* the current `ViewServiceProvider`
* the current `LiveServiceProvider`
* the current `SdspaServiceProvider`
* the current `WebSocketServiceProvider`
* the current `EditorServiceProvider`
* `config/view.js`
* `config/importmap.js`
* `config/live.js`
* `config/sdspa.js`
* the framework `package.json`
* all current View commands
* all current import-map commands
* all current View manifests
* all current View and Reactive tests
* all current View types and browser types
* all existing `.rnv` layouts and components
* all browser entrypoints under `resources/assets/js/`
* all current Frontend Studio sources where they inspect assets, import maps, hydration, or SDSPA lifecycle

When duplicate, copied, legacy, or similarly named files exist, determine the active implementation through:

1. package imports;
2. package exports;
3. server aliases;
4. browser import-map aliases;
5. provider imports;
6. service bindings;
7. asset publication;
8. layout script references;
9. route registration;
10. tests;
11. actual application boot paths.

Do not modify an inactive source copy.

Do not combine APIs from multiple generations without an explicit compatibility adapter.

# 2. Architectural Correction

Do not interpret “give RawNode View browser access” as allowing Node-side templates to call:

```js
window
document
localStorage
sessionStorage
indexedDB
BroadcastChannel
navigator
history
WebSocket
```

during server rendering.

Instead, implement a split-runtime architecture:

```text
RawNode View Compiler
    compiles one .rnv source
        ↓
    SSR artifact for Node
        +
    DOM/hydration artifact for the browser
        +
    universal view manifest
        +
    serialized public state
        +
    authorized browser capabilities
        +
    optional island/client companion modules
```

The server remains responsible for:

* template resolution;
* layouts;
* components;
* slots;
* sections;
* stacks;
* Markdown;
* escaping;
* TrustedHtml;
* security policy;
* initial data;
* authoritative authentication and authorization;
* manifest generation;
* import maps;
* CSP;
* asset identity;
* SSR;
* precompilation.

The browser remains responsible for:

* DOM interaction;
* signals and effects;
* local UI state;
* persisted browser state;
* resources;
* client cache;
* browser Models and Stores;
* cross-tab coordination;
* offline queues;
* realtime connection use;
* browser events;
* lifecycle cleanup.

# 3. Existing Contracts That Must Be Preserved

Preserve all current working behavior, including:

* ordinary `.rnv` rendering;
* `RawView.render()`;
* `RawView.renderDocs()`;
* `RawView.docs()`;
* `RawView.clientModule()`;
* `RawView.iterate()`;
* `RawView.stream()`;
* layouts;
* includes;
* components;
* slots;
* sections;
* stacks;
* once blocks;
* Markdown;
* TrustedHtml;
* safe attribute bags;
* current helpers;
* current directives;
* current custom directives;
* current View resolver;
* namespaces;
* tenants;
* themes;
* locales;
* cache identities;
* manifests;
* manifest verification;
* import maps;
* import-map preloads;
* current View profiles;
* execution budgets;
* render deadlines;
* current `@island` syntax;
* current DOM-target compiler;
* current hydration markers;
* current browser globals retained for compatibility;
* current View commands;
* current import-map commands;
* current Foundation bindings.

Existing views with no client behavior must continue to produce the same server-rendered HTML and must not require a browser runtime.

Existing applications with:

```js
hydrate: false
```

must remain completely server-rendered.

Existing applications with:

```js
hydrate: true
```

must remain compatible.

# 4. Non-Negotiable Constraints

The upgraded platform must remain:

* zero external dependencies;
* modern ESM;
* build-free for ordinary development;
* precompilable for production;
* server-first;
* progressively enhanced;
* non-event-loop-blocking;
* bounded;
* cancellation-aware;
* CSP-compatible;
* TrustedHtml-aware;
* tenant-safe;
* multi-tab-safe;
* SDSPA-compatible;
* Live-compatible;
* Editor-aware;
* observable;
* testable;
* backward compatible.

Do not add:

* React;
* Vue;
* Svelte;
* Solid;
* Alpine;
* Lit;
* Astro;
* Qwik;
* morphdom;
* Redux;
* Zustand;
* Pinia;
* RxJS;
* Socket.IO;
* a third-party browser cache;
* a third-party persistence library;
* a third-party router;
* a third-party hydration library.

Do not create:

* another signal implementation;
* another browser cache engine;
* another Store;
* another browser Model;
* another DOM morph engine;
* another directive engine;
* another WebSocket connection;
* another reconnect loop;
* another page router;
* another Live component registry;
* another SDSPA runtime.

# 5. Product Definition

RawNode Universal View should contain the following explicit layers:

```text
RawNode View Server
    view resolution
    RNV compilation
    Markdown compilation
    layouts
    components
    helpers
    security
    SSR
    streaming contract
    cache
    manifests
    import maps

RawNode View Universal Compiler
    SSR target
    DOM target
    hydration target
    dependency extraction
    capability extraction
    island extraction
    client-module extraction
    state schema
    resource schema
    integrity metadata

RawNode View Browser Runtime
    hydration
    binding ownership
    effect ownership
    island registry
    client companions
    lifecycle
    capability registry
    diagnostics
    cleanup

RawNode Reactive Integration
    signals
    computed values
    effects
    batching
    resources
    cache
    persistence
    browser Stores
    browser Models
    directives
    HTML runtime
    DomX
    DOM morphing

RawNode Platform Integration
    SDSPA navigation
    Live components
    RawSocketClient
    Editor
    Auth
    Access
    Session
    Events
    Cache
    HTTP
    Frontend Studio
```

# 6. Source Audit

Before writing code, audit and document the canonical implementation of:

1. View SSR compilation;
2. View DOM compilation;
3. hydration-marker generation;
4. hydration-marker scanning;
5. hydration effect creation;
6. hydration effect disposal;
7. `clientModule()`;
8. client-module delivery;
9. manifest-v2 generation;
10. manifest integrity verification;
11. DOM artifact loading;
12. `@island`;
13. island metadata collection;
14. island browser discovery;
15. island module resolution;
16. island hydration modes;
17. island mount-result ownership;
18. island unmount behavior;
19. Reactive directive compilation;
20. Reactive component discovery;
21. import-map aliases;
22. browser boot order;
23. View cache;
24. browser data cache;
25. resource dehydration and rehydration;
26. persisted Store behavior;
27. browser Model behavior;
28. RawSocketClient ownership;
29. Live browser ownership;
30. SDSPA ownership;
31. Editor DOM ownership;
32. Frontend Studio diagnostics.

For every subsystem classify it as:

* canonical;
* compatibility-only;
* duplicated;
* incomplete;
* unsafe;
* missing lifecycle ownership;
* missing security validation;
* production-ready.

# 7. Mandatory Environment Matrix

Do not assume that a module is universal merely because it references `globalThis`.

Create a verified environment matrix:

| Module          | Node SSR | Browser | Web Worker | Service Worker | DOM required | Persistence required |
| --------------- | -------: | ------: | ---------: | -------------: | -----------: | -------------------: |
| reactivity      |          |         |            |                |              |                      |
| helpers         |          |         |            |                |              |                      |
| resource        |          |         |            |                |              |                      |
| create-cache    |          |         |            |                |              |                      |
| cache           |          |         |            |                |              |                      |
| cache-observer  |          |         |            |                |              |                      |
| dom             |          |         |            |                |              |                      |
| domx            |          |         |            |                |              |                      |
| html            |          |         |            |                |              |                      |
| Store           |          |         |            |                |              |                      |
| Model           |          |         |            |                |              |                      |
| MVC             |          |         |            |                |              |                      |
| RawSocketClient |          |         |            |                |              |                      |

For each module verify:

* whether it imports successfully;
* whether it initializes successfully;
* whether it creates timers;
* whether it registers global listeners;
* whether it requires `document`;
* whether it requires `window`;
* whether it requires IndexedDB;
* whether it requires local storage;
* whether it requires BroadcastChannel;
* whether cleanup exists.

Classify modules as:

```text
universal
server-only
browser-only
worker-safe
browser-with-server-safe-import
compatibility-only
```

# 8. Universal Compilation Contract

One `.rnv` source should be capable of producing:

```text
SSR artifact
DOM hydration artifact
browser dependency manifest
island manifest
state manifest
resource manifest
capability manifest
asset manifest
integrity metadata
```

The compiler must not embed arbitrary executable server state into the browser.

Create an explicit compilation result equivalent to:

```js
{
  schemaVersion,
  viewName,
  buildId,
  contentHash,

  ssr: {
    artifact,
    hash,
    bytes,
  },

  browser: {
    artifact,
    hash,
    bytes,
    imports,
    bindings,
    islands,
    companions,
    resources,
    capabilities,
  },

  dependencies,
  security,
  hydration,
}
```

This shape is illustrative.

Derive the final contract from the existing manifest-v2 architecture.

# 9. Manifest Evolution

Extend the current View manifest rather than introducing an unrelated frontend manifest.

The universal manifest should include:

* view identity;
* source hash;
* compiler version;
* compiler ABI;
* directives version;
* View profile;
* security identity;
* configuration identity;
* build ID;
* SSR artifact;
* DOM artifact;
* imported browser specifiers;
* component dependencies;
* layout dependencies;
* island dependencies;
* browser companion dependencies;
* resources;
* state schemas;
* cache namespaces;
* integrity hashes;
* byte sizes;
* hydration strategy;
* browser capability requirements.

Production requirements:

* manifest required;
* integrity verified;
* artifact byte length verified;
* root enforcement;
* no lazy filesystem compilation unless explicitly allowed;
* no arbitrary client-module path;
* no stale build mixing;
* atomic manifest publication;
* rollback to a prior valid generation.

# 10. Server and Browser Alias Separation

Document the difference between:

```text
server package alias #view
browser import-map alias #view
```

Do the same for:

```text
#reactive
#reactivity
#mvc
#cache
#resource
#ws-client
#live
#sdspa
```

Create separate import matrices:

## Server imports

```js
import {
  RawView,
  ViewManifest,
} from '#view';
```

## Browser imports

```js
import {
  signal,
  computed,
  effect,
} from '#reactivity';
```

Do not allow documentation to mix server and browser aliases without identifying the runtime.

# 11. View Browser Runtime

Create one canonical browser runtime owned by RawNode View.

It should coordinate:

* DOM binding hydration;
* island discovery;
* companion discovery;
* Reactive integration;
* effect ownership;
* listener ownership;
* observer ownership;
* timer ownership;
* resource ownership;
* cache ownership;
* Store ownership;
* Model ownership;
* diagnostics;
* page lifecycle;
* shutdown.

It must not replace RawNode Reactive.

It should adapt RawNode Reactive to View-generated metadata.

A possible runtime API is:

```js
const runtime = await bootUniversalView({
  root: document,
});

await runtime.hydrate(root, descriptor);

runtime.snapshot();

await runtime.dispose();
```

The exact API must follow existing RawNode conventions.

Boot and disposal must be idempotent.

# 12. Hydration Ownership

The current hydration runtime creates Reactive effects for View bindings.

The upgraded runtime must explicitly own every effect.

Hydration must return a disposable scope containing:

* text-binding effects;
* HTML-binding effects;
* directive effects;
* event listeners;
* mutation observers;
* intersection observers;
* resize observers;
* timers;
* resources;
* cache subscriptions;
* cross-tab subscriptions;
* socket subscriptions;
* child island scopes.

A hydration result should expose behavior equivalent to:

```js
{
  update(nextContext),
  pause(),
  resume(),
  dispose(),
  snapshot(),
}
```

Do not create effects that cannot be disposed.

Do not leave stale effects active after:

* SDSPA navigation;
* Live patch replacement;
* region replacement;
* layout replacement;
* component removal;
* explicit unmount;
* browser page restoration.

# 13. Hydration Strategies

Support explicit strategies:

```text
none
load
idle
visible
interaction
media
manual
client-only
server-only
```

Preserve current:

```text
load
idle
visible
interaction
never
```

through compatibility mapping.

For every strategy define:

* SSR behavior;
* browser scheduling;
* cancellation;
* timeout;
* fallback;
* accessibility;
* SEO;
* cleanup;
* diagnostics.

# 14. Islands

Preserve `@island` as the canonical partial-hydration primitive.

Do not add a competing island system.

Evaluate whether syntax such as:

```rnv
@island({
  name: 'catalog-filter',
  module: '#views/catalog-filter',
  hydrate: 'visible',

  props: {
    categoryId,
    initialQuery,
  },

  capabilities: [
    'reactivity',
    'resource',
    'cache',
    'persistence',
  ],
})
    <form>
        ...
    </form>
@endisland
```

fits the existing compiler.

This is illustrative.

The final island descriptor must support only implemented and validated fields.

Requirements:

* stable island ID;
* stable module identity;
* explicit props;
* public-state allowlist;
* hydration strategy;
* capability allowlist;
* dependency list;
* maximum prop bytes;
* maximum nesting depth;
* maximum island count;
* lifecycle owner;
* mount timeout;
* unmount timeout;
* error boundary;
* integrity identity.

# 15. Island Module Security

The current browser island runtime must not dynamically import arbitrary names from untrusted DOM attributes in production.

Production island resolution must use:

* the View manifest;
* the import map;
* a frozen registry;
* trusted module specifiers;
* allowed URL prefixes;
* same-origin policy;
* integrity metadata.

Development may support controlled fallback resolution.

Strict mode must reject:

* unknown island;
* unknown module;
* unregistered import-map alias;
* path traversal;
* cross-origin module;
* malformed props;
* duplicate island ID;
* incompatible build ID.

# 16. Browser Companion Modules

Introduce one optional canonical browser companion concept for page- or component-level behavior.

A companion should be an ESM module with a lifecycle equivalent to:

```js
export async function mount(context) {
  return {
    update(nextContext) {},
    pause() {},
    resume() {},
    async unmount(reason) {},
  };
}
```

The exact API must be derived from current RawNode lifecycle conventions.

The context may include:

```js
{
  root,
  props,
  state,
  services,
  capabilities,
  signal,
  view,
  buildId,
  tenant,
  locale,
}
```

Do not expose server-only services to browser companions.

Do not serialize the application container.

# 17. Optional Directive Sugar

Evaluate optional authoring sugar such as:

```text
@client
@reactive
@resource
@persist
@realtime
```

Do not implement all of them automatically.

Any new directive must compile into the canonical:

* island descriptor;
* client companion descriptor;
* resource descriptor;
* state descriptor;
* realtime descriptor.

A new directive must not create a parallel runtime.

Prefer preserving browser-native Reactive attributes such as verified `r-*` directives inside `.rnv` views.

# 18. Reactive Directives in RNV

Audit all current Reactive directives and determine which can safely appear in server-rendered `.rnv` markup.

Document and test directives for:

* events;
* binding;
* model binding;
* conditionals;
* loops;
* refs;
* classes;
* styles;
* transitions;
* visibility;
* animations;
* resources;
* loading;
* errors;
* offline status.

Requirements:

* no `eval`;
* no arbitrary function lookup;
* no prototype keys;
* bounded expressions;
* deterministic listener cleanup;
* no duplicate listener after hydration;
* no duplicate listener after morphing;
* no duplicate listener after SDSPA navigation;
* production registry freeze.

# 19. Universal State Model

Define distinct state classes:

```text
server-authoritative state
public hydration state
browser-local state
browser-persisted state
browser-session state
cross-tab state
cached resource state
optimistic state
realtime state
derived state
private server state
```

For every class define:

* owner;
* serializer;
* persistence;
* lifetime;
* trust level;
* mutation path;
* conflict behavior;
* cleanup;
* tenant scope;
* tab scope;
* security rules.

Do not combine them into one ambiguous “state” object.

# 20. Public State Serialization

Only explicitly public values may be sent to the browser.

Create a safe state serializer with:

* blocked prototype keys;
* maximum depth;
* maximum key count;
* maximum array size;
* maximum string bytes;
* maximum total bytes;
* circular-reference rejection;
* function rejection;
* symbol rejection;
* accessor policy;
* class-instance policy;
* Date policy;
* BigInt policy;
* BSON-type policy;
* error redaction;
* safe `</script>` handling;
* U+2028/U+2029 handling.

Never serialize:

* secrets;
* authorization decisions;
* CSRF secrets;
* session IDs;
* JWTs;
* database clients;
* repositories;
* service containers;
* request objects;
* response objects;
* filesystem handles;
* functions;
* private component fields.

# 21. Hydration Mismatch Detection

Implement hydration mismatch detection.

Detect:

* missing binding markers;
* duplicated binding markers;
* unexpected text;
* incompatible artifact build;
* incompatible compiler ABI;
* incompatible directive version;
* incompatible state schema;
* missing island root;
* duplicate island root;
* stale page descriptor.

Profiles should support behavior such as:

```text
compat
    warn and attempt recovery

enterprise
    report and replace affected region

production
    fail the island and show fallback

strict
    reject hydration and require deliberate recovery
```

Do not silently corrupt browser state.

# 22. Server-Side Reactive Scope

Allow environment-safe Reactive primitives during server rendering only through an owned, request-scoped reactive scope.

Use cases may include:

* computed render values;
* deterministic derived props;
* resource preparation;
* SSR state construction;
* cache-independent derivation.

Requirements:

* one scope per render;
* no long-lived server effect;
* no browser listener;
* no browser persistence;
* no cross-request signal reuse;
* no timer leak;
* disposal immediately after rendering;
* deterministic output;
* request cancellation;
* execution budgets.

Do not turn server rendering into a long-lived reactive application process.

# 23. Resources

Integrate the existing Reactive `resource()` API without duplicating it.

Create an explicit universal resource lifecycle:

```text
server load
    ↓
SSR render
    ↓
resource snapshot
    ↓
safe dehydration
    ↓
browser rehydration
    ↓
optional stale-while-revalidate
    ↓
focus/reconnect refresh
```

The current best-effort resource dehydration behavior must not be presented as a production contract until resource/cache ownership is explicit.

A production resource descriptor should define:

* stable key;
* server loader;
* browser loader;
* initial data;
* TTL;
* SWR policy;
* dedupe window;
* retry policy;
* cancellation;
* maximum bytes;
* cache namespace;
* persistence policy;
* tenant scope;
* authentication behavior;
* redaction;
* error policy.

# 24. Server Data Loaders

Provide trusted server loaders for initial SSR.

A server loader may access:

* RawMongo;
* Cache;
* Auth;
* Access;
* Session;
* configuration;
* application services.

Its output must pass through the public-state serializer before entering the browser.

Do not allow a browser module path or DOM attribute to select an arbitrary server loader.

# 25. Browser Data Loaders

Browser resource loaders may use:

* RawFetch;
* ordinary Fetch;
* Live actions;
* RawSocketClient;
* SSE where implemented.

Requirements:

* AbortSignal;
* timeout;
* bounded response size;
* content-type validation;
* same-origin policy;
* credentials policy;
* structured errors;
* stale-response rejection;
* no secret persistence;
* no blind retries for non-idempotent operations.

# 26. Cache Boundaries

Keep these caches distinct:

```text
RawNode View artifact cache
    SSR and DOM compilation artifacts

RawNode View manifest cache
    verified build metadata

RawNode server application cache
    server data

RawNode Reactive browser cache
    client resources

Browser persistence
    IndexedDB/localStorage-backed data

Offline operation queue
    pending browser operations
```

Do not make View’s template cache responsible for browser data.

Do not make browser cache authoritative for server data.

# 27. Browser Cache

Reuse `createCache()` and the current Reactive cache surface.

Support:

* TTL;
* LRU;
* maximum items;
* maximum bytes;
* stale-while-revalidate;
* in-flight deduplication;
* namespaces;
* tags where supported;
* optimistic updates;
* persistence;
* cross-tab invalidation;
* explicit invalidation;
* serialization;
* rehydration;
* disposal.

Every universal view or island must use a scoped cache namespace.

Do not allow unrelated views to collide accidentally.

# 28. Browser Persistence

Support explicit persistence drivers:

```text
memory
sessionStorage
localStorage
IndexedDB
```

Use only drivers present in the current source.

For each field, allow a policy equivalent to:

```js
{
  persist: true,
  driver: 'idb',
  scope: 'user',
  version: 2,
  ttlMs: 86_400_000,
}
```

This is illustrative.

Requirements:

* schema version;
* migration;
* maximum bytes;
* TTL;
* tenant scope;
* user scope;
* tab scope;
* logout cleanup;
* revocation cleanup;
* storage-error handling;
* quota handling;
* invalid data recovery;
* no secret persistence.

# 29. Cross-Tab Coordination

Reuse existing BroadcastChannel and storage-event mechanisms.

Support:

* cache invalidation;
* persisted-state updates;
* logout;
* tenant change;
* locale change;
* theme change;
* operation claims;
* connection ownership where justified.

Treat cross-tab messages as untrusted browser input.

Validate:

* message schema;
* namespace;
* build ID;
* tenant scope;
* maximum bytes;
* age;
* duplicate identity.

Close every BroadcastChannel and storage listener during disposal.

# 30. Offline Behavior

Integrate the current offline queue rather than creating another queue.

Every operation must declare an offline policy:

```text
never queue
queue if idempotent
latest value wins
append safely
requires user confirmation
```

Bound the queue by:

* number of operations;
* total bytes;
* operation age;
* per-view items;
* per-resource items;
* per-model items.

Do not queue irreversible actions automatically.

Preserve original idempotency keys during replay.

# 31. Browser Store

Reuse the current Reactive `Store`.

Document and support:

* local state;
* UI state;
* cache integration;
* persistence;
* Live-synced cache;
* parameters;
* actions;
* subscriptions;
* cleanup;
* profiles;
* error behavior.

Do not create `ViewStore`.

A View may declare or consume a Reactive Store, but RawNode Reactive remains the Store owner.

# 32. Browser Model

Reuse the current Reactive `Model`.

Clearly distinguish:

```text
RawNode Reactive Model
    browser HTTP/data model

RawMongo Model
    server database ORM model
```

Do not serialize RawMongo model instances into the browser.

Define explicit DTO and endpoint contracts.

Support:

* fetch;
* create;
* save;
* delete;
* validation;
* dirty state;
* optimistic concurrency;
* ETags or version fields;
* cancellation;
* retry policy;
* offline policy;
* error mapping;
* tenant scope.

# 33. Universal Model Contract

Evaluate an optional shared schema contract that can generate:

* server validation;
* public DTO shape;
* browser Model fields;
* browser validation hints;
* serialization rules.

The server remains authoritative.

Browser validation is UX assistance only.

Do not expose hidden, guarded, private, or authorization-dependent fields.

# 34. MVC Integration

Reuse the SSR-safe browser MVC entrypoint.

Support examples where `.rnv` views work with:

* browser Controller;
* browser Model;
* browser Store;
* browser Router only where SDSPA is not the owner;
* server controller;
* server model;
* server service.

Do not allow the browser MVC Router to compete with RawNode SDSPA.

When SDSPA is active:

```text
SDSPA owns broad page navigation.
Browser MVC may own local nested routing only when explicitly scoped.
```

# 35. Realtime

Use the canonical RawSocketClient.

RawNode Universal View must never create a second physical WebSocket when Live, Editor, or application realtime already uses one.

Implement:

```text
RawSocketClient
    physical connection owner

ViewRealtimeAdapter
    view/island event adapter

LiveClientTransport
    Live protocol adapter

EditorRealtimeClient
    Editor protocol adapter
```

The exact adapter names must follow current source conventions.

Support:

* shared connection;
* namespaces;
* acknowledgements;
* reconnect;
* heartbeat;
* offline queue;
* bounded pending acknowledgements;
* subscription ownership;
* room restoration;
* disposal;
* metrics.

# 36. Realtime View Components

Evaluate an optional `@realtime` authoring helper only as sugar over a normal island or client companion.

A realtime View enhancement should declare:

* namespace;
* events;
* payload schemas;
* acknowledgement requirements;
* room policy;
* reconnect behavior;
* maximum payload;
* ownership;
* cleanup.

Do not allow arbitrary event names from untrusted template data.

Do not trust browser events as authoritative server mutations.

# 37. RawNode Live Boundary

Use Live when state must be server-authoritative.

Use Reactive View behavior when state is safely local.

Document this distinction:

| Requirement                  | Preferred owner         |
| ---------------------------- | ----------------------- |
| Dropdown open state          | Reactive                |
| Selected local tab           | Reactive                |
| Cached search suggestions    | Reactive resource       |
| Persisted theme              | Reactive Store          |
| Server-authoritative counter | Live                    |
| Billing mutation             | Live or HTTP controller |
| Permission change            | Live or HTTP controller |
| Collaborative document state | Editor/Live             |
| Page navigation              | SDSPA                   |

View must not reimplement Live actions.

Live must not reimplement View compilation.

# 38. SDSPA Boundary

RawNode SDSPA owns:

* link interception;
* form navigation;
* page fetches;
* page assets;
* page modules;
* history;
* scroll;
* focus;
* page commit.

After an SDSPA commit, the View browser runtime should:

1. hydrate View bindings;
2. mount eligible islands;
3. mount client companions;
4. hydrate Reactive directives;
5. discover Live components;
6. preserve Editor-owned regions;
7. report readiness.

Before SDSPA removes a page, the View browser runtime should dispose all page-owned resources.

No manual refresh may be required.

# 39. Editor Boundary

The RawNode Editor owns its editing canvas.

Universal View hydration and morphing must not replace:

* an active editor root;
* selection state;
* composition state;
* pending operations;
* Editor shadow DOM.

Provide an explicit Editor ownership adapter.

# 40. DOM Ownership Contract

Define one owner per DOM region.

| DOM region                 | Owner                         |
| -------------------------- | ----------------------------- |
| Static View markup         | View                          |
| View hydrated binding      | View browser runtime          |
| Reactive island            | Reactive through View adapter |
| Live root                  | Live                          |
| Nested Live root           | Live child                    |
| SDSPA page outlet          | SDSPA                         |
| Persistent shell           | SDSPA/View                    |
| Editor canvas              | Editor                        |
| Custom element shadow root | Custom element                |
| Third-party widget         | Registered adapter            |

Support explicit markers for:

```text
ignore
permanent
client-owned
live-owned
editor-owned
replace-only
morph-safe
streamed
```

# 41. DOM Updates

Reuse the current RawNode DOM morph engine where morphing is needed.

Preserve:

* keyed identity;
* focused input;
* active input value;
* cursor;
* textarea selection;
* checkbox state;
* radio state;
* selected option;
* scroll;
* media state;
* custom elements;
* shadow roots;
* permanent regions;
* ignored regions;
* Live roots;
* Editor roots.

Do not use `innerHTML` for dynamic untrusted content.

Where the current hydration runtime replaces an HTML range, apply View security policy and Trusted Types-compatible behavior.

# 42. Browser Capability Registry

Create a capability registry rather than exposing unrestricted `window`.

Capabilities may include:

```text
reactivity
dom
domx
html
resource
cache
persistence
cross-tab
offline
fetch
realtime
clipboard
visibility
intersection
resize
history
navigation
worker
media
notifications
```

Only implement capabilities supported by current source or completed first-party adapters.

A capability descriptor must define:

* name;
* runtime environment;
* public API;
* permissions;
* dependencies;
* security policy;
* lifecycle;
* browser support;
* fallback;
* metrics.

Registries must freeze in production.

# 43. Browser Capability Access

A companion or island should receive only requested capabilities:

```js
export const capabilities = [
  'reactivity',
  'resource',
  'cache',
];

export async function mount({
  root,
  props,
  capabilities,
  signal,
}) {
  const {
    signal: createSignal,
    effect,
  } = capabilities.reactivity;

  // ...
}
```

This is illustrative.

Do not expose the full global object through `capabilities`.

# 44. Security

Perform a formal threat model covering:

* XSS;
* unsafe raw HTML;
* unsafe HTML range updates;
* unsafe URL protocols;
* arbitrary dynamic imports;
* import-map injection;
* malicious island names;
* malicious module names;
* malformed serialized props;
* prototype pollution;
* excessive hydration data;
* excessive island count;
* excessive binding count;
* hydration bombs;
* deep object graphs;
* persistent-state poisoning;
* cross-tab poisoning;
* cache poisoning;
* stale build artifacts;
* state leakage;
* tenant leakage;
* user leakage;
* CSP bypass;
* inline script injection;
* event-handler attributes;
* browser command injection;
* realtime event spoofing;
* offline queue replay.

Production must fail closed.

# 45. CSP and Trusted Types

Production behavior should support:

* nonces;
* no arbitrary inline scripts;
* no `eval`;
* no browser `new Function`;
* no dynamically generated JavaScript from template data;
* import-map allowlists;
* same-origin module policies;
* TrustedHtml;
* optional native Trusted Types policies;
* integrity hashes;
* `crossorigin`;
* `referrerpolicy`.

Server compilation may continue using existing trusted compiler internals where required, but browser execution must use precompiled ESM artifacts.

# 46. Import-Map Integration

Use the canonical View `ImportMapManager`.

Every browser dependency must resolve through:

* an exact import-map alias;
* a trusted prefix alias;
* or an approved same-origin URL.

The compiler or precompiler must verify:

* unresolved aliases;
* missing targets;
* dependency cycles;
* forbidden origins;
* prefix collisions;
* server/browser alias confusion;
* incompatible build IDs.

The import map must be rendered before the first dependent module.

# 47. Asset Lifecycle

Classify browser assets by lifetime:

```text
application
shell
layout
page
view
island
component
transient
```

Universal View must coordinate with SDSPA rather than owning page navigation.

A View-owned asset must have:

* stable identity;
* owner;
* dependencies;
* integrity;
* timeout;
* required/optional state;
* lifecycle;
* cleanup.

# 48. True Streaming

Audit the current `iterate()` and `stream()` behavior.

Do not call it true incremental SSR if it first renders the entire HTML string and then slices it into chunks.

Evaluate:

1. buffered chunk delivery;
2. compiler-driven incremental output;
3. async-iterable sections;
4. streaming layouts;
5. streaming resources;
6. Suspense-like placeholders;
7. post-stream hydration.

Preserve current buffered streaming compatibility.

Implement true incremental SSR only as a distinct, tested contract.

# 49. Error Boundaries

Provide:

* render error boundary;
* hydration error boundary;
* island error boundary;
* companion error boundary;
* resource error boundary;
* cache error boundary;
* persistence error boundary;
* realtime error boundary;
* SDSPA integration error boundary.

One failing island must not necessarily destroy the whole page.

Development may show detailed diagnostics.

Production must show safe fallback UI.

# 50. Lifecycle

Define a deterministic lifecycle:

```text
compile
serverLoad
serverPrepare
serverRender
serialize
deliver
discover
beforeHydrate
hydrate
mounted
update
updated
pause
resume
beforeUnmount
unmount
disposed
error
```

Specify:

* server-only hooks;
* browser-only hooks;
* once-only hooks;
* per-update hooks;
* cancellation;
* timeouts;
* nested ordering;
* SDSPA ordering;
* Live patch ordering;
* cleanup ordering.

# 51. Cancellation

Propagate `AbortSignal` through:

* server loaders;
* View rendering;
* client-module generation;
* manifest loading;
* island module loading;
* browser resources;
* Model requests;
* Store actions;
* cache work;
* realtime acknowledgements;
* SDSPA navigation;
* browser unmount.

A stale hydration or stale resource response must not overwrite newer state.

# 52. Configuration

Extend `config/view.js` coherently.

Possible configuration areas include:

```js
{
  universal: {
    enabled,
    runtime,
    hydration,
    islands,
    companions,
    capabilities,
    state,
    resources,
    persistence,
    realtime,
    lifecycle,
    security,
    diagnostics,
  },
}
```

This is illustrative.

Do not duplicate configuration already owned by:

* Reactive;
* Live;
* SDSPA;
* WebSocket;
* Cache;
* ImportMap;
* Editor.

Every setting must:

* have a type;
* have a safe default;
* be normalized once;
* be consumed;
* be tested;
* appear in diagnostics;
* support environment overrides only when useful.

# 53. Compatibility Profiles

Extend current View profiles rather than creating another profile system.

Define how these affect universal behavior:

```text
compat
enterprise
production
strict
```

At minimum compare:

| Capability               | compat | enterprise | production | strict |
| ------------------------ | -----: | ---------: | ---------: | -----: |
| Lazy client compilation  |        |            |            |        |
| Manifest required        |        |            |            |        |
| Manifest integrity       |        |            |            |        |
| Dynamic island fallback  |        |            |            |        |
| Unknown capabilities     |        |            |            |        |
| Invalid serialized props |        |            |            |        |
| Hydration mismatch       |        |            |            |        |
| Inline modules           |        |            |            |        |
| Late registration        |        |            |            |        |
| Registry freezing        |        |            |            |        |
| State limits             |        |            |            |        |
| Lifecycle timeouts       |        |            |            |        |

Use source-backed defaults.

# 54. Service Provider

Extend the canonical `ViewServiceProvider`.

Potential bindings include:

```text
view
view.configuration
view.security
view.cache
view.manifest
view.importmap
view.runtime
view.universal
view.browser-manifest
view.capabilities
view.islands
view.companions
view.state
view.resources
view.hydration
view.diagnostics
view.health
```

Use only bindings justified by the completed architecture.

Requirements:

* `register()` performs no browser work;
* no network listener starts;
* no filesystem watcher starts during finite commands;
* no WebSocket opens;
* duplicate provider registration is safe;
* aliases resolve to canonical instances;
* teardown is idempotent;
* partial boot rolls back owned resources.

# 55. Public API

Design a stable public API for universal rendering.

Potential methods include:

```js
await view.renderUniversal(viewName, data, options);

await view.clientModule(viewName, options);

await view.universalManifest(viewName, options);

await view.browserDescriptor(viewName, data, options);
```

Do not add redundant methods merely for naming.

Preserve `render()` as the ordinary SSR API.

Use a descriptor or render option when that provides a cleaner extension.

# 56. Authoring Model

Evaluate three authoring patterns:

## Pattern A — Embedded islands

```rnv
@island(...)
    ...
@endisland
```

## Pattern B — Page companion

```text
resources/views/catalog/index.rnv
resources/assets/js/views/catalog/index.js
```

## Pattern C — Explicit render descriptor

```js
return res.render('catalog.index', data, {
  browser: {
    module: '#views/catalog',
    hydrate: 'load',
  },
});
```

These are illustrative.

Choose one canonical approach and use the others only where they solve distinct use cases.

# 57. Commands

Preserve current:

```text
view:clear
view:warm
view:precompile
view:doctor
importmap:doctor
importmap:list
importmap:resolve
```

Add commands only when implemented, potentially:

```text
view:universal:doctor
view:browser:manifest
view:browser:verify
view:browser:dependencies
view:islands
view:companions
view:hydration:plan
view:hydration:verify
view:capabilities
view:benchmark
make:view-island
make:view-companion
```

Document proposed commands separately until they exist.

Finite commands must start no:

* HTTP;
* WebSocket;
* TCP;
* UDP;
* Unified;
* file watcher;
* cache observer;
* BroadcastChannel;
* browser harness;
* background worker.

# 58. Generators

Provide generators for:

```text
universal view
reactive island
browser companion
resource-backed view
persisted view
realtime view
browser Model
browser Store
view test
```

Generators must:

* use safe paths;
* support dry-run;
* avoid overwrite without `--force`;
* generate import-map-safe imports;
* generate cleanup;
* generate tests;
* generate View manifest metadata;
* keep `.rnv` as the primary view format.

# 59. Types and IDE Support

Provide first-party declarations and JSDoc for:

* universal View descriptor;
* browser descriptor;
* capability descriptor;
* island descriptor;
* companion context;
* hydration scope;
* public-state schema;
* resource descriptor;
* cache descriptor;
* persistence descriptor;
* realtime descriptor;
* lifecycle hooks;
* diagnostics;
* errors;
* configuration.

Add strict NodeNext consumer tests.

Runtime APIs and declaration APIs must match exactly.

# 60. Observability

Track metrics such as:

```text
rawnode_view_ssr_total
rawnode_view_ssr_duration_ms
rawnode_view_dom_compile_total
rawnode_view_dom_compile_duration_ms
rawnode_view_hydration_total
rawnode_view_hydration_duration_ms
rawnode_view_hydration_failures_total
rawnode_view_hydration_mismatches_total
rawnode_view_islands_discovered
rawnode_view_islands_mounted
rawnode_view_islands_unmounted
rawnode_view_island_failures_total
rawnode_view_effects_active
rawnode_view_resources_active
rawnode_view_resource_cache_hits_total
rawnode_view_resource_cache_misses_total
rawnode_view_persistence_failures_total
rawnode_view_realtime_subscriptions
rawnode_view_browser_bytes
```

Use actual naming conventions from the completed implementation.

Avoid high-cardinality labels for:

* full view path;
* island ID;
* user ID;
* tenant ID;
* resource key;
* URL;
* operation ID.

# 61. Browser Diagnostics

Provide development diagnostics for:

* active View build;
* manifest version;
* hydrated views;
* active hydration scopes;
* bindings;
* islands;
* companions;
* effects;
* resources;
* caches;
* persisted keys;
* cross-tab channels;
* realtime subscriptions;
* ownership graph;
* SDSPA page owner;
* Live roots;
* Editor roots;
* cleanup status;
* errors.

Diagnostics must be bounded and disabled or protected in production.

# 62. Frontend Studio Integration

Extend Frontend Studio to inspect:

* View SSR artifact;
* View DOM artifact;
* universal manifest;
* import-map dependencies;
* unresolved imports;
* dependency cycles;
* island graph;
* hydration plan;
* capability plan;
* browser state schema;
* resource graph;
* cache ownership;
* persistence ownership;
* realtime ownership;
* DOM ownership;
* cleanup contracts;
* CSP policy;
* security findings.

# 63. Testing Requirements

Use only:

* `node:test`;
* `node:assert`;
* current RawNode Test utilities;
* current View testing utilities;
* current Reactive testing utilities;
* first-party fake DOM utilities;
* first-party fake storage;
* first-party fake BroadcastChannel;
* first-party fake transport;
* real-browser harness where available.

Do not install:

* JSDOM;
* happy-dom;
* Playwright;
* Puppeteer;
* Cypress;
* Vitest;
* Jest.

# 64. Server Tests

Test:

1. existing SSR output;
2. layouts;
3. components;
4. Markdown;
5. View profiles;
6. execution budgets;
7. public-state serialization;
8. blocked keys;
9. source limits;
10. output limits;
11. client-module generation;
12. DOM artifact identity;
13. manifest-v2 generation;
14. manifest integrity;
15. manifest rollback;
16. browser dependency extraction;
17. island extraction;
18. companion extraction;
19. resource extraction;
20. cancellation.

# 65. Environment Tests

Test every browser-facing module by importing it in:

* Node;
* browser;
* Web Worker;
* Service Worker where appropriate.

Assert:

* import succeeds or fails as documented;
* no unexpected global listener;
* no unexpected timer;
* no unexpected storage access;
* no unexpected WebSocket;
* no active-handle leak.

# 66. Hydration Tests

Test:

1. text binding;
2. HTML binding;
3. attribute binding;
4. event binding;
5. model binding;
6. missing marker;
7. duplicate marker;
8. stale artifact;
9. build mismatch;
10. update;
11. pause;
12. resume;
13. disposal;
14. repeated hydration;
15. hydration after morph;
16. hydration after SDSPA navigation;
17. no duplicate effect;
18. no duplicate listener.

# 67. Island Tests

Test:

1. load hydration;
2. idle hydration;
3. visible hydration;
4. interaction hydration;
5. manual hydration;
6. never hydration;
7. stable ID;
8. props;
9. malformed props;
10. maximum props;
11. module allowlist;
12. unknown module;
13. import failure;
14. mount timeout;
15. mount result;
16. update;
17. unmount;
18. nested island;
19. island count limit;
20. repeated navigation;
21. complete cleanup.

# 68. Resource Tests

Test:

1. server load;
2. safe dehydration;
3. browser rehydration;
4. cache hit;
5. cache miss;
6. SWR;
7. deduplication;
8. cancellation;
9. stale-response rejection;
10. focus revalidation;
11. reconnect revalidation;
12. persistence;
13. quota failure;
14. tenant separation;
15. logout cleanup.

# 69. Cache and Persistence Tests

Test:

1. TTL;
2. LRU;
3. maximum items;
4. maximum bytes;
5. namespaces;
6. persistence;
7. schema migration;
8. corrupted record;
9. expired record;
10. cross-tab invalidation;
11. BroadcastChannel unavailable;
12. storage-event fallback;
13. disposal;
14. tenant isolation;
15. user isolation.

# 70. Realtime Tests

Test:

1. one physical socket;
2. shared socket;
3. island subscription;
4. unsubscribe;
5. acknowledgement;
6. acknowledgement timeout;
7. reconnect;
8. room restoration;
9. stale event rejection;
10. payload limit;
11. schema rejection;
12. disposal;
13. no duplicate reconnect loop.

# 71. SDSPA Integration Tests

Test:

1. first page load;
2. first navigation;
3. View hydration after commit;
4. island mount;
5. companion mount;
6. outgoing disposal;
7. persistent layout;
8. back;
9. forward;
10. stale navigation;
11. navigation cancellation;
12. no duplicate page router;
13. no manual refresh;
14. no effect leak;
15. no listener leak.

# 72. Live Integration Tests

Test:

1. static View around Live root;
2. Reactive island beside Live root;
3. View hydration does not cross Live boundary;
4. Live patch does not duplicate View hydration;
5. shared RawSocketClient;
6. Live root removal;
7. cleanup;
8. reconnect;
9. no duplicate component mount.

# 73. Editor Integration Tests

Test:

1. Editor root discovery;
2. View hydration around Editor;
3. Editor canvas protection;
4. selection preservation;
5. SDSPA navigation away;
6. pending work policy;
7. cleanup;
8. no editor remount during unrelated View update.

# 74. Security Tests

Test:

* malicious state;
* prototype keys;
* script-breaking strings;
* arbitrary module specifier;
* cross-origin module;
* import-map injection;
* invalid island name;
* excessive island count;
* excessive binding count;
* excessive state bytes;
* persistent-state poisoning;
* cross-tab poisoning;
* unsafe raw HTML;
* TrustedHtml enforcement;
* CSP nonce handling;
* stale manifest;
* modified DOM artifact;
* tenant cache leak.

# 75. Real-Browser Validation

Create a zero-dependency browser harness.

When Chromium is installed, use Chrome DevTools Protocol through primitive Node.js and RawNode WebSocket capabilities.

Do not install browser-automation libraries.

Validate:

* initial SSR;
* hydration;
* islands;
* resources;
* persistence;
* cross-tab updates;
* offline;
* reconnect;
* SDSPA;
* Live;
* Editor ownership;
* focus;
* selection;
* mobile layout;
* accessibility;
* memory after repeated navigation;
* listener count;
* effect count;
* socket count.

Clearly label unexecuted Safari, Firefox, and mobile checks.

# 76. Benchmarks

Benchmark:

```text
SSR static view
SSR hydrated view
DOM compilation
manifest load
hydration with 10 bindings
hydration with 1,000 bindings
island discovery
island mount
resource SSR
resource rehydration
browser cache hit
browser cache miss
IndexedDB persistence
cross-tab invalidation
Store update
Model fetch
realtime event
SDSPA navigation with hydration
100 navigation cycles
```

Record:

* Node version;
* browser version;
* operating system;
* hardware;
* view bytes;
* binding count;
* island count;
* concurrency;
* p50;
* p95;
* p99;
* CPU;
* memory;
* event-loop delay;
* browser main-thread blocking;
* transferred JavaScript;
* active effects;
* active listeners.

# 77. Complete Application A — Universal View Workshop

Build a complete teaching application demonstrating:

```text
server-rendered static view
fine-grained counter
computed state
local form state
resource fetching
cache
persistence
cross-tab synchronization
offline state
browser Store
browser Model
realtime status
SDSPA navigation
Live component
Editor-owned region
```

Suggested structure:

```text
app/
├── Http/
│   └── Controllers/
│       └── UniversalViewController.js
├── Services/
│   └── WorkshopDataService.js
└── Providers/
    └── UniversalViewServiceProvider.js

resources/
├── views/
│   ├── layouts/
│   │   └── universal.rnv
│   └── universal/
│       ├── index.rnv
│       ├── state.rnv
│       ├── resource.rnv
│       ├── persisted.rnv
│       └── realtime.rnv
└── assets/
    └── js/
        └── views/
            └── universal/
                ├── index.js
                ├── state.js
                ├── resource.js
                ├── persisted.js
                └── realtime.js

tests/
└── universal-view/
```

# 78. Complete Application B — Offline Product Catalog

Build a production-oriented catalog demonstrating:

* SSR product listing;
* browser Model;
* browser Store;
* filters;
* resource cache;
* SWR;
* IndexedDB persistence;
* offline browsing;
* cross-tab updates;
* optimistic favorites;
* idempotent replay;
* HTTP synchronization;
* Auth;
* tenant context;
* SDSPA;
* accessibility;
* metrics.

# 79. Complete Application C — Enterprise Operations Workspace

Build an enterprise application demonstrating:

* tenant-scoped SSR;
* universal view manifest;
* strict profiles;
* server data loaders;
* browser resources;
* persistent Store;
* browser Models;
* Live components;
* shared RawSocketClient;
* realtime events;
* multi-tab coordination;
* SDSPA navigation;
* Editor canvas;
* Access policies;
* CSP;
* diagnostics;
* graceful shutdown.

# 80. Phased Implementation

## Phase 0 — Canonicalization

* identify active View and Reactive files;
* public API manifest;
* import-map audit;
* environment matrix;
* duplicate runtime audit;
* baseline tests;
* baseline benchmarks.

## Phase 1 — Lifecycle Foundation

* owned hydration scope;
* effect disposal;
* listener disposal;
* observer disposal;
* island mount ownership;
* island unmount;
* strict prop parsing;
* diagnostics.

## Phase 2 — Universal Manifest

* browser dependency extraction;
* island metadata;
* companion metadata;
* capability metadata;
* resource metadata;
* state metadata;
* manifest integrity;
* production loading.

## Phase 3 — Reactive Integration

* universal reactive scope;
* public-state serialization;
* resources;
* cache;
* persistence;
* cross-tab coordination;
* Store and Model integration.

## Phase 4 — Platform Integration

* RawSocketClient;
* Live;
* SDSPA;
* Editor;
* Auth;
* Access;
* Frontend Studio.

## Phase 5 — Enterprise Hardening

* strict profiles;
* security;
* CSP;
* Trusted Types;
* observability;
* CLI;
* types;
* browser harness;
* benchmarks;
* deployment guide.

Complete each phase vertically.

When the full upgrade is too large for one response, fully implement the earliest incomplete phase rather than returning partial files from every phase.

# 81. Required Implementation Process

Follow this order:

1. inspect the latest source;
2. identify canonical implementations;
3. produce the environment matrix;
4. identify existing capabilities;
5. identify confirmed gaps;
6. write architecture decisions;
7. show the complete proposed directory structure;
8. define public contracts;
9. implement one complete phase;
10. provide complete tests;
11. provide complete examples;
12. run syntax and import verification;
13. document browser validation status;
14. provide migration guidance;
15. provide final acceptance evidence.

Do not begin with code.

# 82. Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical Runtime Map**
2. **Feasibility Verdict and Architectural Correction**
3. **Current RawNode View Browser Capabilities**
4. **Current RawNode Reactive Capabilities**
5. **Environment Compatibility Matrix**
6. **Confirmed Gaps and Risks**
7. **Architecture Decision Records**
8. **Complete Proposed Directory Structure**
9. **Universal Compilation and Artifact Contract**
10. **Universal Manifest vNext**
11. **Server and Browser Import Boundaries**
12. **View Browser Runtime**
13. **Hydration Scope and Lifecycle Ownership**
14. **Islands and Browser Companions**
15. **Reactive Directives in RNV**
16. **State Ownership and Safe Serialization**
17. **Resources and Data Loading**
18. **Browser Cache, Persistence, Cross-Tab, and Offline**
19. **Browser Store, Model, and MVC**
20. **Realtime and RawSocketClient**
21. **RawNode Live Integration**
22. **RawNode SDSPA Integration**
23. **RawNode Editor Integration**
24. **DOM Ownership and Morphing**
25. **Security, CSP, and Trusted Values**
26. **Configuration and Compatibility Profiles**
27. **Service Provider and Public API**
28. **Console, Generators, Types, and Frontend Studio**
29. **Complete Implementation**
30. **Complete Unit, Integration, Security, and Browser Tests**
31. **Complete Demonstration Applications**
32. **Benchmarks and Performance Validation**
33. **Migration and Backward Compatibility**
34. **Run and Verification Procedure**
35. **Final Acceptance Checklist**

# 83. Mandatory Code-Change Protocol

For every existing-file change, use:

**File**: `path/to/file.js`

**Anchor**: Locate this exact line or block:

```js
// exact current source copied from the latest uploaded file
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

For every new file, use:

**File**: `path/to/new/file.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
// complete production-ready implementation
```

Never use line numbers.

Never use approximate anchors.

Never use anchors from an older upload.

Never use placeholder comments.

# 84. Code Completeness Rules

Do not use:

```js
// ...
// omitted
// existing implementation
// configure as needed
// add your logic
// TODO
```

Every payload must contain:

* complete imports;
* complete exports;
* complete validation;
* complete errors;
* complete cleanup;
* complete tests;
* exact runtime ownership;
* bounded configuration;
* no unresolved symbol.

# 85. Overlay Deliverable

When practical, produce:

```text
rawnode-universal-view-enterprise/
├── src/
├── resources/
├── config/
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

Requirements:

* dry-run by default;
* backups;
* SHA-256 checksums;
* conflict detection;
* no overwrite without `--apply`;
* syntax verification;
* import verification;
* package-export verification;
* import-map verification;
* browser-manifest verification;
* tests;
* rollback;
* zero external dependencies.

# 86. Final Acceptance Criteria

The upgrade is complete only when:

1. Existing server-rendered `.rnv` views remain unchanged.
2. Existing layouts remain unchanged.
3. Existing components remain unchanged.
4. Existing slots remain unchanged.
5. Existing Markdown remains unchanged.
6. Existing TrustedHtml behavior remains compatible.
7. Existing View profiles remain compatible.
8. Existing `hydrate:false` views load no browser runtime.
9. Existing `hydrate:true` views continue to work.
10. `clientModule()` remains compatible.
11. Manifest-v2 remains compatible.
12. SSR artifacts are verified.
13. DOM artifacts are verified.
14. One source can produce SSR and DOM artifacts.
15. Browser dependencies are recorded.
16. Island dependencies are recorded.
17. Companion dependencies are recorded.
18. Resource dependencies are recorded.
19. Capability dependencies are recorded.
20. One canonical View browser runtime exists.
21. One canonical Reactive runtime exists.
22. No second signal engine exists.
23. No second cache engine exists.
24. No second Store exists.
25. No second browser Model exists.
26. No second WebSocket connection exists.
27. No second page router exists.
28. Server and browser aliases are distinguished.
29. Environment-safe modules import in Node.
30. Browser-only modules fail or degrade as documented.
31. Server render scopes dispose.
32. Browser hydration scopes dispose.
33. Every hydration effect is owned.
34. Every hydration effect is disposed.
35. Every listener is owned.
36. Every listener is disposed.
37. Every observer is owned.
38. Every observer is disposed.
39. Every timer is owned.
40. Every timer is disposed.
41. Existing `@island` works.
42. Island hydration modes work.
43. Island mount results are tracked.
44. Islands unmount exactly once.
45. Unknown production islands fail closed.
46. Arbitrary module imports are rejected.
47. Malformed props fail according to profile.
48. Public state is allowlisted.
49. Private server state is never serialized.
50. Public-state limits are enforced.
51. Prototype keys are rejected.
52. Hydration mismatch is detected.
53. Stale artifacts cannot hydrate.
54. Build mismatches are handled deliberately.
55. Reactive directives work inside `.rnv`.
56. Directives do not duplicate listeners.
57. Resources support SSR initial data.
58. Resources rehydrate correctly.
59. Resource cancellation works.
60. Stale resource responses cannot commit.
61. View cache and browser cache remain separate.
62. Browser cache is bounded.
63. Persistence is bounded.
64. Cross-tab updates are validated.
65. Offline queues are bounded.
66. Unsafe operations are not queued automatically.
67. Browser Store works.
68. Browser Model works.
69. RawMongo models are not serialized.
70. Server validation remains authoritative.
71. RawSocketClient owns the physical socket.
72. Reconnect has one owner.
73. Acknowledgements have one owner.
74. View realtime subscriptions dispose.
75. Live remains server-authoritative.
76. SDSPA remains page-navigation owner.
77. View hydration runs after SDSPA commit.
78. View hydration disposes before SDSPA removal.
79. Live roots are not crossed by View hydration.
80. Editor roots are not morphed.
81. Focus is preserved.
82. Selection is preserved where logically possible.
83. CSP remains valid.
84. Browser code uses no `eval`.
85. Browser code uses no `new Function`.
86. Import maps are validated.
87. Production artifacts require manifest authorization.
88. Hydration errors have stable codes.
89. Island errors have stable codes.
90. Resource errors have stable codes.
91. Diagnostics are bounded.
92. Diagnostics redact sensitive values.
93. Metrics avoid high-cardinality labels.
94. Finite View commands start no transport.
95. Finite View commands start no browser watcher.
96. Repeated provider registration is safe.
97. Shutdown is idempotent.
98. No timer leak remains.
99. No listener leak remains.
100. No observer leak remains.
101. No BroadcastChannel leak remains.
102. No storage-event listener leak remains.
103. No socket subscription leak remains.
104. No hydration-effect leak remains.
105. No island leak remains.
106. No `MaxListenersExceededWarning` occurs.
107. Node tests pass.
108. browser tests pass.
109. type tests pass.
110. import-map checks pass.
111. manifest checks pass.
112. security tests pass.
113. browser validation status is reported honestly.
114. benchmarks are reproducible.
115. no external dependency is introduced.
116. no invented API is documented as current.
117. no placeholder code remains.
118. no current working View behavior is silently removed.

The final architecture must establish this separation:

```text
RawNode View
    owns templates, SSR, DOM artifacts, manifests, security, and hydration metadata

RawNode Reactive
    owns signals, effects, resources, browser cache, persistence, Store,
    Model, directives, and local browser behavior

RawNode SDSPA
    owns server-driven page navigation

RawNode Live
    owns server-authoritative interactive components

RawSocketClient
    owns the physical realtime connection

RawNode Editor
    owns the editor canvas
```

The completed platform should allow a developer to remain inside RawNode View’s `.rnv` authoring model while gaining secure, explicit, lifecycle-owned access to the browser’s useful capabilities—without turning server templates into unsafe browser scripts and without sacrificing the simplicity, performance, or zero-dependency philosophy of RawNode.
