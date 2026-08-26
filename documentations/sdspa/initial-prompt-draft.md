The central correction is important: **RawNode SDSPA is not truly greenfield anymore.** The current code already contains `SdspaManager`, `SdspaManifest`, `SdspaProtocol`, `SdspaMiddleware`, route delegation, a service provider, diagnostics, configuration, and a substantial browser runtime. The better task is to **extract, canonicalize, complete, and harden** those pieces into a dedicated `/src/sdspa/` module without creating another competing navigation system.  

The current protocol already understands targets, layout targets, regions, layout identity, page modules, build IDs, trace IDs, and a response manifest. However, those capabilities are not uniformly propagated through every rendering path. For example, the protocol supports page-module metadata while the current manager path shown primarily forwards component, layout, title, regions, and navigation metadata. That is a strong root-cause area to investigate for the missing first-navigation assets.  

There is also a visible configuration-integration gap: `config/sdspa.js` declares lifecycle, required modules, asset timeouts, critical-image readiness, fail-fast behavior, and tracing, while the provider normalization shown focuses mainly on head, navigation, history, client, diagnostics, security, metrics, and protocol request detection. The implementation prompt should force those contracts to be reconciled rather than merely adding more configuration.  

Finally, RawNode Reactive already contains an asset dependency graph, transactional asset manager, page scopes, cleanup semantics, and explicit detection of an external SDSPA navigation owner. The dedicated SDSPA runtime should own navigation, history, server fetches, and page commits, while Reactive becomes the passive hydration and page-controller layer.  

# Improved prompt

---

You are the Lead Architect and Principal Maintainer of **RawNode SDSPA**.

Using the **latest uploaded source code as the sole implementation authority**, audit, canonicalize, refactor, complete, and harden RawNode’s Server-Driven Single Page Application system into a dedicated, production-grade, enterprise-ready module located under:

```text
src/sdspa/
```

with its browser runtime under an appropriate canonical location such as:

```text
resources/assets/js/sdspa/
```

The module must provide a **true Server-Driven Single Page Application architecture**:

* the server remains authoritative for routing, controllers, middleware, layouts, views, authorization, and page data;
* the browser performs navigation without full document reloads;
* layouts and persistent shell regions remain mounted when compatible;
* page-specific HTML, head state, assets, modules, Reactive controllers, Live components, and other client runtimes are loaded and initialized deterministically;
* every directly visited route and every client-side navigation works correctly on its first load;
* no user must manually refresh a page to make CSS, JavaScript, modules, directives, components, images, or layout behavior become active.

The observed failure is:

> When SDSPA is used with HTTP routing and `.rnv` layouts, the first SDSPA visit to a page often renders its HTML without fully activating all required page assets or modules. A manual browser refresh then causes the page to work correctly.

This symptom must be reproduced, traced, understood, and fixed at the architectural level.

Do not apply a route-specific workaround.

Do not solve it by calling `window.location.reload()` after every navigation.

Do not create another browser router alongside the existing SDSPA and Reactive routers.

Do not require application developers to manually reinitialize every library after each page navigation.

# 1. Authoritative Source Files

Inspect the complete latest versions of all relevant uploaded files before proposing or implementing changes, especially:

* `sdspa.js`
* `SdspaServiceProvider.js`
* `rawnode-src-routes-full-code.txt`
* `rawnode-src-routes-http-full-code.txt`
* `rawnode-src-view-full-code.txt`
* `rawnode-resources-assets-js-reactive-full-code.txt`
* `rawnode-src-live-full-code.txt`
* `rawnode-src-http-full-code.txt`
* `rawnode-src-ws-full-code.txt`
* `rawnode-resources-assets-js-rawnode-ws-client-full-code.txt`
* `rawnode-src-tcp-full-code.txt`
* `rawnode-src-udp-full-code.txt`
* `rawnode-src-unified-full-code.txt`
* `rawnode-src-foundation-full-code.txt`
* `rawnode-src-console-full-code.txt`
* `ServeCommand.js`
* `WebSocketServiceProvider.js`
* the current View, Live, HTTP, Routes, Unified, Console, and SDSPA service providers
* `config/importmap.js`
* `config/sdspa.js`
* `config/view.js`
* `config/live.js`
* the current framework `package.json`
* current layouts under `resources/views/layouts/`
* current SDSPA browser assets
* current route files
* current page scripts and page controllers
* all current SDSPA, routing, View, Reactive, Live, asset, navigation, and lifecycle tests
* current package exports, package imports, and browser import-map aliases

Treat the latest uploaded versions as authoritative.

Do not rely on remembered APIs, earlier versions, generic SPA conventions, or assumed behavior from another framework.

# 2. This Is Not a Blind Greenfield Rewrite

The current source already includes pieces such as:

```text
SdspaManager
SdspaManifest
SdspaProtocol
SdspaMiddleware
SdspaServiceProvider
Router.sdspa()
Router.spa()
Router.liveSpa()
SDSPA response headers
SDSPA response manifests
layout targets
region updates
page-module metadata
browser head reconciliation
browser script loading
history integration
Reactive external-SDSPA ownership detection
```

Audit all of them before writing new code.

The implementation should:

1. identify the canonical current behavior;
2. preserve all working public APIs;
3. extract SDSPA ownership from unrelated modules;
4. move canonical SDSPA behavior under `src/sdspa/`;
5. convert old locations into compatibility re-exports or adapters;
6. remove duplicated navigation and asset-loading ownership;
7. strengthen incomplete contracts;
8. deprecate obsolete paths safely;
9. avoid maintaining two independent SDSPA engines.

Do not leave one implementation in:

```text
src/routes/http/sdspa/
```

and a different implementation in:

```text
src/sdspa/
```

The dedicated module must become canonical.

Compatibility paths should re-export or delegate to it.

# 3. Primary Product Definition

RawNode SDSPA must be a **server-driven navigation and page-lifecycle platform**, not merely an AJAX link interceptor.

It should provide these layers:

```text
RawNode SDSPA Core
    Page descriptors
    Navigation contract
    Route metadata
    Layout identity
    Region identity
    Asset ownership
    Lifecycle state machine
    Errors
    Compatibility profiles

RawNode SDSPA Server
    Request detection
    Middleware
    Route integration
    View integration
    Response generation
    Protocol negotiation
    Redirects
    Error responses
    Cache headers
    Diagnostics

RawNode SDSPA Client
    Link interception
    Form interception
    Navigation cancellation
    Response validation
    Asset transactions
    Head reconciliation
    DOM commit
    History
    Scroll
    Focus
    Prefetch
    Cache
    Fallback
    Diagnostics

RawNode SDSPA Integrations
    RawNode View
    RawNode Reactive
    RawNode Live
    RawNode Editor
    RawNode HTTP
    RawNode Routes
    RawNode Unified
    RawSocketClient where appropriate
    RawNode Events
    RawNode Cache
    RawNode Auth
    RawNode Access
    RawNode Console

RawNode SDSPA Operations
    Metrics
    Health
    Trace timelines
    Doctor commands
    Manifest inspection
    Asset inspection
    Browser validation
    Benchmarks
```

