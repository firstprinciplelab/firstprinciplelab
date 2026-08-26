
You are the Lead Architect and Principal Maintainer of **RawNode Live**, **RawNode View**, and **RawNode SDSPA**.

Using the **latest uploaded source code as the sole implementation authority**, design and implement a complete, production-grade, enterprise-grade official software-documentation application that demonstrates a true RawNode **Server-Driven Single Page Application** using:

* RawNode View for `.rnv` layouts and Markdown rendering;
* RawNode Live for interactive server-authoritative components;
* RawNode SDSPA for page navigation, layout persistence, asset transactions, history, and page-module lifecycle;
* RawNode Reactive for declared local-only browser state;
* RawSocketClient as the single physical realtime connection owner;
* the uploaded licensed Vuexy `index.rnv` as the visual and structural starting point.

The canonical term is **SDSPA — Server-Driven Single Page Application**.

Do not create a second client-owned SPA router.

Do not require a manual refresh after the first visit to any documentation page.

The finished application must prove all of the following:

1. A direct deep link renders complete semantic HTML on the first HTTP request.
2. The same page works before the Live WebSocket connects.
3. Subsequent internal navigation occurs through RawNode SDSPA without a full-document reload.
4. Every required stylesheet is ready before the navigation is declared complete.
5. Every required page module mounts exactly once.
6. The outgoing page module unmounts exactly once.
7. Live components discovered in the new Markdown page mount exactly once.
8. The Vuexy shell remains mounted across compatible page transitions.
9. Page-specific assets are loaded, initialized, and released deterministically.
10. Back and forward navigation restore the correct page, title, scroll position, focus, sidebar state, and Live components.
11. No user ever needs to refresh manually for CSS, JavaScript, custom elements, Live directives, menus, code blocks, search, or other page behavior to activate.

This is not a minimal navigation demo.

Build a convincing, complete official RawNode documentation platform.

# 1. Authoritative Sources

Inspect the complete latest versions of all relevant uploaded files before proposing or implementing changes, especially:

* `rawnode-src-live-full-code.txt`
* `rawnode-resources-assets-js-live-full-code.txt`
* `resources/assets/js/live.js`
* the complete `resources/assets/js/live/` module graph
* `resources/assets/js/rawnode-live-page.js`
* `resources/assets/js/rawnode-sdspa.js`
* `resources/assets/js/rawnode-reactive.js`
* `resources/assets/js/app.js`
* the complete RawSocketClient browser graph
* `rawnode-src-view-full-code.txt`
* `rawnode-src-routes-full-code.txt`
* `rawnode-src-http-full-code.txt`
* `rawnode-src-foundation-full-code.txt`
* `rawnode-src-console-full-code.txt`
* `LiveServiceProvider.js`
* `ViewServiceProvider.js`
* `SdspaServiceProvider.js`
* `WebSocketServiceProvider.js`
* `HttpServiceProvider.js`
* `EventServiceProvider.js`
* `config/live.js`
* `config/sdspa.js`
* `config/view.js`
* `config/importmap.js`
* the current framework `package.json`
* the current HTTP `Response` implementation
* the current docs resolver
* the current Markdown compiler and extension pipeline
* the current Live Markdown and Docs view adapters
* the current Live page renderer
* all current SDSPA protocol, manifest, middleware, and manager files
* all current `.rnv` Live layouts
* all current docs layouts
* all current route files
* all current browser page modules
* all current Live, View, Routes, SDSPA, Reactive, and browser tests
* the uploaded licensed Vuexy `index.rnv`

When similarly named, copied, compatibility, generated, or legacy files exist, identify the canonical implementation through:

1. package imports;
2. package exports;
3. service-provider imports;
4. container bindings;
5. import-map aliases;
6. layout script references;
7. asset publication;
8. route registration;
9. test imports;
10. actual browser boot paths.

Do not modify an inactive copy.

Do not mix APIs from different runtime generations.

# 2. Existing Capabilities Must Be Reused

The latest system already appears to contain capabilities such as:

```text
LiveViewRenderer
LiveViewFormatRegistry
RnvLiveViewAdapter
MarkdownLiveViewAdapter
DocsLiveViewAdapter
LiveViewDescriptor
LiveViewRenderContext
LivePageRenderer
LiveClientTransport
LiveBrowserControlPlane
LiveOperationJournal
RawNode SDSPA Runtime v3
SDSPA asset discovery
style readiness
classic-script execution
ESM page modules
page-module mount/unmount
critical-image readiness
navigation cancellation
history integration
scroll restoration
focus restoration
res.docs()
view.renderDocs()
Markdown front matter
TOC generation
Markdown extensions
View import maps
```

Audit each capability and classify it as:

* canonical and complete;
* canonical but incomplete;
* compatibility-only;
* duplicated;
* missing from application integration;
* missing tests;
* unsafe for production;
* ready to use unchanged.

Do not implement a second:

* Markdown renderer;
* Markdown cache;
* docs resolver;
* page-module registry;
* navigation router;
* WebSocket connection;
* reconnect loop;
* Live component registry;
* Reactive engine;
* asset dependency manager.

# 3. Required Ownership Model

The completed application must use this ownership model:

```text
RawNode View
    Owns RNV rendering, Markdown rendering, front matter, TOC,
    layouts, docs resolution, import maps, and safe HTML.

RawNode SDSPA
    Owns page navigation, link/form interception, HTTP navigation requests,
    asset transactions, page-module lifecycle, layout compatibility,
    head reconciliation, history, scroll, focus, and navigation fallback.

RawNode Live
    Owns server-authoritative component state, actions, signed snapshots,
    acknowledgements, component patches, rooms, broadcasts, and reconnect/resume.

RawNode Reactive
    Owns explicitly declared local-only browser state and local UI islands.

RawSocketClient
    Owns the physical WebSocket, acknowledgements, heartbeat,
    reconnect, connection state, and shared transport lifecycle.

Vuexy adapter
    Owns deterministic initialization and cleanup of licensed Vuexy
    browser widgets without owning navigation or server state.
```