# 4. Core Architectural Invariants

The implementation must enforce these invariants.

## 4.1 One navigation owner

There must be one owner for:

* link interception;
* form navigation;
* browser history;
* server navigation fetches;
* stale-navigation cancellation;
* page DOM commits;
* page asset ownership;
* page lifecycle transitions.

When the dedicated SDSPA client is active:

```text
RawNode SDSPA owns navigation.
RawNode Reactive does not install another full-page router.
RawNode Live does not install another navigation fetcher.
Application page scripts do not intercept the same links independently.
```

Reactive may hydrate the committed page.

Live may discover and mount Live components inside the committed page.

Neither may compete with SDSPA for navigation ownership.

## 4.2 One owner per DOM region

Define explicit ownership rules:

| Region                       | Owner                          |
| ---------------------------- | ------------------------------ |
| Persistent application shell | SDSPA layout runtime           |
| Main page outlet             | SDSPA page runtime             |
| Named server-driven region   | SDSPA region runtime           |
| Reactive island              | RawNode Reactive               |
| Live component root          | RawNode Live                   |
| RawNode Editor canvas        | RawNode Editor                 |
| Third-party widget root      | Registered application adapter |
| Managed `<head>` entries     | SDSPA head manager             |
| Browser import map           | Initial document shell only    |

SDSPA must not blindly morph:

* an active Editor canvas;
* a client-owned Reactive island;
* a Live-owned child component;
* a custom element that declares independent ownership.

Create explicit ownership markers and adapter hooks.

## 4.3 Initial load and client navigation must share one page contract

A page must declare the same requirements regardless of whether it is reached through:

```text
direct browser request
browser refresh
SDSPA link navigation
history back
history forward
prefetch followed by navigation
redirect
Live page navigation
```

A page must not depend on a refresh to receive different assets or modules.

## 4.4 Ready means actually ready

The runtime must not emit its final success or ready event until all mandatory work has completed:

```text
response validated
required styles loaded
required modules imported
outgoing page unmounted
DOM committed
head committed
Reactive hydration completed
page controller mounted
Live discovery completed where required
critical images completed where configured
focus restored
history committed
```

Optional assets may continue loading after readiness only when explicitly classified as optional.

# 5. Required Root-Cause Investigation

Before changing code, reproduce the issue and trace the exact lifecycle.

Create a diagnostic matrix covering:

| Entry mode            | Layout          | Asset type      | Expected                     |
| --------------------- | --------------- | --------------- | ---------------------------- |
| Direct deep link      | same shell      | CSS             | styled on first paint        |
| Direct deep link      | same shell      | module          | mounted once                 |
| SDSPA A → B           | same shell      | CSS             | loaded before ready          |
| SDSPA A → B           | same shell      | module          | mounted once                 |
| SDSPA B → A           | same shell      | cleanup         | old controller disposed      |
| SDSPA A → C           | different shell | layout assets   | correct shell committed      |
| Back navigation       | same shell      | state/assets    | restored correctly           |
| Prefetched navigation | same shell      | assets          | reused safely                |
| Slow CSS              | same shell      | styles          | no false-ready event         |
| Failed module         | same shell      | required module | rollback or explicit failure |
| Offline navigation    | same shell      | cached page     | defined behavior             |
| Stale response        | same shell      | any             | discarded                    |

Investigate all of the following hypotheses:

1. The server does not include page assets or page modules in every SDSPA response path.
2. Route metadata is registered but not propagated into the response manifest.
3. `X-RawNode-SDSPA-Page-Modules` exists but some rendering paths never set it.
4. The full-document path and SDSPA path produce different state or asset manifests.
5. `layoutOnSpa=false` returns only component HTML even when the destination requires a different layout or new layout assets.
6. Scripts inserted using `innerHTML` are not executed.
7. Scripts are removed from incoming markup but not reliably recreated.
8. page scripts rely on `DOMContentLoaded`, which does not run after SDSPA navigation.
9. module scripts execute before their dependent styles are ready.
10. ignored-script patterns accidentally exclude page modules.
11. core scripts are reloaded when they should be persistent.
12. page scripts are deduplicated when they should be remounted.
13. classic scripts execute twice.
14. module imports are fetched but their `mount()` lifecycle is never called.
15. incoming stylesheet nodes are appended but the runtime emits success before `load`.
16. stylesheet errors are swallowed.
17. import-map aliases are missing on direct first load.
18. the import map is rendered after a module that depends on it.
19. the server tries to introduce a new import-map alias during navigation.
20. page modules exist only in response headers and exceed practical header limits.
21. the browser response manifest and response headers disagree.
22. `config/sdspa.js` settings are dropped by provider normalization.
23. asset timeouts and lifecycle timeouts are configured but never consumed.
24. Reactive and SDSPA both install routers.
25. Reactive hydration races with SDSPA asset loading.
26. Live component scanning runs before the new DOM is stable.
27. page cleanup runs after the next page mounts.
28. multiple navigations create stale page controllers.
29. a layout identifier is absent or unstable.
30. static-file MIME types prevent module execution.
31. module responses are incorrectly cached.
32. CSP blocks dynamically inserted scripts.
33. required nonces are not copied.
34. cross-origin assets lack required `crossorigin` or integrity attributes.
35. browser cache state hides the bug after refresh.

For each hypothesis, report:

* evidence;
* source location;
* reproduction;
* confirmed or rejected status;
* required fix;
* regression test.

Do not declare the problem solved without identifying the confirmed root cause or causes.

# 6. Canonical Directory Structure

Design a complete target structure before code.

A possible direction is:

```text
src/
└── sdspa/
    ├── index.js
    ├── core/
    │   ├── SdspaManager.js
    │   ├── SdspaPageDescriptor.js
    │   ├── SdspaLayoutDescriptor.js
    │   ├── SdspaNavigationContext.js
    │   ├── SdspaLifecycle.js
    │   ├── SdspaManifest.js
    │   ├── SdspaRegistry.js
    │   └── SdspaConfiguration.js
    ├── protocol/
    │   ├── constants.js
    │   ├── SdspaRequest.js
    │   ├── SdspaResponse.js
    │   ├── SdspaEnvelope.js
    │   ├── SdspaProtocol.js
    │   ├── SdspaProtocolV2.js
    │   └── SdspaProtocolV3.js
    ├── server/
    │   ├── SdspaMiddleware.js
    │   ├── SdspaResponseFactory.js
    │   ├── SdspaRenderer.js
    │   ├── SdspaRouteAdapter.js
    │   ├── SdspaViewAdapter.js
    │   ├── SdspaLiveAdapter.js
    │   └── SdspaErrorRenderer.js
    ├── assets/
    │   ├── SdspaAssetDescriptor.js
    │   ├── SdspaAssetManifest.js
    │   ├── SdspaAssetResolver.js
    │   └── SdspaAssetPolicy.js
    ├── security/
    │   ├── SdspaSecurityPolicy.js
    │   ├── SdspaNavigationPolicy.js
    │   └── SdspaRedactor.js
    ├── observability/
    │   ├── SdspaMetrics.js
    │   ├── SdspaHealth.js
    │   ├── SdspaDiagnostics.js
    │   └── SdspaTrace.js
    ├── console/
    │   ├── commands/
    │   └── index.js
    └── testing/
        ├── FakeSdspaClient.js
        ├── SdspaTestHarness.js
        └── assertions.js

resources/
└── assets/
    └── js/
        └── sdspa/
            ├── index.js
            ├── SdspaClient.js
            ├── SdspaRuntime.js
            ├── protocol/
            ├── navigation/
            ├── assets/
            ├── dom/
            ├── lifecycle/
            ├── history/
            ├── prefetch/
            ├── cache/
            ├── accessibility/
            ├── diagnostics/
            └── testing/

config/
└── sdspa.js

types/
└── sdspa/

tests/
├── unit/
├── integration/
├── browser/
├── security/
├── lifecycle/
└── compatibility/
```

This tree is illustrative.

Audit the current source and produce the final structure.

Do not duplicate functionality that is already correctly implemented by RawNode Reactive’s asset and runtime-scope systems.

# 7. Server Core Must Not Be Live-Only

The current SDSPA manager may preserve `Router.sdspa()` compatibility by rendering a Live component, but the dedicated SDSPA Core must not require RawNode Live for every page.

Support server-driven pages rendered from:

* ordinary `.rnv` views;
* controller actions;
* view models;
* Live components;
* server-rendered Reactive pages;
* documentation pages;
* Editor Studio pages;
* custom page adapters.

RawNode Live should be an optional integration adapter.

The canonical SDSPA abstraction should operate on a normalized page result such as:

```js
{
  status,
  url,
  title,
  layout,
  target,
  regions,
  html,
  head,
  assets,
  modules,
  state,
  redirect,
  cache,
  trace,
}
```

The final exact contract must be derived from current APIs.

Preserve existing usage such as:

```js
Router.sdspa('/counter', Counter, {
  layout: 'layouts.app',
  target: '#app',
});
```

but do not make `LiveRuntime` a mandatory dependency for plain server-driven pages.

# 8. Route API

Preserve:

```js
Router.sdspa()
Router.spa()
Router.liveSpa()
```

Preserve `Router.app()` compatibility where currently supported, while documenting any facade-name collision.

Extend route metadata coherently.

An illustrative route could support:

```js
Router.sdspa('/dashboard', DashboardController.index, {
  name: 'dashboard',
  layout: 'layouts.dashboard',
  target: '#app',
  layoutTarget: '#rn-layout',

  assets: [
    'dashboard.styles',
    'dashboard.charts',
  ],

  modules: [
    '#pages/dashboard',
  ],

  regions: [
    '#layout-menu',
    '#page-toolbar',
  ],

  middleware: [
    'auth',
    'verified',
  ],

  prefetch: 'intent',
  hydration: 'required',
  transition: 'fade',
  cache: {
    mode: 'private',
    ttlMs: 30_000,
  },
});
```

This API is illustrative.

Use only methods implemented by the completed system.

Route metadata must be:

* validated at registration time;
* serializable;
* bounded;
* included in the route manifest;
* available to diagnostics;
* available to `route:list`;
* frozen in production;
* propagated into every relevant response.

# 9. Page and Asset Declaration

Create one canonical way to declare page requirements.

Assets may originate from:

```text
application shell
layout
route
view
page controller
Live component
Reactive page definition
application extension
```

Define deterministic merging and precedence.

Classify assets by lifetime:

```text
core
shell
layout
page
region
transient
prefetch-only
```

## Core assets

Examples:

* import map;
* SDSPA runtime;
* RawNode Reactive boot runtime;
* RawNode Live runtime where enabled;
* application shell CSS;
* global vendor runtime.

Core assets:

* load on the first full document;
* are not removed during normal navigation;
* are not re-executed per page;
* have stable build IDs;
* are verified before SDSPA interception begins.

## Layout assets

Layout assets:

* remain active while navigating between pages using the same layout;
* are released when changing to an incompatible layout;
* participate in layout identity;
* must be ready before layout commit.

## Page assets

Page assets:

* belong to one page owner;
* may have dependency graphs;
* are preloaded before DOM commit where required;
* are released after outgoing-page cleanup;
* must not leak into unrelated pages.

## Page modules

Page modules must have an explicit lifecycle.

Prefer a contract similar to:

```js
export async function mount(context) {
  // Initialize the committed page.
  return async function unmount(reason) {
    // Remove listeners, observers, timers, widgets, and resources.
  };
}
```

Optionally support:

```js
export async function beforeLeave(context) {}
export async function afterEnter(context) {}
export async function unmount(context) {}
export async function onRestore(context) {}
```

The final contract must be deterministic.

Page modules must not rely exclusively on:

```js
document.addEventListener('DOMContentLoaded', ...);
```

because that event does not fire after an SDSPA navigation.

# 10. Reuse RawNode Reactive Asset Infrastructure

Audit and reuse the current RawNode Reactive asset system, including concepts such as:

```text
AssetDescriptor
AssetManifest
AssetGraph
AssetManager
AssetTransaction
PreloadManager
HeadManager
RuntimeScope
PageDefinition
```

Do not create an inferior second dependency graph.

Do not create an unrelated second asset transaction system.

A navigation should use an asset transaction equivalent to:

```text
begin transaction
    ↓
resolve destination asset graph
    ↓
validate security policy
    ↓
preload mandatory assets
    ↓
acquire destination assets
    ↓
commit head and page ownership
    ↓
release previous-page assets
```

On failure:

```text
rollback destination assets
retain or restore current page
retain current history position
dispose partially mounted modules
emit structured failure
apply configured fallback policy
```

If the current Reactive asset manager must be extracted into a shared RawNode browser primitive, preserve all current Reactive exports and compatibility.

# 11. Asset Readiness Contract

Implement a strict readiness model.

An asset descriptor should support relevant fields such as:

```js
{
  id,
  type,
  url,
  dependencies,
  required,
  persistent,
  preload,
  timeoutMs,
  integrity,
  crossorigin,
  referrerPolicy,
  media,
  fetchPriority,
  attributes,
  lifecycle,
}
```

Use the actual current descriptor contract where possible.

## Styles

Required styles must:

* be deduplicated by canonical URL and asset ID;
* preserve `media`;
* preserve `integrity`;
* preserve `crossorigin`;
* preserve CSP-related attributes;
* resolve only after `load`;
* reject or degrade on `error` according to policy;
* have a timeout;
* not emit page-ready before completion;
* not be removed while still owned by another page or layout.

## ESM modules

Modules should be loaded using trusted module specifiers or trusted canonical URLs.

Requirements:

* imported once per module version;
* mounted once per page instance;
* unmounted once;
* allowed only through trusted manifest/import-map registration;
* never dynamically imported from arbitrary HTML attributes;
* support cancellation of post-import mounting;
* dispose stale mounts when another navigation wins.

## Classic scripts

Classic scripts require a compatibility strategy.

Do not treat arbitrary `<script>` elements as safe executable instructions.

For allowed classic scripts:

* preserve execution ordering;
* preserve nonce/integrity/crossorigin;
* define reload policy;
* define global cleanup adapter;
* prevent duplicate execution;
* expose compatibility diagnostics.

Prefer converting application page scripts to lifecycle-aware ESM modules.

## Images and fonts

Support optional critical readiness:

* critical images may delay readiness;
* noncritical images should not;
* fonts may be preloaded without blocking indefinitely;
* all waits require deadlines.

# 12. Import-Map Contract

The browser import map must be part of the initial shell and must be rendered before modules that depend on it.

Use RawNode View’s import-map system:

```html
@importmap
@importmapPreload([
  '#sdspa/client',
  '#reactivity',
  '#domx'
])
```

The aliases above are illustrative.

Verify and add canonical aliases such as:

```js
'#sdspa': '/assets/js/sdspa/index.js',
'#sdspa/': '/assets/js/sdspa/',
'#sdspa/client': '/assets/js/sdspa/client/index.js',
'#sdspa/client/': '/assets/js/sdspa/client/',
```

only when the actual files exist.

Do not attempt to replace or redefine the active import map during ordinary navigation.

Page modules must reference aliases already present in the shell import map or trusted absolute URLs approved by the server manifest.

When a destination requires an incompatible import map or build, the runtime must perform an intentional hard navigation rather than continuing with a corrupt module graph.

# 13. Layout Compatibility and Shell Identity

Create a stable layout identity contract.

A layout identity should include relevant concepts such as:

```text
layout name
layout version
shell build ID
import-map build ID
core asset manifest ID
persistent-region schema
```

A component-only SDSPA response is valid only when the current shell is compatible with the destination.

When:

```text
layoutOnSpa=false
```

the server and client must still verify that the destination uses the same compatible shell.

If layouts differ, the system must:

1. return the new layout payload;
2. perform a controlled shell replacement;
3. or perform an intentional full navigation.

It must not inject page content into an incompatible layout.

# 14. Versioned Protocol

Preserve the current version-2 protocol and headers for compatibility.

Design a version-next protocol that explicitly carries all page requirements.

Regardless of encoding, the semantic envelope should contain concepts such as:

```js
{
  protocolVersion,
  requestId,
  traceId,
  buildId,
  importMapBuildId,

  url,
  status,

  target,
  layoutTarget,

  layout: {
    id,
    version,
    compatible,
  },

  page: {
    id,
    title,
    html,
    state,
  },

  regions: [],
  head: {},
  assets: [],
  modules: [],

  morph,
  preserveScroll,

  history: {},
  cache: {},
  redirect: null,
  errors: [],
}
```

Evaluate whether the preferred wire representation should remain:

```text
HTML body
+
head template
+
embedded JSON manifest
```

or become:

```text
application/vnd.rawnode.sdspa+json
```

or support both through content negotiation.

Preserve compatibility with existing headers such as:

```text
X-RawNode-SDSPA
X-RawNode-SDSPA-Version
X-RawNode-SDSPA-Target
X-RawNode-SDSPA-Layout-Target
X-RawNode-SDSPA-Morph
X-RawNode-SDSPA-Preserve-Scroll
X-RawNode-SDSPA-Title
X-RawNode-SDSPA-Regions
X-RawNode-SDSPA-Layout
X-RawNode-SDSPA-Component
X-RawNode-SDSPA-Page-Modules
X-RawNode-SDSPA-URL
X-RawNode-SDSPA-Build
X-RawNode-SDSPA-Trace
X-RawNode-SDSPA-Accepted
X-RawNode-SDSPA-Error
```

Do not place large asset manifests solely in response headers.

Headers may contain summary or negotiation metadata.

The response body manifest must carry the complete bounded descriptor set.

# 15. Request Detection

Preserve current header and query compatibility.

Support canonical detection through:

```text
X-RawNode-SDSPA
Accept
X-Requested-With
```

Preserve current legacy aliases where required.

Set correct `Vary` headers so full-document and SDSPA responses cannot poison each other’s caches.

Define behavior for:

* GET;
* HEAD;
* POST forms;
* redirects;
* validation errors;
* unauthorized responses;
* file uploads;
* streamed responses;
* external redirects.

Navigation requests should primarily use GET/HEAD.

Mutation forms may use normal HTTP submission, fetch-plus-redirect, or Live actions according to the selected architecture.

Do not intercept multipart file uploads unless the upload lifecycle explicitly supports them.

# 16. Client Navigation State Machine

Implement a formal navigation state machine:

```text
idle
    ↓
planning
    ↓
prefetching
    ↓
fetching
    ↓
validating
    ↓
preloading-assets
    ↓
before-leave
    ↓
unmounting
    ↓
committing-head
    ↓
committing-dom
    ↓
hydrating
    ↓
mounting-modules
    ↓
restoring-focus-scroll
    ↓
committing-history
    ↓
ready
```

Failure states should include:

```text
aborted
superseded
rejected
asset-failed
module-failed
commit-failed
hydration-failed
rollback-failed
fallback-reload
```

Requirements:

* one navigation generation at a time;
* an `AbortController` per navigation;
* new navigation aborts the obsolete one;
* stale responses cannot commit;
* stale modules must be disposed;
* history must not commit before navigation succeeds;
* current page must remain usable when pre-commit work fails;
* partial DOM commits require rollback or intentional full reload;
* every state transition is observable;
* cleanup is idempotent.

# 17. Transactional Page Commit

Implement navigation as a transaction.

A recommended sequence is:

```text
1. Resolve destination descriptor.
2. Validate navigation policy.
3. Abort obsolete navigation.
4. Fetch or reuse prefetched response.
5. Validate protocol/build/layout compatibility.
6. Begin destination asset transaction.
7. Preload mandatory styles/modules.
8. Run outgoing beforeLeave.
9. Unmount outgoing page controller.
10. Commit destination head.
11. Commit layout/regions/outlet DOM.
12. Hydrate Reactive content.
13. Discover/mount Live components.
14. Mount page modules.
15. Wait for required readiness conditions.
16. Release outgoing page assets.
17. Commit history.
18. Restore focus and scroll.
19. Emit ready/success.
```

Do not remove the current page before the destination is ready enough to commit safely.