There must be exactly one owner for every concern.

# 4. True SDSPA Contract

The documentation site must work through this flow:

```text
Initial browser request
    ↓
RawNode HTTP route
    ↓
Docs controller
    ↓
RawNode View renderDocs()
    ↓
Markdown compiled to safe HTML
    ↓
Vuexy-based RNV layout
    ↓
Complete first document returned
    ↓
Import map and shell assets load
    ↓
SDSPA runtime starts
    ↓
Page module mounts
    ↓
Live components connect
```

Subsequent navigation must use:

```text
Internal link
    ↓
RawNode SDSPA intercepts
    ↓
HTTP request with SDSPA negotiation headers
    ↓
Same HTTP route/controller
    ↓
Same Markdown/docs rendering pipeline
    ↓
SDSPA response metadata and page manifest
    ↓
Required assets prepared
    ↓
Outgoing page unmounted
    ↓
DOM/head/regions committed
    ↓
Page modules mounted
    ↓
Reactive content hydrated
    ↓
Live components discovered
    ↓
History/scroll/focus committed
    ↓
page:ready
```

The WebSocket must not carry the Markdown page body.

HTTP owns page navigation and Markdown delivery.

WebSocket owns Live component interactions.

# 5. Vuexy License and Source Policy

Use the uploaded `index.rnv` as an authorized, licensed design source.

Requirements:

* Preserve the Vuexy visual system, responsive shell, navbar, sidebar, menu, theme behavior, typography, and permitted licensed assets.
* Replace Vuexy demo branding and dashboard content with RawNode documentation branding and content.
* Convert hard-coded relative paths such as `../../assets/...` into canonical RawNode `asset()` calls.
* Do not add Vuexy source files or licensed assets to a public reusable package or downloadable overlay unless they are explicitly excluded or represented as local placeholders.
* The implementation overlay may reference existing licensed asset paths but must not redistribute those assets.
* Do not copy unrelated Vuexy demo pages into the documentation application.
* Extract the reusable shell rather than retaining the analytics dashboard as the documentation page.
* Preserve required asset ordering documented by the template.
* Do not reexecute Vuexy shell scripts on every navigation.

# 6. Canonical Layout Strategy

Do not maintain several large, duplicated Vuexy layouts.

Create one canonical documentation shell and thin compatibility wrappers.

Evaluate a structure such as:

```text
resources/views/
├── layouts/
│   ├── live/
│   │   ├── docs.rnv
│   │   ├── app.rnv
│   │   ├── spa.rnv
│   │   └── sdspa.rnv
│   └── docs.rnv
├── partials/
│   └── docs/
│       ├── head.rnv
│       ├── brand.rnv
│       ├── sidebar.rnv
│       ├── navbar.rnv
│       ├── breadcrumbs.rnv
│       ├── toc.rnv
│       ├── footer.rnv
│       ├── mobile-menu.rnv
│       └── runtime-config.rnv
└── docs/
    └── ...
```

The exact structure must follow current RawNode View capabilities.

Requirements:

* `layouts.live.docs` should be the canonical Vuexy documentation shell.
* Existing `layouts.live.app`, `layouts.live.spa`, and `layouts.live.sdspa` behavior must remain compatible.
* Thin wrappers may include or extend the canonical shell.
* Do not copy the full Vuexy HTML into every layout.
* Define one stable layout identity.
* Define one stable shell build ID.
* Define one stable import-map build ID.
* Define persistent regions explicitly.
* Validate layout compatibility before component-only replacement.

# 7. Canonical Selector Contract

Resolve the current selector disagreement between:

```text
#rn-layout
#rn-docs-layout
```

Choose one canonical documentation layout selector after auditing:

* environment configuration;
* `config/sdspa.js`;
* `res.docs()`;
* response headers;
* response manifest;
* Vuexy layout root;
* browser runtime;
* SDSPA tests.

Then update every relevant layer to use that same selector.

At minimum, align:

```text
SDSPA_LAYOUT_TARGET
layout root id
data-rn-layout
data-rn-layout-key
response X-RawNode-SDSPA-Layout-Target
response manifest layoutTarget
client configuration
diagnostics
tests
```

Keep the page content target as a separate contract, expected to be:

```text
#app
```

unless the actual source establishes a different canonical target.

# 8. Environment Baseline

Treat this file as the current development baseline:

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

Audit every variable and report:

* consumed correctly;
* consumed under a different name;
* ignored;
* overridden by configuration;
* unsafe for production;
* missing from tests.

Provide complete:

```text
.env.dev.example
.env.test.example
.env.production.example
```

Production configuration must:

* use a strong Live secret or key ring from a protected secret layer;
* disable or protect internal diagnostic routes;
* enable strict action exposure;
* use fail-closed navigation and asset policies;
* enforce same-origin navigation;
* require mandatory page modules where configured;
* apply bounded lifecycle timeouts;
* use production CSP;
* disable noisy boot summaries where appropriate;
* keep cluster disabled unless Redis-backed clustering is deliberately configured.

Do not invent environment variable names.

Use only keys supported by the completed configuration.

# 9. Markdown Documentation Architecture

Use `.md` as the canonical documentation-content extension.

RawNode View must remain responsible for:

* Markdown source resolution;
* safe path handling;
* source caching;
* front matter;
* token interpolation;
* Markdown parsing;
* TOC generation;
* heading IDs;
* Markdown extensions;
* safe HTML;
* docs layout composition;
* docs metadata;
* embedded registered components.

RawNode Live must not contain a second Markdown parser.

Support documentation content such as:

```text
resources/views/docs/
├── index.md
├── getting-started/
│   ├── installation.md
│   ├── configuration.md
│   └── first-application.md
├── fundamentals/
│   ├── foundation.md
│   ├── routing.md
│   ├── controllers.md
│   └── views.md
├── live/
│   ├── index.md
│   ├── components.md
│   ├── actions.md
│   ├── forms.md
│   ├── markdown.md
│   ├── sdspa.md
│   └── deployment.md
├── reactive/
├── rawmongo/
├── redis/
├── websocket/
├── tcp/
├── udp/
├── unified/
├── editor/
├── fs/
└── security/
```

# 10. Recommended Static and Live Boundaries

Do not turn every documentation page into a permanently stateful Live component.

Use the recommended pattern:

```text
Markdown page
    Rendered through res.docs()/view.renderDocs()
    Delivered through SDSPA
    Enhanced by trusted page modules

Embedded Live components
    Used for interactive search, examples, feedback,
    version selection, playgrounds, diagnostics, and demos
```

Also demonstrate a dedicated page-level Markdown Live component using the existing Live view descriptor:

```js
static view = {
  name: 'docs.live.interactive-example',
  format: 'docs',
  trust: 'application',
  options: {
    toc: true,
    pageModules: ['docs'],
    sdspaRegions: ['#layout-menu'],
    morph: false,
  },
};
```

The exact options must be verified against the latest source.

Explain when to use:

* ordinary `res.docs()`;
* a nested Markdown-backed Live component;
* a full-page Markdown-backed Live component;
* an RNV Live component embedded in Markdown.

# 11. Docs Routes and Controllers

Create complete production-oriented routes for:

```text
GET /docs
GET /docs/:version
GET /docs/:version/:section
GET /docs/:version/:section/:page
GET /docs/:version/search
GET /docs/:version/sitemap.xml
GET /docs/:version/manifest.json
```

Adjust route signatures to the current RawNode router.

The canonical docs controller must:

* validate version;
* validate locale where used;
* resolve a docs catalog entry;
* build sidebar navigation;
* build breadcrumbs;
* build previous/next links;
* set the current path;
* render the Markdown through `res.docs()`;
* pass a stable layout identity;
* pass the canonical content target;
* pass the canonical layout target;
* pass required page modules;
* pass SDSPA regions;
* pass the correct Markdown morph policy;
* set cache metadata;
* produce proper 404 behavior.

Use the current `RawMongoController`-style docs contract as a structural reference, but create a generalized official documentation controller rather than hard-coding one module.

# 12. Docs Catalog and Manifest

Create a first-class documentation catalog.

It should represent:

* version;
* locale;
* section;
* slug;
* view name;
* title;
* description;
* ordering;
* parent;
* breadcrumbs;
* previous page;
* next page;
* keywords;
* page modules;
* regions;
* canonical URL;
* source path;
* content hash;
* last modified date;
* visibility;
* redirect aliases.

Generate or compile a bounded manifest.

Do not scan every Markdown file during each request.

Support development discovery and production manifest mode.

Production must validate manifest integrity.

# 13. Front Matter

Use the existing RawNode View front-matter parser.

Support only validated, allowlisted metadata such as:

```yaml
---
title: RawNode Live
description: Build server-authoritative realtime interfaces.
section: live
order: 10
toc: true
tocDepth: 3
pageModules:
  - docs
keywords:
  - live
  - realtime
  - components
---
```

The exact syntax and supported data types must match the current parser.

Front matter must not define:

* arbitrary JavaScript URLs;
* arbitrary import-map entries;
* arbitrary Live actions;
* arbitrary component classes;
* authorization abilities;
* user or tenant identity;
* arbitrary layouts outside the allowlist;
* arbitrary files;
* unsafe HTML policy;
* server secrets.

# 14. Embedded Interactive Components

Provide complete embedded Live examples for:

* documentation search;
* documentation version switcher;
* documentation language switcher;
* page feedback;
* interactive Counter;
* request/response inspector;
* protocol delivery-state demo;
* code playground where safely possible;
* Live connection diagnostics;
* navigation diagnostics in development.

Every embedded component must have:

* a stable component key;
* explicit actions;
* validated props;
* bounded state;
* server authorization where relevant;
* correct cleanup;
* no duplicate mount after page navigation;
* no state loss when its containing Markdown page rerenders unnecessarily.

Use the existing trusted Markdown component syntax or implement the smallest compatible bridge if the source audit proves it is missing.

# 15. Vuexy Shell Asset Classification

Classify Vuexy assets into explicit lifetimes.

## Core shell assets

Examples may include:

```text
vendor/fonts/iconify-icons.css
vendor/libs/node-waves/node-waves.css
vendor/libs/pickr/pickr-themes.css
vendor/css/core.css
css/demo.css
vendor/libs/perfect-scrollbar/perfect-scrollbar.css
vendor/js/helpers.js
vendor/js/template-customizer.js
js/config.js
vendor/libs/jquery/jquery.js
vendor/libs/popper/popper.js
vendor/js/bootstrap.js
vendor/libs/node-waves/node-waves.js
vendor/libs/pickr/pickr.js
vendor/libs/perfect-scrollbar/perfect-scrollbar.js
vendor/libs/hammer/hammer.js
vendor/libs/i18n/i18n.js
vendor/js/menu.js
js/main.js
```

Verify the actual files and retain only what the docs shell needs.

Core shell assets must:

* load once on the initial document;
* use `data-rn-core`;
* not be removed during normal navigation;
* not execute again during page transitions;
* participate in the shell build identity;
* be available before SDSPA interception starts.

## Layout assets

Layout assets must:

* use the current layout-scoped attributes;
* remain while the docs layout remains compatible;
* be released when switching to an incompatible layout.

## Page assets

Page assets must:

* use page-scoped attributes;
* be listed in the response metadata or page manifest;
* load before page readiness when required;
* be released after page unmount;
* never leak into unrelated documentation pages.

# 16. Vuexy Runtime Adapter

Do not depend on Vuexy scripts automatically re-running after DOM replacement.

Create a first-party adapter such as:

```text
resources/assets/js/docs/vuexy-adapter.js
```

The exact API must be derived from the available Vuexy globals.

It should provide deterministic capabilities equivalent to:

```js
bootShell();
mountPage(context);
refreshMenu(context);
refreshNavbar(context);
refreshScrollbars(context);
refreshTooltips(context);
unmountPage(context);
stop();
```

Requirements:

* initialize the shell once;
* initialize page-scoped behavior after every SDSPA commit;
* destroy page-scoped plugin instances before page removal;
* avoid duplicate menu handlers;
* avoid duplicate Bootstrap handlers;
* avoid duplicate Perfect Scrollbar instances;
* preserve sidebar collapse state;
* preserve theme;
* preserve mobile-menu state where appropriate;
* tolerate missing optional Vuexy plugins;
* record diagnostics;
* dispose idempotently.

Do not rely only on `DOMContentLoaded`.

# 17. Page-Module Architecture

Create a canonical docs page module registered through the current SDSPA page-module registry.

It should coordinate:

* Vuexy page adaptation;
* sidebar active state;
* breadcrumbs;
* TOC scrollspy;
* code-copy buttons;
* code tabs;
* custom-element upgrades;
* Live component discovery;
* Reactive hydration;
* keyboard shortcuts;
* search launcher;
* focus management;
* cleanup.

The page-module lifecycle must support:

```text
register once
mount once per page instance
unmount once per page instance
abort stale work
dispose all listeners
dispose all observers
dispose all timers
dispose all widget instances
```

The module must be registered before it is required by the initial page or any SDSPA response.

# 18. Browser Bootstrap Order

Audit and implement one deterministic bootstrap order.

The final shell should conceptually load in an order equivalent to:

```text
1. Critical metadata and CSP
2. Core shell styles
3. RawNode import map
4. Import-map preloads
5. Required Vuexy head helpers/config
6. Docs page-module registration entry
7. RawNode Reactive runtime where enabled
8. RawNode Live page adapter
9. RawNode SDSPA runtime
10. RawNode Live runtime
11. Application boot coordinator
```

Do not use this order blindly if the source requires a different order.

Prove the final order through tests.

Requirements:

* the import map exists before importing aliases;
* page modules are registered before initial SDSPA mount;
* SDSPA boots exactly once;
* Live boots exactly once;
* Reactive boots exactly once;
* the shared WebSocket connects exactly once;
* no script assumes `DOMContentLoaded` will run after navigation;
* repeated script inclusion is harmless or rejected.

# 19. Import-Map Integration

Use:

```html
@importmap
@importmapPreload([
  '#reactivity',
  '#domx',
  '#reactive/component',
  '#reactive/live',
  '#ws-client'
])
```

The aliases above are illustrative.

Verify every alias against the latest import map.

Add canonical docs or SDSPA aliases only when their target files exist.

Possible aliases may include:

```text
#docs
#docs/
#docs/page
#docs/vuexy
#live/client
#sdspa/client
```

Do not add redundant aliases.

Do not replace the import map during ordinary SDSPA navigation.

A build or import-map incompatibility must trigger a deliberate hard navigation rather than an invalid partial commit.

# 20. Response Metadata and Manifest

Every docs response must provide one coherent page contract regardless of entry mode.

The semantic contract should include:

```js
{
  protocolVersion,
  requestId,
  traceId,
  buildId,
  importMapBuildId,

  url,
  status,
  title,

  target,
  layoutTarget,

  layout: {
    key,
    version,
    compatible,
  },

  page: {
    id,
    view,
    format,
    contentHash,
  },

  regions,
  pageModules,
  assets,
  head,
  morph,
  preserveScroll,
}
```

Use current headers and response-manifest conventions.

Do not put a large complete asset manifest solely in headers.

Headers may carry summaries.

The response body manifest must contain the complete bounded metadata.

# 21. Asset Transaction Requirements

A healthy navigation must follow:

```text
fetch destination
    ↓
validate protocol/build/layout
    ↓
discover required assets
    ↓
load required styles
    ↓
prepare required modules
    ↓
unmount outgoing page
    ↓
commit head
    ↓
commit DOM and regions
    ↓
execute approved page scripts
    ↓
mount page modules
    ↓
hydrate Reactive regions
    ↓
mount Live components
    ↓
wait for required critical images
    ↓
commit history/scroll/focus
    ↓
emit page:ready
```

On precommit failure:

* retain the current page;
* roll back destination assets;
* do not push history;
* do not unmount the current page unnecessarily;
* emit a structured error.

On postcommit failure:

* use a documented recovery policy;
* do not silently leave a half-initialized page;
* record diagnostics and a failure metric.

# 22. No-Refresh Invariant

A hard reload may occur only for deliberate recovery cases such as:

* incompatible application build;
* incompatible import map;
* incompatible layout shell;
* unrecoverable commit failure;
* explicitly unsupported navigation;
* authentication flow requiring a new document.

A hard reload must not be used for:

* missing page-module initialization;
* Vuexy menu initialization;
* missing CSS;
* code-copy activation;
* Live component discovery;
* Reactive hydration;
* ordinary same-layout documentation navigation.

Track every fallback reload.

The healthy documentation test suite must report:

```text
fallbackReloads = 0
manualRefreshesRequired = 0
fullDocumentReloadsDuringNavigation = 0
```

# 23. Markdown Morph Policy

Do not assume that deep morphing is always appropriate for compiled Markdown.

Evaluate:

```text
replace
keyed morph
region patch
auto
```

Recommended behavior should likely be:

* preserve the Vuexy shell;
* replace or carefully morph the article content region;
* update sidebar and other named regions separately;
* preserve stable nested Live component roots;
* preserve client-owned islands;
* avoid morphing RawNode Editor roots;
* preserve focused controls and selections;
* never execute scripts found inside Markdown HTML.

The final policy must be explicit and tested.

Reconcile the environment’s `SDSPA_MORPH=true` with any docs-specific `morph:false` policy.

# 24. Head Management

Manage page-specific:

* title;
* description;
* canonical URL;
* robots metadata;
* Open Graph metadata;
* social-card metadata;
* language alternate links;
* page-specific stylesheet links;
* modulepreload links;
* structured data where safely supported.

Preserve shell-owned:

* charset;
* viewport;
* import map;
* CSP metadata;
* core Vuexy styles;
* core RawNode scripts;
* CSRF metadata.

Every managed node must have stable identity.

Do not remove unmanaged application nodes.

Do not execute scripts supplied through Markdown head content.

# 25. Production CSP

Do not rely on the permissive compatibility CSP fallback.

Use RawNode security middleware to produce a production policy.

Requirements:

* eliminate `unsafe-eval`;
* minimize or eliminate `unsafe-inline`;
* use nonces where inline bootstrap data is unavoidable;
* preserve nonces while recreating approved assets;
* restrict script sources;
* restrict style sources;
* restrict image sources;
* restrict connect sources to the expected HTTP and WebSocket endpoints;
* block object/embed content;
* enforce frame policy;
* support report-only staging.

Vuexy scripts that require inline configuration must be externalized or nonce-protected.

# 26. Live and SDSPA Integration

When SDSPA is active:

```text
SDSPA owns page navigation.
Live does not install a competing broad SPA router.
```

Live must:

* preserve its single transport;
* mount components after SDSPA commits;
* preserve persistent compatible components;
* dispose removed components;
* avoid duplicate protocol routes;
* avoid duplicate global listeners;
* avoid duplicate room membership;
* reconcile pending operations correctly;
* continue working after back and forward navigation.

The Live page adapter must remain idempotent.

# 27. Reactive Integration

Use RawNode Reactive for local browser concerns such as:

* sidebar filtering;
* local search-result highlighting;
* theme UI;
* table-of-contents active item;
* copy-button state;
* temporary command-palette state;
* responsive drawer state.

Do not use Reactive as the authority for:

* authenticated user;
* permissions;
* document version;
* server data;
* Live action results;
* tenant identity.

Reactive must hydrate only after SDSPA commits the destination DOM.

Reactive cleanup must complete before the old page is discarded.

# 28. Documentation Features

The complete application must include:

* RawNode branding;
* responsive Vuexy sidebar;
* collapsible documentation sections;
* top navbar;
* global search;
* command palette;
* version switcher;
* locale switcher;
* theme switcher;
* breadcrumbs;
* page title and description;
* right-side TOC;
* active-heading tracking;
* previous/next navigation;
* edit-source link;
* last-updated metadata;
* code blocks;
* code-copy buttons;
* code tabs;
* admonitions;
* task lists;
* page feedback;
* interactive Live examples;
* connection-status indicator for interactive examples;
* offline indicator;
* mobile navigation;
* keyboard navigation;
* accessible loading progress;
* 404 page;
* version-not-found page;
* search empty state;
* error boundary.

# 29. Documentation Search

Implement a bounded first-party search architecture.

Do not scan every Markdown file on each keystroke.

Evaluate:

* production-generated search index;
* in-memory index loaded from the docs manifest;
* RawMongo-backed index;
* hybrid metadata index.

Support:

* title search;
* heading search;
* keyword search;
* section filter;
* version filter;
* locale filter;
* bounded result count;
* result snippets;
* safe highlighting;
* keyboard navigation;
* debounce;
* cancellation;
* stale-result rejection;
* URL navigation through SDSPA.

Do not require an external hosted search service.

Existing licensed browser autocomplete assets may be used only when already available and correctly lifecycle-managed.

# 30. Versioning and Internationalization

Support documentation versions such as:

```text
/docs/1.x/...
/docs/2.x/...
```

Support optional locales such as:

```text
/docs/en/1.x/...
/docs/fr/1.x/...
```

Requirements:

* validated versions;
* validated locales;
* canonical URLs;
* redirect aliases;
* version-specific manifests;
* version-specific search indexes;
* language alternates;
* RTL capability;
* stable sidebar selection;
* cache separation;
* no cross-version content leakage.

# 31. Accessibility

Target WCAG 2.2 AA.

Implement and validate:

* skip link;
* landmarks;
* semantic article content;
* keyboard-operable sidebar;
* keyboard-operable search;
* focus restoration;
* title announcements;
* navigation announcements;
* `aria-busy`;
* accessible progress;
* accessible code-copy feedback;
* accessible TOC;
* visible focus;
* reduced-motion support;
* high-contrast compatibility;
* responsive touch targets;
* no focus loss after page replacement.

# 32. Progressive Enhancement

The documentation site must remain useful when:

* JavaScript is disabled;
* WebSocket is unavailable;
* Live cannot connect;
* SDSPA is disabled;
* a page module fails.

At minimum:

* the initial Markdown content renders;
* links remain ordinary links;
* the sidebar remains usable;
* headings and TOC remain meaningful;
* code remains readable;
* server-rendered navigation works.

Interactive Live examples may degrade gracefully.

# 33. Caching and Precompilation

Use existing RawNode View caches and manifests.

Create or extend a production docs build step that can:

* discover Markdown pages;
* parse front matter;
* compute content hashes;
* generate navigation;
* generate breadcrumbs;
* generate previous/next relationships;
* generate search metadata;
* identify page modules;
* identify embedded components;
* validate links;
* validate assets;
* precompile safe static structures;
* generate a signed or checksummed manifest.

Do not globally cache user-specific Live output.

Use bounded caches.

Support ETags and conditional HTTP responses.

# 34. Deployment Build Identity

Generate stable values for:

```text
application build ID
docs content build ID
import-map build ID
Vuexy shell build ID
page content hash
```

On compatible content changes, use normal SDSPA navigation.

On incompatible shell or import-map changes, intentionally perform a full document navigation.

Prevent stale HTML from using incompatible modules.

# 35. Security

Protect against:

* path traversal;
* encoded path traversal;
* invalid versions;
* invalid locales;
* unsafe Markdown HTML;
* script injection;
* inline event handlers;
* dangerous URLs;
* arbitrary page-module imports;
* arbitrary layouts;
* arbitrary component embedding;
* component-name injection;
* front-matter prototype pollution;
* oversized Markdown;
* excessive headings;
* excessive components;
* include cycles;
* cross-origin navigation;
* open redirects;
* CSRF;
* unauthorized prefetch;
* diagnostics leakage;
* cache leakage between users or tenants;
* stale build execution;
* unsafe Vuexy plugin initialization.

Use trust profiles for:

* application-authored docs;
* tenant-managed docs;
* untrusted user Markdown.

# 36. Performance Requirements

Measure and optimize:

* initial server render;
* cold Markdown compile;
* warm Markdown compile;
* first contentful paint;
* first interactive time;
* SDSPA navigation duration;
* stylesheet readiness;
* page-module mount duration;
* Live component discovery duration;
* Vuexy page initialization;
* TOC initialization;
* search latency;
* DOM commit duration;
* history restoration;
* memory after repeated navigation;
* listener count after repeated navigation;
* active WebSocket count;
* active page-module count.

Targets must be established through a documented reference environment.

Do not claim performance superiority without measurements.

# 37. Observability

Add metrics such as:

```text
rawnode_docs_requests_total
rawnode_docs_render_duration_ms
rawnode_docs_markdown_compile_duration_ms
rawnode_docs_cache_hits_total
rawnode_docs_cache_misses_total
rawnode_docs_navigation_total
rawnode_docs_navigation_duration_ms
rawnode_docs_asset_load_duration_ms
rawnode_docs_asset_failures_total
rawnode_docs_page_module_mount_duration_ms
rawnode_docs_page_module_failures_total
rawnode_docs_live_components_mounted_total
rawnode_docs_fallback_reloads_total
rawnode_docs_search_duration_ms
rawnode_docs_search_results_total
rawnode_docs_active_page_modules
rawnode_docs_active_live_components
```

Avoid high-cardinality metric labels such as:

* full URL;
* user ID;
* request ID;
* component instance ID;
* query text.

Use structured traces for those values.

# 38. Diagnostics

Provide development diagnostics for:

* current URL;
* current layout key;
* current build ID;
* import-map build ID;
* page modules;
* mounted page modules;
* asset ownership;
* Live component count;
* WebSocket count;
* navigation generation;
* last navigation timeline;
* fallback reload count;
* listener count;
* cache status;
* missing assets;
* missing page modules;
* selector mismatches;
* duplicate boot owners;
* Vuexy adapter status.

Diagnostics must be disabled or protected in production.

# 39. Error and Recovery Model

Use stable errors such as:

```text
DOCS_PAGE_NOT_FOUND
DOCS_VERSION_NOT_FOUND
DOCS_LOCALE_NOT_FOUND
DOCS_MANIFEST_INVALID
DOCS_MARKDOWN_RENDER_FAILED
DOCS_PAGE_MODULE_MISSING
DOCS_ASSET_FAILED
DOCS_LAYOUT_MISMATCH
DOCS_BUILD_MISMATCH
DOCS_SEARCH_UNAVAILABLE
SDSPA_TARGET_MISSING
SDSPA_LAYOUT_TARGET_MISSING
SDSPA_MODULE_FAILED
SDSPA_COMMIT_FAILED
```

Use existing RawNode error classes where possible.

Recovery policies may include:

* stay on current page;
* show an error boundary;
* retry;
* ordinary full-page navigation;
* hard reload for build mismatch.

A normal asset initialization bug must not be hidden by automatic reload.

# 40. Required Complete Directory Structure

Produce a complete resulting tree before code, including at least:

```text
app/
├── Http/
│   ├── Controllers/
│   │   └── Docs/
│   │       ├── DocsController.js
│   │       ├── DocsSearchController.js
│   │       └── DocsManifestController.js
│   ├── Live/
│   │   └── Docs/
│   │       ├── Search.js
│   │       ├── VersionSwitcher.js
│   │       ├── LocaleSwitcher.js
│   │       ├── PageFeedback.js
│   │       ├── ConnectionStatus.js
│   │       └── InteractiveCounter.js
│   └── Middleware/
│       └── ResolveDocsContext.js
├── Services/
│   └── Docs/
│       ├── DocsCatalog.js
│       ├── DocsManifest.js
│       ├── DocsNavigation.js
│       ├── DocsSearchIndex.js
│       └── DocsVersionManager.js
└── Providers/
    └── DocsServiceProvider.js

config/
├── docs.js
├── live.js
├── sdspa.js
├── view.js
└── importmap.js

resources/
├── views/
│   ├── layouts/
│   │   ├── live/
│   │   │   ├── docs.rnv
│   │   │   ├── app.rnv
│   │   │   ├── spa.rnv
│   │   │   └── sdspa.rnv
│   │   └── docs.rnv
│   ├── partials/
│   │   └── docs/
│   ├── live/
│   │   └── docs/
│   └── docs/
│       ├── index.md
│       ├── getting-started/
│       ├── fundamentals/
│       ├── live/
│       ├── view/
│       ├── reactive/
│       ├── rawmongo/
│       └── ...
└── assets/
    ├── css/
    │   └── docs/
    │       ├── shell.css
    │       ├── content.css
    │       ├── code.css
    │       └── accessibility.css
    └── js/
        └── docs/
            ├── index.js
            ├── bootstrap.js
            ├── vuexy-adapter.js
            ├── page-module.js
            ├── toc.js
            ├── code.js
            ├── search.js
            ├── navigation.js
            └── diagnostics.js

routes/
└── web.js

storage/
└── framework/
    └── docs/
        ├── manifest.json
        └── search-index.json

tests/
├── docs/
│   ├── catalog.test.js
│   ├── controller.test.js
│   ├── markdown.test.js
│   ├── navigation.test.js
│   ├── live-components.test.js
│   ├── security.test.js
│   └── browser.test.js
└── fixtures/
    └── docs/

tools/
├── docs-build.mjs
├── docs-verify.mjs
└── docs-browser-harness.mjs
```

Adjust this tree to current RawNode conventions.

# 41. Complete Implementation Requirement

Provide every required file.

Do not provide a partial example.

At minimum, include:

* canonical Vuexy-based docs layout;
* thin app/SPA/SDSPA layout wrappers;
* docs partials;
* docs configuration;
* import-map configuration;
* Live configuration;
* SDSPA configuration;
* docs catalog;
* manifest builder;
* search index;
* controller;
* routes;
* Markdown pages;
* Live components;
* page-module registration;
* Vuexy adapter;
* docs CSS;
* tests;
* browser validation harness;
* production environment example;
* deployment instructions.

# 42. Implementation Phases

Use complete vertical phases.

## Phase 0 — Audit and Reproduction

* identify canonical browser and server paths;
* confirm current Markdown/Docs adapters;
* identify selector mismatches;
* identify duplicate Live client generations;
* reproduce first-load failures;
* establish baseline metrics and tests.

## Phase 1 — Canonical Documentation Shell

* derive the docs shell from licensed `index.rnv`;
* convert asset paths;
* define layout and target identity;
* classify core/layout/page assets;
* configure import map;
* create Vuexy adapter.

## Phase 2 — Markdown Documentation Pipeline

* docs catalog;
* Markdown routes;
* `res.docs()` integration;
* front matter;
* navigation;
* TOC;
* manifest;
* search index.

## Phase 3 — SDSPA Lifecycle

* page-module registration;
* transactional assets;
* mount/unmount;
* head management;
* history;
* scroll;
* focus;
* first-load regression tests.

## Phase 4 — Live Enhancements

* search;
* version selector;
* feedback;
* interactive examples;
* connection status;
* embedded Live components;
* reconnect tests.

## Phase 5 — Enterprise Hardening

* security;
* CSP;
* caching;
* precompilation;
* metrics;
* diagnostics;
* browser validation;
* performance testing;
* deployment documentation.

Each phase must compile and pass its tests before proceeding.

# 43. Required Tests

Use `node:test`, existing RawNode Test utilities, first-party browser harnesses, and temporary test servers only.

Do not install Playwright, Puppeteer, Cypress, JSDOM, or another dependency.

## Server tests

Test:

1. docs catalog;
2. version resolution;
3. locale resolution;
4. Markdown render;
5. front matter;
6. TOC;
7. layout selection;
8. target metadata;
9. layout-target metadata;
10. page modules;
11. regions;
12. build ID;
13. content hash;
14. 404;
15. redirects;
16. cache headers;
17. ETag;
18. conditional response;
19. unsafe path rejection;
20. unauthorized content.

## SDSPA tests

Test:

1. request detection;
2. response headers;
3. response manifest;
4. same-layout navigation;
5. incompatible-layout behavior;
6. build mismatch;
7. import-map mismatch;
8. style loading;
9. module loading;
10. mount timeout;
11. unmount timeout;
12. stale navigation;
13. navigation cancellation;
14. history push;
15. history replace;
16. popstate;
17. scroll restoration;
18. focus restoration;
19. fallback behavior;
20. complete cleanup.

## Live tests

Test:

1. Live component initial SSR;
2. action after direct load;
3. action after SDSPA navigation;
4. signed snapshot;
5. explicit action rejection;
6. embedded component mount;
7. stable child key;
8. state preservation;
9. removed component disposal;
10. one shared transport;
11. reconnect;
12. pending-operation reconciliation.

## Vuexy lifecycle tests

Test:

1. shell initializes once;
2. menu listeners register once;
3. page behavior mounts once;
4. page behavior unmounts once;
5. scrollbar instances do not duplicate;
6. Bootstrap widgets do not duplicate;
7. theme survives navigation;
8. sidebar state survives navigation;
9. mobile drawer works;
10. teardown is idempotent.

# 44. Mandatory Real-Browser Regression Matrix

Using a fresh browser context and cold cache, test:

```text
Direct /docs/1.x
Direct /docs/1.x/live
Direct /docs/1.x/live/components

Home → Live
Live → Components
Components → Forms
Forms → RawMongo
RawMongo → Home

Back
Back
Forward
Forward

Same route with query parameters
Same route with hash
Same layout
Different compatible region set
Slow stylesheet
Slow page module
Failed optional asset
Failed required asset
Offline navigation
Reconnect
```

For every successful navigation assert:

* no manual refresh;
* no full-document reload;
* expected title;
* expected Markdown content;
* computed CSS is correct;
* required page module mounted once;
* previous page module unmounted once;
* Vuexy shell script count unchanged;
* Live socket count remains one;
* Live component mount count is correct;
* no duplicate global listener;
* no console error;
* page-ready fires after required assets;
* focus reaches the expected destination;
* scroll behavior matches policy.

# 45. Browser Harness

When an installed Chromium-compatible browser is available, use the Chrome DevTools Protocol through primitive Node.js and RawNode WebSocket facilities.

Do not install browser-automation libraries.

Record:

* document navigation count;
* resource requests;
* stylesheet readiness;
* script execution count;
* module mount count;
* module unmount count;
* Live connection count;
* console messages;
* exceptions;
* memory;
* listener diagnostics;
* screenshots for manual review where permitted.

Clearly label unexecuted Firefox, Safari, and mobile checks as manual validation requirements.