# 18. DOM Commit Strategy

Select and document a DOM update strategy.

Support:

* target replacement;
* keyed morphing;
* layout replacement;
* named region updates;
* permanent nodes;
* ignored nodes;
* client-owned islands;
* Live component boundaries;
* Editor boundaries;
* custom-element boundaries.

Protect:

* focused inputs;
* input values;
* checkbox/radio state;
* selected options;
* text selection;
* contenteditable selection;
* scroll containers;
* media playback;
* open dialogs;
* custom elements.

Do not use a global `innerHTML` replacement without lifecycle cleanup.

Do not execute scripts merely because they appeared in server-rendered HTML.

# 19. Head Reconciliation

Create deterministic head ownership.

Manage page-specific:

* title;
* description;
* canonical link;
* Open Graph metadata;
* stylesheet links;
* modulepreload links;
* preload links;
* page-specific style nodes where allowed;
* selected structured-data nodes where allowed.

Preserve shell-owned:

* charset;
* viewport;
* import map;
* CSRF metadata;
* core styles;
* core scripts;
* CSP metadata;
* application shell metadata.

Every managed node must have a stable identity.

Do not remove unmanaged application head nodes.

Inline scripts must remain disabled by default.

Production must require CSP-compatible behavior.

# 20. RawNode Reactive Integration

The dedicated SDSPA runtime owns navigation.

RawNode Reactive should:

* detect SDSPA ownership;
* avoid installing a competing page router;
* hydrate committed server-rendered markup;
* mount page-level Reactive controllers;
* dispose outgoing page controllers;
* abort stale hydration;
* use page-scoped runtime ownership;
* expose cleanup exactly once.

Reuse current Reactive runtime scopes and asset transactions.

Define the event or adapter contract explicitly.

A successful SDSPA commit should provide sufficient context:

```js
{
  navigationId,
  url,
  target,
  root,
  page,
  state,
  signal,
  assets,
  modules,
}
```

Reactive hydration must not begin until the DOM commit is complete.

Final SDSPA readiness must not be emitted until required Reactive hydration completes.

# 21. RawNode Live Integration

RawNode Live may exist inside an SDSPA page.

After a page commit:

* discover newly inserted Live components;
* preserve persistent Live components;
* dispose removed Live components;
* avoid duplicate connection creation;
* avoid duplicate listeners;
* avoid re-registering global Live routes;
* restore authorized rooms where required;
* prevent Live from owning full-page navigation when SDSPA is canonical.

`Router.liveSpa()` must continue to work.

Live page state and SDSPA page state must remain distinct.

# 22. RawNode Editor Integration

SDSPA must recognize Editor-owned regions.

When navigating away:

* request Editor cleanup;
* flush or preserve pending operations according to Editor policy;
* abort stale work;
* warn or block when unsaved work requires confirmation.

When staying on the same page:

* do not morph the active Editor canvas;
* preserve selection;
* preserve composition;
* preserve client ownership.

# 23. HTTP, Unified, WebSocket, TCP, and UDP Boundaries

The SDSPA navigation transport is HTTP.

Use the existing RawNode HTTP server and Unified Server.

Do not create another listener.

WebSocket may be used for optional capabilities such as:

* server-driven invalidation;
* realtime page notifications;
* Live components;
* background data refresh;
* deployment/build update notification.

WebSocket is not required for ordinary SDSPA navigation.

TCP and UDP should not be introduced into the browser navigation path.

They may be used only for clearly justified internal server-to-server infrastructure.

`ServeCommand` must remain the explicit owner of network startup.

Resolving or diagnosing SDSPA must not start a server.

# 24. Navigation Interception

Link interception must ignore:

* external origins;
* `target="_blank"`;
* downloads;
* modifier-key clicks;
* non-left clicks;
* `mailto:`;
* `tel:`;
* fragments when ordinary anchor behavior is intended;
* links explicitly marked for full navigation;
* denied paths;
* API paths;
* internal diagnostic paths;
* authentication flows requiring full reload;
* incompatible build destinations.

Form interception must respect:

* method;
* encoding;
* file inputs;
* submitter;
* validation;
* CSRF;
* redirects;
* explicit opt-out;
* server errors.

# 25. Prefetch

Implement bounded prefetching.

Support strategies such as:

```text
none
intent
hover
focus
visible
immediate
manual
```

Requirements:

* same-origin only;
* navigation-policy validation;
* bounded cache;
* bounded concurrent requests;
* cancellation;
* network-awareness;
* data-saver awareness;
* no prefetch of mutation endpoints;
* no cache leak between users or tenants;
* build-ID validation;
* reuse on navigation;
* expiration;
* metrics.

Prefetch may fetch HTML and preload assets, but it must not mount page modules before navigation.

# 26. Page Cache and History

Support a bounded page cache where safe.

Define cache modes:

```text
none
memory
private
revalidate
snapshot
```

Cache keys must account for relevant context such as:

* full URL;
* locale;
* tenant;
* workspace;
* authenticated scope;
* build ID;
* protocol version.

Do not cache sensitive pages across users.

History entries should store bounded metadata such as:

```js
{
  url,
  navigationId,
  scroll,
  focus,
  pageId,
  layoutId,
  buildId,
  cacheKey,
}
```

Do not store unbounded full documents in `history.state`.

Back/forward behavior must be deterministic.

# 27. Scroll and Focus

Support:

* top-on-navigation;
* preserve current scroll;
* saved history scroll;
* anchor scroll;
* per-container scroll;
* opt-out regions;
* reduced-motion preference.

Focus behavior should:

* move focus to the configured page target after navigation;
* preserve focus for region-only updates where appropriate;
* avoid stealing focus during background refresh;
* announce the new page title;
* restore history focus where safe;
* respect autofocus only after required assets and modules are ready.

# 28. Accessibility

Target WCAG 2.2 AA.

Provide:

* navigation progress semantics;
* polite live announcements;
* page-title announcements;
* focus management;
* keyboard-compatible links and forms;
* reduced-motion support;
* meaningful failure messages;
* no hidden focus loss;
* no duplicate announcements;
* proper `aria-busy`;
* restored landmark structure;
* working skip links.

# 29. Security

Perform a formal SDSPA threat model.

Protect against:

* cross-origin navigation;
* open redirects;
* arbitrary target selectors;
* arbitrary layout selectors;
* arbitrary module imports;
* arbitrary script execution;
* inline script injection;
* unsafe head HTML;
* unsafe URLs;
* prototype pollution in response manifests;
* oversized response manifests;
* oversized HTML;
* deep JSON;
* stale-response races;
* cache poisoning;
* tenant cache leakage;
* CSRF;
* unauthorized route prefetch;
* sensitive diagnostics;
* secret leakage;
* CSP nonce loss;
* integrity stripping;
* redirect loops;
* malicious page-module lifecycle exports.

Production defaults must:

* enforce same-origin navigation;
* validate allowed prefixes;
* enforce denied paths;
* reject unknown protocol versions;
* reject incompatible build IDs;
* reject unsafe module URLs;
* disable inline scripts;
* redact diagnostics;
* bound every queue and cache.

# 30. Error Handling and Fallback

Define explicit error categories:

```text
SDSPA_CONFIGURATION_ERROR
SDSPA_NAVIGATION_DENIED
SDSPA_REQUEST_ABORTED
SDSPA_REQUEST_TIMEOUT
SDSPA_PROTOCOL_MISMATCH
SDSPA_BUILD_MISMATCH
SDSPA_LAYOUT_MISMATCH
SDSPA_TARGET_MISSING
SDSPA_RESPONSE_INVALID
SDSPA_ASSET_FAILED
SDSPA_MODULE_FAILED
SDSPA_HYDRATION_FAILED
SDSPA_COMMIT_FAILED
SDSPA_ROLLBACK_FAILED
SDSPA_HISTORY_FAILED
SDSPA_REDIRECT_INVALID
```

Fallback policies may include:

```text
stay-on-current-page
show-error-boundary
retry
hard-navigate
hard-reload
```

Hard navigation must be intentional and observable.

Do not use automatic hard reload as the ordinary success path.

Track every fallback reload as a failure metric.

# 31. Configuration

Create one coherent `config/sdspa.js`.

Reconcile all existing settings, including:

```text
enabled
layout
target
layoutTarget
layoutOnSpa
morph
preserveScroll
titleStrategy
regions
middleware
protocol
head
navigation
history
scroll
client
lifecycle
assets
prefetch
cache
security
diagnostics
metrics
trace
compatibility
```

Every configuration key must:

* be normalized once;
* have an environment override where appropriate;
* have a documented type;
* have a safe default;
* be included in config schema;
* be redacted where sensitive;
* be consumed by runtime code;
* have a test.

Do not retain dead configuration.

Do not silently drop `lifecycle`, `assets`, or `trace` configuration.

# 32. Service Provider

The canonical `SdspaServiceProvider` must bind at least the appropriate services such as:

```text
sdspa
sdspa.manager
sdspa.config
sdspa.settings
sdspa.manifest
sdspa.middleware
sdspa.protocol
sdspa.assets
sdspa.security
sdspa.metrics
sdspa.health
sdspa.diagnostics
```

The exact binding surface must follow Foundation conventions.

Requirements:

* `register()` performs no network I/O;
* `boot()` registers middleware, aliases, diagnostics, and route integrations;
* no transport is started;
* no watcher starts during finite console commands;
* no browser asset is copied synchronously in a hot path;
* teardown is idempotent;
* duplicate provider registration does not create duplicate managers or middleware;
* all aliases resolve to the same canonical instances;
* diagnostics routes are disabled in production unless explicitly enabled and authorized.

# 33. Package and Import Surfaces

Add canonical server exports such as:

```text
rawnode/sdspa
rawnode/sdspa/protocol
rawnode/sdspa/server
rawnode/sdspa/testing
rawnode/sdspa/config
```

and framework imports such as:

```text
#sdspa
#sdspa/*
```

Add browser import-map aliases for the SDSPA client.

Preserve:

```text
#routes/http
Router.sdspa()
existing SDSPA headers
RawNode.sdspa
```

Convert prior server SDSPA locations into compatibility re-exports.

Do not expose an API in type declarations that does not exist at runtime.

# 34. Public Client API

Provide a stable client API similar to:

```js
const sdspa = RawNode.sdspa;

await sdspa.start();

await sdspa.navigate('/dashboard');

await sdspa.prefetch('/reports');

sdspa.on('navigation:ready', callback);

sdspa.snapshot();

await sdspa.stop();
```

The exact API must be derived from current conventions.

Support:

* `start()`;
* `stop()`;
* `navigate()`;
* `prefetch()`;
* `reload()`;
* `back()`;
* `forward()`;
* event subscription;
* diagnostics;
* runtime snapshot;
* current navigation;
* current page;
* current layout;
* current assets.

Boot must be idempotent.

Stop must be idempotent.

Repeated script inclusion must not install duplicate listeners.

# 35. Lifecycle Events

Define one versioned event contract.

Possible events include:

```text
rawnode:sdspa:booting
rawnode:sdspa:ready
rawnode:sdspa:navigation:start
rawnode:sdspa:navigation:fetch
rawnode:sdspa:navigation:response
rawnode:sdspa:assets:planning
rawnode:sdspa:assets:ready
rawnode:sdspa:page:before-leave
rawnode:sdspa:page:unmounted
rawnode:sdspa:dom:before-commit
rawnode:sdspa:dom:committed
rawnode:sdspa:page:hydrated
rawnode:sdspa:page:mounted
rawnode:sdspa:navigation:ready
rawnode:sdspa:navigation:abort
rawnode:sdspa:navigation:error
rawnode:sdspa:fallback
rawnode:sdspa:stopped
```

Preserve current compatibility events where required.

Document:

* ordering;
* payload;
* cancellation behavior;
* whether the event is pre-commit or post-commit;
* whether handlers are awaited;
* error policy.

Do not dispatch success before required assets and page modules are ready.

# 36. Observability

Implement metrics such as:

```text
rawnode_sdspa_navigation_total
rawnode_sdspa_navigation_duration_ms
rawnode_sdspa_fetch_duration_ms
rawnode_sdspa_response_bytes
rawnode_sdspa_asset_plan_duration_ms
rawnode_sdspa_asset_load_duration_ms
rawnode_sdspa_asset_failures_total
rawnode_sdspa_module_mount_duration_ms
rawnode_sdspa_module_failures_total
rawnode_sdspa_dom_commit_duration_ms
rawnode_sdspa_hydration_duration_ms
rawnode_sdspa_history_restore_duration_ms
rawnode_sdspa_navigation_aborted_total
rawnode_sdspa_navigation_superseded_total
rawnode_sdspa_protocol_mismatch_total
rawnode_sdspa_build_mismatch_total
rawnode_sdspa_layout_switch_total
rawnode_sdspa_fallback_reload_total
rawnode_sdspa_prefetch_total
rawnode_sdspa_prefetch_hit_total
rawnode_sdspa_cache_hit_total
rawnode_sdspa_active_assets
rawnode_sdspa_active_page_modules
rawnode_sdspa_listener_count
```

Avoid high-cardinality labels such as:

* full URL;
* user ID;
* tenant ID;
* request ID;
* asset URL;
* navigation ID.

Use those in structured logs and traces instead.

# 37. Trace Timeline

Provide bounded development traces showing:

```text
navigation requested
request sent
response received
protocol validated
asset graph resolved
style loaded
module imported
outgoing page unmounted
head committed
DOM committed
Reactive hydrated
Live mounted
page controller mounted
history committed
focus restored
navigation ready
```

Expose:

```js
RawNode.sdspa.trace();
RawNode.sdspa.snapshot();
```

or the current architectural equivalent.

Trace history must be bounded and disabled or redacted in production by default.

# 38. Diagnostics and Console

Preserve existing diagnostics routes where appropriate.

Add or improve commands such as:

```bash
node raw sdspa:doctor
node raw sdspa:routes
node raw sdspa:manifest
node raw sdspa:assets
node raw sdspa:config
node raw sdspa:trace
node raw sdspa:verify
node raw sdspa:benchmark
node raw make:sdspa-page Dashboard
node raw make:sdspa-layout Dashboard
node raw make:sdspa-module Dashboard
```

Use only commands actually implemented in the final system.

`sdspa:doctor` should inspect:

* provider bindings;
* route manifest;
* layout identities;
* import-map aliases;
* client asset path;
* shell build ID;
* page modules;
* missing assets;
* conflicting assets;
* missing targets;
* duplicate navigation owners;
* lifecycle configuration;
* CSP compatibility;
* production safety;
* cache variation;
* protocol compatibility.

Finite commands must not start:

* HTTP;
* WebSocket;
* TCP;
* UDP;
* Unified;
* watchers;
* background workers.

Machine-readable output must remain valid JSON.

# 39. Required Tests

Use `node:test`, existing RawNode Test utilities, first-party fake DOM helpers, and first-party HTTP test infrastructure only.

Do not install:

* Playwright;
* Puppeteer;
* Cypress;
* JSDOM;
* happy-dom;
* a third-party SPA router;
* a third-party asset loader.

## Unit tests

Cover:

1. request detection;
2. header aliases;
3. query aliases;
4. protocol negotiation;
5. response manifest;
6. payload parsing;
7. layout identity;
8. route manifest;
9. asset descriptor validation;
10. dependency ordering;
11. cycle rejection;
12. asset ownership;
13. asset transaction commit;
14. asset transaction rollback;
15. module lifecycle;
16. duplicate module prevention;
17. idempotent unmount;
18. configuration normalization;
19. compatibility profiles;
20. security policy.

## Server integration tests

Cover:

1. direct full-document render;
2. SDSPA reduced render;
3. `Vary` headers;
4. page-module propagation;
5. asset-manifest propagation;
6. build-ID propagation;
7. trace-ID propagation;
8. same-layout component response;
9. different-layout response;
10. redirect;
11. unauthorized response;
12. validation error;
13. 404;
14. 500;
15. cache headers;
16. view rendering;
17. Live adapter;
18. plain-view adapter;
19. controller adapter.

## Browser-runtime tests

Cover:

1. boot exactly once;
2. initial direct load;
3. link interception;
4. modifier-key bypass;
5. external-link bypass;
6. form interception;
7. navigation cancellation;
8. stale-response rejection;
9. style readiness;
10. style failure;
11. module import;
12. module mount;
13. module unmount;
14. module failure;
15. duplicate-script prevention;
16. head reconciliation;
17. layout switch;
18. region update;
19. permanent region;
20. Reactive island;
21. Live component region;
22. Editor-owned region;
23. history push;
24. history replace;
25. popstate;
26. scroll restoration;
27. focus restoration;
28. accessibility announcement;
29. prefetch;
30. cache hit;
31. offline failure;
32. hard-navigation fallback;
33. complete teardown.

# 40. Mandatory First-Load Regression Tests

Create dedicated tests proving that the reported defect is fixed.

For each representative route:

1. launch a fresh browser context;
2. navigate directly to the route;
3. do not refresh;
4. assert required CSS is applied using computed styles;
5. assert required ESM page module mounted;
6. assert page controller mounted;
7. assert required images or widgets initialized;
8. assert final ready event fired;
9. assert no asset error occurred;
10. assert no full reload occurred.

Then test:

```text
Page A → Page B
Page B → Page C
Page C → Page A
Back
Forward
Same route with different parameters
Same layout
Different layout
Slow network
Cached assets
Uncached assets
```

Assertions must include:

* page module mount count is exactly one;
* outgoing cleanup count is exactly one;
* core runtime is not reloaded;
* no duplicate link listeners exist;
* no duplicate history handlers exist;
* required CSS is ready before final page-ready;
* no manual refresh is required.

# 41. Real-Browser Validation

This problem involves native browser asset, module, history, CSS, and lifecycle behavior.

A fake DOM is insufficient by itself.

Create a zero-dependency browser acceptance harness.

When a Chromium-compatible browser is installed, control it through Chrome DevTools Protocol using primitive Node.js and RawNode WebSocket capabilities.

Do not install browser automation packages.

Validate at least:

* Chromium;
* Firefox manually where no first-party automation is available;
* Safari manually;
* mobile Safari;
* mobile Chrome.

Clearly distinguish:

* executed and passed;
* source-verified only;
* manual validation required;
* external environment required.

Do not claim browser validation passed without executing it.

# 42. Performance Validation

Measure:

* full initial HTML render;
* initial asset readiness;
* client boot;
* first SDSPA navigation;
* cached navigation;
* uncached navigation;
* asset transaction duration;
* CSS readiness duration;
* module import duration;
* page mount duration;
* DOM commit duration;
* Reactive hydration duration;
* Live discovery duration;
* history restoration;
* memory after 100 navigations;
* listener count after 100 navigations;
* active asset count;
* cache size;
* event-loop delay.

Test:

```text
small page
large page
many styles
many modules
large layout
many regions
1,000 links
rapid repeated navigation
slow network
failed asset
```

Requirements:

* no unbounded cache;
* no unbounded trace history;
* no unbounded asset records;
* no unbounded listeners;
* no repeated core script execution;
* no full-document parsing work when a structured response makes it unnecessary;
* cooperative scheduling for large commits.

# 43. Phased Implementation

Deliver complete vertical phases.

## Phase 0 — Reproduction and Canonicalization

* reproduce the first-load defect;
* identify canonical server and browser paths;
* identify duplicate navigation owners;
* create compatibility manifest;
* establish baseline tests and traces;
* document confirmed root causes.

## Phase 1 — Dedicated Module Extraction

* create `src/sdspa/`;
* move canonical protocol, manager, manifest, middleware, and contracts;
* add compatibility re-exports;
* update provider imports;
* update package exports and aliases;
* preserve all current routes.

## Phase 2 — Asset and Lifecycle Transaction

* route/page asset declarations;
* explicit page modules;
* Reactive AssetManager integration;
* asset dependency graph;
* style readiness;
* module lifecycle;
* rollback;
* first-load regression fix.

## Phase 3 — Navigation, Layout, and History

* state machine;
* cancellation;
* layout compatibility;
* transactional DOM commits;
* head reconciliation;
* history;
* scroll;
* focus;
* prefetch;
* cache.

## Phase 4 — Framework Integrations