# 46. Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical Runtime Map**
2. **Confirmed Current Capabilities**
3. **Confirmed Integration Gaps**
4. **Selector, Layout, Build, and Navigation Contracts**
5. **Architecture Decision Records**
6. **Complete Proposed Directory Structure**
7. **Vuexy Documentation Shell Architecture**
8. **Markdown Documentation Architecture**
9. **Docs Catalog, Manifest, Search, and Versioning**
10. **HTTP Routes and Controllers**
11. **Live Component Integration**
12. **SDSPA Protocol and Response Metadata**
13. **Asset Classification and Transaction Lifecycle**
14. **Page-Module and Vuexy Adapter Lifecycle**
15. **Browser Bootstrap and Import-Map Integration**
16. **DOM, Head, Layout, and Region Commit**
17. **History, Scroll, Focus, and Accessibility**
18. **Security, CSP, Auth, and Trust Profiles**
19. **Caching, Precompilation, and Build Identity**
20. **Observability and Diagnostics**
21. **Complete Implementation**
22. **Complete Unit and Integration Tests**
23. **Real-Browser Regression Harness**
24. **Performance and Memory Validation**
25. **Production Deployment Guide**
26. **Migration and Backward Compatibility**
27. **Run and Verification Procedure**
28. **Final Acceptance Checklist**

Do not begin with code.

First prove which files and runtime paths are canonical.

# 47. Mandatory Code-Change Protocol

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

Never use anchors from older uploads.

Never use placeholder comments.

# 48. Overlay Deliverable

When practical, produce:

```text
rawnode-official-docs-sdspa/
├── app/
├── config/
├── resources/
├── routes/
├── storage/
├── tests/
├── tools/
├── docs/
├── install.mjs
├── rollback.mjs
├── MANIFEST.json
└── README.md
```

Requirements:

* do not redistribute Vuexy licensed assets;
* reference existing local licensed asset paths;
* dry-run by default;
* backups before modification;
* SHA-256 manifest;
* conflict detection;
* no overwrite without `--apply`;
* syntax checks;
* import checks;
* import-map checks;
* asset checks;
* tests;
* rollback;
* zero new external dependencies.

# 49. Final Acceptance Criteria

The implementation is complete only when:

1. RawNode View owns Markdown rendering.
2. RawNode SDSPA owns page navigation.
3. RawNode Live owns component interactions.
4. RawNode Reactive owns declared local islands.
5. RawSocketClient owns the physical WebSocket.
6. One canonical browser Live runtime is used.
7. One canonical SDSPA runtime is used.
8. One canonical Vuexy docs shell exists.
9. Layout wrappers do not duplicate the entire shell.
10. The canonical layout target is consistent everywhere.
11. The canonical page target is consistent everywhere.
12. Direct deep links render complete content.
13. Direct deep links use the correct layout.
14. Direct deep links load all core styles.
15. Direct deep links mount the docs page module.
16. Direct deep links mount embedded Live components.
17. JavaScript-disabled pages remain useful.
18. Same-layout navigation performs no full reload.
19. Healthy navigation performs no fallback reload.
20. No manual refresh is required.
21. Required styles are ready before page-ready.
22. Required modules mount before page-ready.
23. Critical images obey the configured readiness policy.
24. Page modules mount exactly once.
25. Page modules unmount exactly once.
26. Core Vuexy scripts execute exactly once.
27. Page-specific scripts do not execute twice.
28. Vuexy menu listeners do not duplicate.
29. Bootstrap widgets do not duplicate.
30. Scrollbar instances do not duplicate.
31. Live connects exactly once.
32. Reconnect logic exists in one layer.
33. A Live component works after direct page load.
34. A Live component works after SDSPA navigation.
35. Live component state is not lost unnecessarily.
36. Removed Live components dispose exactly once.
37. Reactive hydration runs exactly once per page.
38. SDSPA does not compete with Live navigation.
39. Live does not compete with SDSPA navigation.
40. Back navigation restores the right page.
41. Forward navigation restores the right page.
42. Title updates correctly.
43. Canonical metadata updates correctly.
44. Scroll restoration works.
45. Focus restoration works.
46. Page announcements work.
47. Sidebar active state updates.
48. Theme state survives navigation.
49. Mobile navigation works.
50. Markdown TOC works.
51. Heading IDs remain stable.
52. Code-copy behavior works.
53. Code tabs work.
54. Search is bounded.
55. Search supports cancellation.
56. Version switching works.
57. Locale switching works where enabled.
58. 404 handling works.
59. Build mismatch uses deliberate recovery.
60. Import-map mismatch uses deliberate recovery.
61. Markdown cannot execute scripts.
62. Front matter cannot import arbitrary modules.
63. Page modules come from trusted configuration.
64. Raw HTML follows the View security policy.
65. CSP does not depend on `unsafe-eval`.
66. Same-origin navigation is enforced.
67. Denied paths are not intercepted.
68. Prefetch does not bypass authorization.
69. Caches are bounded.
70. User-specific output is not globally cached.
71. Docs manifests are validated.
72. Production assets have stable build identities.
73. Metrics avoid high-cardinality labels.
74. Diagnostics redact sensitive values.
75. Finite docs commands start no transports.
76. Finite docs commands leave no background workers.
77. Teardown is idempotent.
78. No timer leak remains.
79. No observer leak remains.
80. No listener leak remains.
81. No Live component leak remains.
82. No page-module leak remains.
83. No asset-owner leak remains.
84. No duplicate WebSocket remains.
85. No `MaxListenersExceededWarning` occurs.
86. Source checks pass.
87. Relative-import checks pass.
88. Import-map checks pass.
89. Unit tests pass.
90. Integration tests pass.
91. Real-browser validation status is reported honestly.
92. Performance measurements are reproducible.
93. Vuexy license boundaries are respected.
94. No new external npm dependency is introduced.
95. No current RawNode Live, View, Routes, or SDSPA functionality is silently removed.

The finished application must establish this architecture:

```text
Vuexy
    supplies the licensed visual shell

RawNode View
    supplies RNV layouts and Markdown documentation

RawNode SDSPA
    supplies deterministic server-driven navigation

RawNode Live
    supplies interactive server-authoritative components

RawNode Reactive
    supplies local-only browser reactivity

RawSocketClient
    supplies one shared realtime connection
```

The result should feel like a modern, highly polished official software-documentation platform—not an admin dashboard with Markdown inserted into it.

Every page must be complete, styled, interactive, accessible, and operational on its first visit, with no manual reload or refresh required.