* Reactive passive hydration;
* Live discovery;
* Editor ownership;
* Auth and Access;
* Events;
* Cache;
* Unified integration;
* diagnostics.

## Phase 5 — Enterprise Hardening

* security;
* CSP;
* metrics;
* traces;
* health;
* CLI;
* types;
* browser harness;
* benchmarks;
* compatibility validation.

Do not return incomplete fragments from all phases.

When the entire implementation is too large for one response, fully complete the earliest unfinished phase and provide exact contracts for later phases.

# 44. Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical Runtime Map**
2. **Confirmed Reproduction of the First-Load Asset Defect**
3. **Root-Cause Analysis**
4. **Current Public and Compatibility Contracts**
5. **Architecture Decision Records**
6. **Complete Proposed Directory Structure**
7. **Canonical SDSPA Ownership Model**
8. **Server Page and Route Contracts**
9. **Protocol vNext**
10. **Layout, Shell, Region, and Build Identity**
11. **Asset and Page-Module Architecture**
12. **RawNode Reactive Asset Integration**
13. **Client Navigation State Machine**
14. **Transactional DOM, Head, and History Commit**
15. **RawNode View and Import-Map Integration**
16. **RawNode Reactive Integration**
17. **RawNode Live Integration**
18. **RawNode Editor Integration**
19. **HTTP, Unified, and Optional Realtime Integration**
20. **Security and Authorization**
21. **Caching, Prefetch, Offline, and Fallback**
22. **Accessibility and Mobile Behavior**
23. **Metrics, Health, Tracing, and Diagnostics**
24. **Console, Package Exports, Import Aliases, and Types**
25. **Complete Implementation**
26. **Complete Unit and Integration Tests**
27. **Real-Browser Regression Harness**
28. **Performance and Memory Validation**
29. **Migration and Backward Compatibility**
30. **Run and Verification Procedure**
31. **Final Acceptance Checklist**

Do not begin with code.

First prove which implementations are active and why the current first-load behavior fails.

# 45. Mandatory Code-Change Protocol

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

# 46. Overlay Deliverable

When practical, produce a complete additive overlay:

```text
rawnode-sdspa-enterprise/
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

The installer must support:

```bash
node install.mjs --root=/path/to/rawnode
node install.mjs --root=/path/to/rawnode --apply

node rollback.mjs --root=/path/to/rawnode
node rollback.mjs --root=/path/to/rawnode --apply
```

Requirements:

* dry-run by default;
* backups before modification;
* SHA-256 manifest;
* conflict detection;
* no overwrite without `--apply`;
* syntax verification;
* relative-import verification;
* package-export verification;
* import-map verification;
* tests;
* rollback;
* no external dependencies.

# 47. Final Acceptance Criteria

The implementation is complete only when:

1. `src/sdspa/` is the canonical server module.
2. Old SDSPA server paths delegate to the canonical module.
3. There is one canonical browser SDSPA runtime.
4. There is one navigation owner.
5. Reactive does not install a competing full-page router.
6. Live does not install a competing navigation fetcher.
7. Existing `Router.sdspa()` routes still work.
8. Existing `Router.spa()` routes still work.
9. Existing `Router.liveSpa()` routes still work.
10. Existing version-2 request aliases remain readable.
11. Existing SDSPA headers remain compatible.
12. Direct route entry works without refresh.
13. First SDSPA navigation works without refresh.
14. Every required stylesheet is ready before final page readiness.
15. Every required page module mounts on the first visit.
16. Page modules mount exactly once.
17. Outgoing page modules unmount exactly once.
18. Core scripts do not re-execute on page navigation.
19. Classic compatibility scripts do not execute twice.
20. Page modules do not depend on `DOMContentLoaded`.
21. Import maps are available before dependent modules.
22. Import maps are not unsafely replaced during navigation.
23. Page-module metadata is propagated through every rendering path.
24. Asset metadata is propagated through every rendering path.
25. `config/sdspa.js` lifecycle settings are consumed.
26. `config/sdspa.js` asset settings are consumed.
27. `config/sdspa.js` tracing settings are consumed.
28. No documented configuration key is silently dropped.
29. Full-document and SDSPA responses describe the same page requirements.
30. Same-layout navigation preserves the shell.
31. Different-layout navigation changes the shell safely.
32. Component-only responses are used only with compatible layouts.
33. Layout build mismatches trigger defined behavior.
34. Import-map build mismatches trigger defined behavior.
35. Stale navigation responses cannot commit.
36. Superseded hydration cannot mount.
37. Aborted page modules are cleaned up.
38. Failed asset transactions roll back.
39. History commits only after successful navigation.
40. Back navigation restores correct content.
41. Forward navigation restores correct content.
42. Scroll restoration works.
43. Focus restoration works.
44. Page-title announcements work.
45. Persistent regions remain mounted.
46. Named regions update correctly.
47. Reactive islands remain client-owned.
48. Live components retain correct ownership.
49. Editor canvases are not blindly morphed.
50. Head reconciliation preserves core nodes.
51. CSP nonces are preserved.
52. Inline scripts remain disabled in production by default.
53. Arbitrary response scripts cannot execute.
54. Arbitrary response module paths cannot be imported.
55. Navigation is same-origin by default.
56. Redirects are validated.
57. Prefetch is bounded.
58. Page cache is bounded.
59. Asset records are bounded.
60. Trace history is bounded.
61. No duplicate link listener exists.
62. No duplicate form listener exists.
63. No duplicate popstate listener exists.
64. No duplicate page controller exists.
65. No duplicate Reactive hydration exists.
66. No duplicate Live discovery exists.
67. Teardown is idempotent.
68. No timer leak remains.
69. No observer leak remains.
70. No listener leak remains.
71. No module-cleanup leak remains.
72. No asset-owner leak remains.
73. No `MaxListenersExceededWarning` occurs.
74. Finite SDSPA console commands start no network transport.
75. `node raw serve` remains the explicit server-start owner.
76. Diagnostics redact sensitive information.
77. Machine-readable console output is valid JSON.
78. Type declarations match runtime exports.
79. Source checks pass.
80. Import checks pass.
81. Package export checks pass.
82. Import-map checks pass.
83. Unit tests pass.
84. integration tests pass.
85. first-load regression tests pass.
86. real-browser validation status is reported honestly.
87. performance measurements are reproducible.
88. no external npm dependency is introduced.
89. no current working SDSPA feature is silently removed.
90. no manual browser refresh is required for correct page initialization.

The final result should establish **RawNode SDSPA** as a genuine server-driven application platform:

```text
server-authoritative
layout-aware
asset-correct
module-lifecycle-aware
Reactive-compatible
Live-compatible
build-free
zero-dependency
secure
observable
cancelable
cache-aware
history-correct
first-load-correct
production-ready
enterprise-ready
```

It must not merely make navigation appear faster.

It must guarantee that every server-driven page is structurally, visually, and behaviorally complete the first time it is reached.
