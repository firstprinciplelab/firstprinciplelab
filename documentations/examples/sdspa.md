The current implementation is technically strong, but its application-facing API exposes too much of the internal SDSPA contract. A developer must currently normalize the request 

You are the Lead Architect, Principal Maintainer, Developer-Experience Designer, and User-Experience Architect for **RawNode SDSPA**.

Using the **latest uploaded RawNode SDSPA, Routes, HTTP, View, Foundation, Console, browser-runtime, configuration, and testing sources as the sole implementation authority**, redesign the application-facing experience of RawNode SDSPA so that it becomes exceptionally simple, fluent, discoverable, and joyful to use while preserving its current enterprise-grade internal depth.

The objective is not to simplify or weaken the SDSPA runtime.

The objective is to hide repetitive infrastructure behind strong conventions, inheritance, compiled descriptors, manifests, sensible defaults, excellent tooling, and progressive disclosure.

The guiding principle is:

```text
Extreme depth internally.
Exceptional simplicity externally.
```

A developer creating a normal SDSPA page should think primarily about:

```text
path
view
title
page data
authorization
```

They should not normally need to repeat:

```text
layout
layout target
page target
layout version
layout compatibility key
application build ID
title strategy
morph policy
scroll policy
same-origin policy
module prefixes
layout data
request-path parsing
current route name
current menu state
shell metadata
SDSPA response headers
SDSPA route metadata
```

Those concerns should be inherited, inferred, compiled, validated, and made inspectable by RawNode.

# 1. Authoritative Sources

Audit the complete latest versions of all relevant files before proposing or implementing changes, especially:

* `Pasted markdown(20260807-125410).md`
* `rawnode-src-sdspa-full-code(20260805-021532).txt`
* `resources-assets-js-sdspa-full-code.txt`
* `rawnode-src-routes-full-code(20260807-064917).txt`
* `rawnode-src-http-full-code(14).txt`
* `rawnode-src-view-full-code(20260807-034801).txt`
* `resources-assets-js-view-full-code.txt`
* `resources-assets-js-reactive-full-code(10).txt`
* `resources-assets-js-live-full-code.txt`
* `rawnode-src-live-full-code(53).txt`
* `rawnode-src-foundation-full-code(20260807-064912).txt`
* `rawnode-src-console-full-code(20260807-064859).txt`
* `rawnode-src-config-full-code(15).txt`
* `rawnode-config-full-code(20260807-064829).txt`
* `config/sdspa.js`
* `config/view.js`
* `config/importmap.js`
* the canonical `SdspaServiceProvider`
* the current `Router.sdspa()`, `Router.spa()`, and `Router.liveSpa()` integrations
* the current HTTP `Response.render()` and `Response.docs()` SDSPA integrations
* the current SDSPA application, page, layout, region, module, asset, form, and integration contracts
* the current SDSPA definition registry
* the current SDSPA manifest compiler
* the current SDSPA Studio generators and commands
* the current SDSPA browser entrypoint
* the current layouts and route examples
* the current package imports and exports
* all current SDSPA tests, type declarations, examples, stories, diagnostics, and benchmarks

When duplicate, copied, legacy, compatibility, Studio-only, or similarly named implementations exist, determine the active implementation through:

1. package imports;
2. package exports;
3. provider imports;
4. container bindings;
5. route registration;
6. browser import maps;
7. asset publication;
8. test imports;
9. actual boot paths;
10. generated manifests.

Do not patch an inactive copy.

Do not introduce a second SDSPA application model beside the current descriptors and runtime.

# 2. Current Problem

The current explicit route contract is architecturally correct but too verbose for normal application development.

A straightforward page currently requires application code similar to:

```js
Router.sdspa(
  '/app/sdspa/overview',
  'sdspa.pages.example',
  {
    pageId: 'app.sdspa.overview',

    layout: APP_SHELL.layout,
    target: APP_SHELL.target,
    layoutTarget: APP_SHELL.layoutTarget,

    layoutVersion: APP_SHELL.version,
    layoutKey: APP_SHELL.key,
    buildId: APP_SHELL.buildId,

    title: 'SDSPA Overview',
    titleStrategy: 'server',

    morph: true,
    preserveScroll: true,

    props: (req) => ({
      currentPath: requestPath(req),
      // page data...
    }),

    layoutData: (req) => ({
      appName: process.env.APP_NAME || 'RawNode',
      currentYear: new Date().getUTCFullYear(),
      appCurrentPath: requestPath(req),
      appMenu: createAppMenu(requestPath(req)),
      appLayoutVersion: APP_SHELL.version,
      appLayoutKey: APP_SHELL.key,
      appBuildId: APP_SHELL.buildId,
    }),
  },
);
```

This exposes too many framework responsibilities to ordinary page authors.

RawNode already knows or can infer most of this information from:

* the active SDSPA application;
* the selected layout;
* the registered shell;
* configuration;
* route context;
* request context;
* the application build manifest;
* route naming conventions;
* page definitions;
* module and asset manifests.

The redesign must remove this repetition without hiding behavior behind uninspectable magic.

# 3. Primary Mission

Create a cohesive **RawNode SDSPA Application Experience** that provides:

```text
one canonical application definition
one canonical shell definition
one canonical page definition
one canonical effective-descriptor compiler
one canonical route registrar
one canonical request/page context
one canonical convention system
one canonical diagnostics and explanation system
```

The public experience should support progressive disclosure:

```text
Level 1 — Convention-only page
Level 2 — Fluent inline route
Level 3 — Page definition class
Level 4 — Explicit descriptor
Level 5 — Low-level protocol/runtime escape hatch
```

Each level must compile into the same canonical internal page, layout, asset, module, security, and navigation descriptors.

Do not maintain separate execution paths for simple and advanced pages.

# 4. Developer-Experience Success Targets

The normal page experience should satisfy these targets:

## Basic page

A developer should be able to create a simple SDSPA page with approximately:

```js
Router
  .sdspa(
    '/app/overview',
    'app.overview',
  )
  .title('Overview')
  .name('app.overview');
```

or an equally simple source-appropriate API.

The exact method names are illustrative.

The implementation must first audit existing conventions and choose the cleanest canonical API.

A simple page must not require:

* an `AppShell.js` import;
* a `requestPath()` helper;
* a route-local `layoutData()` function;
* repeated target selectors;
* repeated layout identity;
* repeated build identity;
* repeated security defaults;
* repeated morph or scroll options.

## Page class

A more advanced page should require only its differences from the application defaults:

```js
export default class OverviewPage extends AppPage {
  static path = '/overview';
  static view = 'app.overview';
  static title = 'Overview';

  static async data(context) {
    return {
      projects:
        await context.app
          .resolve('projects')
          .recent(),
    };
  }
}
```

The exact base class and public import must be determined from the source.

## Convention-only page

An application should optionally support:

```text
app/Sdspa/Pages/App/OverviewPage.js
resources/views/sdspa/pages/app/overview.rnv
```

with the route, page ID, route name, view, application, layout, shell, module, and metadata inferred by convention.

Production must use a compiled manifest rather than runtime filesystem scanning.

## Advanced descriptor

Existing explicit usage must remain valid:

```js
Router.sdspa(
  path,
  view,
  completeOptions,
);
```

No current low-level capability may be removed.

# 5. One Canonical Public Authoring Model

Audit the existing:

```text
SdspaApplicationDefinition
SdspaPageDefinition
SdspaLayoutDefinition
SdspaRegionDefinition
SdspaModuleDefinition
SdspaAssetDefinition
SdspaFormDefinition
SdspaIntegrationDefinition
```

These currently appear under the SDSPA Studio surface.

Determine whether they are:

* production runtime contracts;
* Studio metadata contracts;
* generated metadata only;
* or suitable for promotion into the public SDSPA application API.

Everyday application code should not need to import core page contracts from:

```js
#sdspa/studio/index.js
```

unless Studio is intentionally the canonical application authoring system.

Where these contracts are useful at runtime, extract or promote them into an appropriate canonical surface such as:

```text
#sdspa/application
#sdspa/definitions
#sdspa/pages
```

The exact surface must follow RawNode package conventions.

SDSPA Studio should then consume or re-export the canonical contracts rather than own a second copy.

# 6. One Source of Truth for the Application Shell

Create a first-class application shell contract.

A shell should centrally own:

```text
application ID
layout view
layout version
layout compatibility key
layout build ID
application build ID
import-map build ID
page target
layout target
persistent regions
shell assets
shell modules
default middleware
default security
default title strategy
default morph policy
default scroll policy
default focus policy
default transition
default cache policy
default prefetch policy
layout data provider
navigation/menu provider
```

A developer must declare this information once.

Pages using the shell inherit the complete shell contract automatically.

The application must reject conflicting repeated shell metadata in strict mode.

For compatibility, the existing `APP_SHELL` object pattern may remain supported as an adapter.

It should no longer be required for ordinary pages.

# 7. Explicit Inheritance and Precedence

Define a deterministic inheritance chain:

```text
SDSPA compatibility profile
    ↓
global config/sdspa.js
    ↓
application definition
    ↓
layout/shell definition
    ↓
route group
    ↓
page definition
    ↓
request-scoped override
```

For every field, document:

* owner;
* default;
* whether it is inherited;
* whether it may be overridden;
* whether `undefined` means inherit;
* whether `null` means clear;
* whether arrays replace, append, or merge;
* whether production freezes the value;
* whether changes affect compatibility identity.

Avoid ambiguous object spreading.

Provide explicit merge semantics for:

```text
middleware
assets
modules
regions
security
cache
prefetch
head
metadata
layout data
page data
```

The effective descriptor must record the origin of every inherited value.

# 8. Effective Descriptor Compiler

Create one canonical compiler that converts all authoring styles into the complete existing SDSPA descriptor.

Conceptually:

```text
application defaults
    +
layout defaults
    +
group defaults
    +
page declaration
    +
request context
        ↓
effective immutable page descriptor
        ↓
existing SDSPA manager/protocol/response pipeline
```

The compiler should infer or produce:

```text
page ID
route name
canonical URL
view
layout
page target
layout target
layout identity
layout compatibility key
build identity
title
head
middleware
assets
modules
regions
cache
prefetch
transition
focus
scroll
morph
preserveScroll
security
metadata
```

The compiled result must remain:

* immutable;
* bounded;
* serializable where required;
* observable;
* testable;
* fingerprinted;
* manifest-compatible.

# 9. Application Definition

Design a first-class application definition that can own shared behavior.

An illustrative target might resemble:

```js
export default defineSdspaApplication({
  id: 'app',
  basePath: '/app',

  shell: 'app',
  layout: 'layouts.app',

  middleware: [
    'web',
    'auth',
  ],

  navigation: {
    menu: createAppMenu,
  },

  data: async (context) => ({
    appName:
      context.config.get(
        'app.name',
        'RawNode',
      ),

    currentYear:
      new Date().getUTCFullYear(),
  }),
});
```

This API is illustrative.

The final API must be selected after inspecting the current definitions and RawNode conventions.

The application definition should support:

* shared layout;
* shared targets;
* shared middleware;
* shared layout data;
* shared navigation;
* shared assets;
* shared modules;
* shared regions;
* shared security;
* shared cache defaults;
* shared prefetch defaults;
* page discovery;
* route-name prefix;
* view prefix;
* module prefix;
* tenant and locale context;
* error pages;
* loading experience;
* offline policy.

# 10. Page Definition

A page definition should describe only page-specific behavior.

A normal page should be able to declare:

```text
path
view
title
description
data
authorization
```

More advanced pages may declare:

```text
methods
head
assets
modules
regions
cache
prefetch
transition
focus
scroll
morph
security
variables
error boundary
loading state
```

The page should inherit everything else.

The current generated page template repeats too many defaults.

Refactor generator output so a generated page does not restate values already owned by its application or layout.

A generated basic page should be concise, readable, and immediately understandable.

# 11. Application-Specific Base Page

Evaluate an application-specific base-page pattern:

```js
export default class AppPage
  extends SdspaPageDefinition {
  static application = 'app';
}
```

A page could then become:

```js
export default class OverviewPage
  extends AppPage {
  static path = '/overview';
  static view = 'app.overview';
  static title = 'Overview';
}
```

Determine whether application membership should use:

* inheritance;
* static application identity;
* directory convention;
* explicit registration;
* application manifest membership.

Avoid requiring multiple overlapping mechanisms.

Select one canonical mechanism and support compatibility adapters where justified.

# 12. Fluent Route API

Improve `Router.sdspa()` into a fluent, expressive happy path while preserving its existing object-options signature.

Evaluate a canonical experience such as:

```js
Router
  .sdspa(
    '/overview',
    'app.overview',
  )
  .application('app')
  .title('Overview')
  .description(
    'Application overview.',
  )
  .name('app.overview');
```

For a route inside an application group, `.application('app')` should be unnecessary:

```js
Router
  .sdspaApplication(
    AppApplication,
    (app) => {
      app
        .page(
          '/overview',
          'app.overview',
        )
        .title('Overview')
        .name('overview');
    },
  );
```

The exact names are illustrative.

Evaluate:

* `Router.sdspaApplication()`;
* `Router.sdspaGroup()`;
* `Router.application()`;
* `Router.sdspa().application()`;
* automatic registration from page definitions.

Choose the smallest coherent surface.

Do not add several aliases for the same new concept.

Existing `Router.sdspa()` should remain the canonical documented route method.

`Router.spa()` may remain a compatibility convenience alias.

# 13. Route Groups

Create application-aware route grouping.

A group should provide:

```text
base path
route-name prefix
application
layout
middleware
security
navigation defaults
cache defaults
prefetch defaults
```

An illustrative experience:

```js
Router
  .sdspaGroup({
    application: 'app',
    prefix: '/app',
    name: 'app.',
  })
  .pages([
    OverviewPage,
    CatalogPage,
    ReportsPage,
    SettingsPage,
  ]);
```

Or:

```js
Router.sdspaApplication(
  AppApplication,
);
```

The exact API must be selected from the source architecture.

Route groups must compile to ordinary RawNode routes and metadata.

They must not introduce a second router.

# 14. Auto-Registration

Support optional page discovery through conventional directories:

```text
app/Sdspa/Applications/
app/Sdspa/Pages/
app/Sdspa/Layouts/
app/Sdspa/Modules/
app/Sdspa/Regions/
```

Development may discover files safely with bounded limits.

Production must use:

* a compiled definition manifest;
* integrity verification where required;
* no uncontrolled runtime directory scanning;
* deterministic ordering;
* duplicate detection;
* stable fingerprints.

Auto-registration must report:

* registered pages;
* skipped pages;
* invalid pages;
* route collisions;
* duplicate IDs;
* duplicate names;
* missing applications;
* missing layouts;
* missing views;
* missing modules.

# 15. Convention Rules

Define clear conventions for deriving:

```text
application ID
page ID
path
route name
view name
layout name
browser module
page module
test name
story name
```

For example:

```text
app/Sdspa/Pages/App/ProductCatalogPage.js
```

could infer:

```text
application: app
page ID: app.product-catalog
path: /app/product-catalog
route name: app.product-catalog
view: sdspa.pages.app.product-catalog
module: app-product-catalog, only when registered or present
```

These are illustrative.

Conventions must be:

* deterministic;
* documented;
* overrideable;
* inspectable;
* collision-safe;
* production-manifest compatible.

Do not infer a browser module merely because a similarly named file might exist unless it is verified during manifest compilation.

# 16. Canonical Page Context

Replace route-local helpers such as `requestPath(req)` with a first-class normalized SDSPA page context.

A page or layout data function should receive a context containing verified concepts such as:

```js
{
  app,
  request,
  response,

  path,
  url,
  route,
  routeName,
  params,
  query,

  application,
  page,
  layout,
  shell,

  config,
  auth,
  user,
  tenant,
  locale,

  isInitialRequest,
  isSdspaNavigation,

  signal,
  requestId,
  traceId,
}
```

The exact context must be aligned with current RawNode request, route, and provider contracts.

The context should provide helpers for:

```text
current path
route matching
named-route URLs
active navigation state
request-scoped service resolution
abort handling
```

A developer should never need to construct a fake URL solely to obtain the pathname.

# 17. Layout Data Providers

Move repeated `layoutData()` logic into the application or shell.

Support a canonical application-level provider:

```js
static async layoutData(context) {
  return {
    appName:
      context.config.get(
        'app.name',
        'RawNode',
      ),

    currentYear:
      new Date().getUTCFullYear(),

    appCurrentPath:
      context.path,

    appMenu:
      createAppMenu(
        context.path,
      ),
  };
}
```

The exact method form is illustrative.

Requirements:

* invoked for direct document requests;
* invoked for SDSPA responses when layout or named regions need it;
* request-scoped;
* cancellation-aware;
* allowed to be asynchronous;
* bounded;
* cached only where safe;
* merged separately from page data;
* no duplicate execution when one result can be reused safely.

Separate:

```text
shell-invariant data
request-scoped layout data
page data
user-specific data
tenant-specific data
```

# 18. Navigation and Menu Integration

The application should be able to declare a menu provider once.

The framework should automatically provide:

```text
current path
current route name
current application
current page ID
active ancestors
active item
```

The menu provider should not need to reparses the request URL.

Support:

* nested navigation;
* route-name matching;
* path matching;
* permissions;
* tenant visibility;
* feature flags;
* badges;
* lazy counts;
* breadcrumbs;
* previous/next pages.

Menu building must remain outside the navigation hot path where expensive work can be cached safely.

# 19. View and Layout Conventions

A page should be able to render through:

* ordinary `.rnv`;
* Markdown/docs mode;
* Live-backed page;
* controller-provided page data.

A basic `.rnv` page should not require special SDSPA markup beyond the selected layout.

The layout should declare:

```html
<div
  id="rn-layout"
  data-rn-layout="app"
>
  <main
    id="app"
    data-rn-sdspa-target
    tabindex="-1"
  >
    @yield('content')
  </main>
</div>
```

The framework should validate targets during boot, doctor, manifest compilation, or browser startup.

Missing targets should produce actionable errors.

# 20. Assets and Page Modules

Make page assets and modules convention-friendly.

A page with no page-specific JavaScript should not require a module declaration.

A page with a conventional module may be inferred through the compiled manifest.

For example:

```text
app/Sdspa/Pages/App/CatalogPage.js
resources/assets/js/sdspa/pages/app/catalog.js
```

may become associated during manifest compilation.

Requirements:

* no runtime arbitrary imports;
* import-map validation;
* module allowlists;
* stable module identity;
* dependencies;
* mount/unmount verification;
* required/optional classification;
* production integrity;
* actionable missing-module errors.

Do not generate a browser module for every page when the page has no client lifecycle behavior.

# 21. Response Integration

The application-facing layer must compile into the current canonical:

* SDSPA manager;
* response builder;
* response protocol;
* HTTP response integration;
* route metadata;
* page descriptor;
* layout descriptor;
* browser runtime.

Do not bypass `Response.render()` or the canonical SDSPA transformation pipeline.

Direct document requests and SDSPA navigation requests must use the same effective page contract.

The author should not manually set SDSPA response headers.

# 22. One Happy Path, Multiple Escape Hatches

Document one primary happy path.

Recommended documentation order:

1. create an application;
2. create a page;
3. create a view;
4. run the server;
5. navigate.

Only after the happy path should documentation explain:

* layouts;
* regions;
* page modules;
* assets;
* caching;
* prefetch;
* security;
* protocol;
* custom descriptors.

Avoid beginning the documentation with protocol fields, targets, build IDs, or shell compatibility.

# 23. Developer-Experience Levels

The completed system should support:

## Level 1 — One route and one view

```js
Router
  .sdspa(
    '/about',
    'about',
  )
  .title('About');
```

## Level 2 — Application-aware page

```js
Router
  .sdspa(
    '/overview',
    OverviewPage,
  );
```

## Level 3 — Auto-discovered page

Create:

```text
app/Sdspa/Pages/App/OverviewPage.js
resources/views/sdspa/pages/app/overview.rnv
```

No route-file change required.

## Level 4 — Explicit override

```js
Router.sdspa(
  '/reports',
  ReportsPage,
  {
    cache: {
      enabled: false,
    },

    transition: 'fade',

    regions: [
      'page-toolbar',
    ],
  },
);
```

## Level 5 — Low-level control

Use the complete descriptor and protocol APIs directly.

All levels must produce equivalent canonical internal structures.

# 24. End-User Navigation Experience

The redesign must also improve the experience of people using SDSPA applications.

Provide excellent defaults for:

* immediate navigation acknowledgement;
* delayed progress UI to avoid flicker;
* duplicate-click suppression;
* stale-navigation cancellation;
* intent prefetch;
* cached page reuse;
* loading skeletons;
* smooth but optional transitions;
* reduced-motion support;
* focus restoration;
* scroll restoration;
* anchor navigation;
* back/forward restoration;
* dirty-form navigation guards;
* offline indication;
* retry;
* error recovery;
* deliberate hard-navigation fallback;
* accessibility announcements.

A developer should not need to implement these fundamentals per application.

# 25. Navigation Feedback

Provide a first-class navigation feedback contract.

Support application-level configuration such as:

```text
progress bar
spinner
shell loading state
page loading state
skeleton
minimum visible duration
delay before showing
error state
retry action
offline state
```

Defaults should avoid:

* flashes for very fast navigations;
* frozen-looking links;
* layout shifts;
* double submission;
* inaccessible loading indicators.

Use:

```text
aria-busy
aria-live
focus management
reduced-motion preference
```

# 26. Link Experience

Ordinary same-origin links inside an SDSPA application should work naturally.

A developer should be able to write:

```html
<a href="/app/catalog">
  Catalog
</a>
```

without adding a special attribute to every internal link, when application navigation policy allows interception.

Support explicit controls for:

```text
force SDSPA
force full navigation
prefetch
replace history
preserve scroll
focus target
transition
download
external link
```

Use current browser interception safety rules for modifier keys, targets, downloads, and external origins.

Avoid requiring a custom link component for ordinary navigation.

# 27. Form Experience

Ordinary forms should progressively enhance through the existing SDSPA form lifecycle where safe.

Provide defaults for:

* pending state;
* submitter tracking;
* validation responses;
* redirects;
* server errors;
* focus on first error;
* scroll to errors;
* duplicate-submit suppression;
* CSRF;
* dirty-state handling;
* multipart fallback.

File uploads must use the appropriate HTTP upload path and must not be forced through an unsupported SDSPA body contract.

# 28. Transitions

Provide optional transition presets such as:

```text
none
fade
slide
scale
crossfade
```

Use only implemented presets.

Transitions must:

* respect reduced motion;
* be cancelable;
* avoid blocking navigation indefinitely;
* clean up classes and listeners;
* preserve focus;
* avoid retaining outgoing pages after completion.

Custom transitions should use a stable lifecycle contract.

# 29. Keep-Alive and Persistent Regions

Support deliberate persistence for:

* application shell;
* sidebar;
* navbar;
* media player;
* search panel;
* selected Live components;
* local Reactive islands;
* Editor sessions.

Persistence must be explicit and bounded.

Do not retain every page automatically.

Provide clear ownership and disposal rules.

# 30. Error Experience

Create human-readable, actionable SDSPA errors.

Instead of:

```text
Target not found.
```

produce a development error similar to:

```text
SDSPA page [app.overview] resolved target [#app],
but layout [app] did not render that selector.

Resolved from:
  application app → layout app → page app.overview

Expected layout:
  resources/views/layouts/app.rnv

Suggested fix:
  add id="app" to the page outlet,
  or override pageTarget on the app layout.
```

Errors should identify:

* page;
* application;
* layout;
* field;
* effective value;
* source of the value;
* likely fix;
* documentation topic;
* stable error code.

Production responses must remain safe and redacted.

# 31. Explainability

Conventions must never become invisible magic.

Provide a way to inspect the effective page contract.

An illustrative command:

```bash
node raw sdspa:explain app.overview
```

could show:

```text
Path                /app/overview
Route name          app.overview
View                sdspa.pages.app.overview
Application         app
Layout              layouts.app
Page target         #app
Layout target       #rn-layout
Layout key          rawnode.app.vuexy.vertical
Build ID            app-development
Morph               true
Preserve scroll     true
Prefetch             intent
Cache                private, 30 seconds
Modules              none
Regions              layout-menu
```

It should also show the origin of every effective field:

```text
layout
  inherited from application [app]

target
  inherited from layout [app]

morph
  inherited from config [sdspa.morph]

title
  declared by page [app.overview]
```

Use the current command architecture and implement only commands justified by the finished system.

# 32. Diagnostics

Extend doctor and diagnostics to detect:

* repeated shell metadata;
* shell metadata drift;
* mismatched layout targets;
* mismatched page targets;
* duplicate page IDs;
* duplicate paths;
* duplicate route names;
* missing application;
* missing layout;
* missing view;
* missing page module;
* missing asset;
* module dependency cycles;
* asset dependency cycles;
* unknown application;
* invalid inheritance;
* conflicting middleware;
* conflicting security policy;
* unbounded auto-discovery;
* runtime/Studio contract drift;
* direct-request/navigation descriptor mismatch.

The diagnostic result should separate:

```text
error
warning
suggestion
migration opportunity
```

# 33. Existing Studio Contracts

The source already contains:

```text
SdspaApplicationDefinition
SdspaPageDefinition
SdspaLayoutDefinition
SdspaDefinitionRegistry
SdspaGenerator
make:sdspa
make:sdspa-page
make:sdspa-layout
```

Audit whether the application-facing experience currently uses these definitions at runtime or whether they remain primarily Studio metadata.

Unify runtime and Studio definitions where doing so removes duplication.

Do not create:

```text
Studio page definition
Runtime page definition
Router page definition
Response page definition
```

as unrelated concepts.

One canonical page contract should flow through all layers.

# 34. Generator Experience

Preserve and improve the current SDSPA generators.

The primary command should be able to create a complete application:

```bash
node raw make:sdspa App
```

A page command should create only the files actually needed:

```bash
node raw make:sdspa-page App/Overview
```

A minimal generated page should not include fifteen static properties that simply restate framework defaults.

Provide meaningful options such as:

```text
--path
--view
--layout
--markdown
--live
--reactive
--editor
--module
--controller
--auth
--tenant
--test
--story
--simple
--full
--dry-run
--diff
--force
```

Use only flags implemented by the finished generator.

Generator requirements:

* infer application from namespace;
* infer path;
* infer page ID;
* infer route name;
* infer view;
* inherit layout;
* create browser module only when requested;
* create tests by default or through a clear policy;
* avoid duplicate route imports;
* use atomic writes;
* support rollback;
* show exactly what was inferred;
* show exactly what was created.

# 35. Application Presets

Support coherent application presets where justified:

```text
blank
standard
dashboard
documentation
vuexy
live
reactive
editor
enterprise
```

Do not create superficial presets that only rename files.

A preset should configure a meaningful combination of:

* layout;
* shell;
* navigation;
* assets;
* modules;
* integration adapters;
* cache;
* prefetch;
* security;
* error handling;
* testing.

Licensed assets must never be redistributed by a generic generator.

A Vuexy preset may reference the application’s existing licensed assets.

# 36. Route and Menu Generation

Evaluate optional generation of:

* application route manifest;
* route-name helpers;
* navigation tree;
* breadcrumbs;
* sitemap;
* page registry;
* command palette;
* search metadata.

Avoid duplicating routes and navigation in separate hand-maintained files.

The page definition should be capable of contributing navigation metadata such as:

```text
label
description
icon
group
order
hidden
permissions
parent
keywords
```

Navigation metadata must not determine authorization.

Authorization remains server-side.

# 37. Controller Integration

Support pages whose data comes from:

* page definition data loader;
* controller;
* service;
* Live component;
* Markdown/docs renderer.

A controller-based page should be able to return an SDSPA page without manually reproducing shell metadata.

An illustrative response might resemble:

```js
return res.page(
  'app.overview',
  {
    projects,
  },
);
```

Add a helper only when it provides a distinct, clean contract over existing `res.render()`.

Do not add aliases merely for naming symmetry.

# 38. Security Defaults

Simpler authoring must not weaken security.

The happy path should inherit:

* same-origin navigation;
* trusted module prefixes;
* inline-script rejection;
* bounded variables;
* middleware;
* route authorization;
* tenant context;
* CSRF policy;
* safe redirects;
* manifest integrity in production.

Auto-discovery and conventions must never allow arbitrary:

* view paths;
* module imports;
* layouts;
* assets;
* redirects;
* shell selectors;
* filesystem traversal.

# 39. Performance

The DX layer must compile away before the hot path where possible.

Requirements:

* no repeated filesystem scanning in production;
* no rebuilding application definitions per request;
* no reparsing layout identity per request;
* no unnecessary deep merges in navigation hot paths;
* immutable compiled defaults;
* bounded registry;
* bounded manifest;
* cached route registration;
* request-only work limited to dynamic data, authorization, title, and head resolution.

Measure:

* application compilation;
* route registration;
* page resolution;
* effective-descriptor resolution;
* direct SSR;
* SDSPA response;
* memory per registered page;
* startup with 100, 1,000, and 10,000 pages.

# 40. Types and IDE Support

Provide JSDoc and declarations for:

* application definitions;
* page definitions;
* layout definitions;
* shell definitions;
* page context;
* page data;
* layout data;
* fluent route methods;
* inferred metadata;
* effective descriptors;
* convention configuration;
* generator options;
* diagnostic results.

IDE completion should reveal common options before advanced protocol-level fields.

Use deprecation annotations for compatibility-only surfaces.

# 41. Documentation Experience

Rewrite SDSPA documentation around progressive disclosure.

The opening tutorial should contain no manual:

* build ID;
* layout key;
* layout version;
* response header;
* manifest object;
* target repetition;
* request path parser.

Suggested documentation flow:

```text
1. Create an SDSPA application
2. Add a page
3. Add a link
4. Load page data
5. Add a page module
6. Add authentication
7. Customize navigation
8. Customize the shell
9. Inspect the effective descriptor
10. Deploy with a manifest
```

Provide a section called:

```text
What RawNode inferred for you
```

This should explain the internal depth after the developer has already succeeded.

# 42. Required Before-and-After Demonstration

Use the uploaded working example as the baseline.

Show:

## Before

The complete current pattern using:

```text
requestPath()
layoutData()
examplePage()
APP_SHELL
APP_ROUTE_META
appRenderOptions()
Router.sdspa()
Router.spa()
```

## After: basic route

Show the shortest safe equivalent.

## After: page class

Show the canonical reusable page-definition equivalent.

## After: convention-only page

Show the minimal file-only equivalent.

## After: advanced override

Show that the full explicit contract remains available.

Prove that all four forms compile to the same effective page descriptor.

# 43. Backward Compatibility

Preserve:

* `Router.sdspa()`;
* `Router.spa()`;
* `Router.liveSpa()`;
* current object options;
* current `APP_SHELL` pattern;
* current route metadata;
* current response options;
* current protocol version 3;
* protocol version 2 compatibility;
* current browser runtime;
* current page modules;
* current layouts;
* current Studio definitions;
* current manifests;
* current generators;
* current diagnostics.

Provide a migration path that allows applications to simplify incrementally.

Do not require an immediate rewrite.

# 44. Migration Tooling

Create diagnostics or tooling capable of recognizing repeated route boilerplate.

It should detect patterns such as:

```text
same layout repeated across routes
same target repeated
same layout target repeated
same layout version repeated
same layout key repeated
same build ID repeated
same morph policy repeated
same scroll policy repeated
same layout-data builder repeated
```

It should recommend:

```text
extract application
extract layout
create app page base
move layout data to app provider
use route group
use auto-discovered page
```

An automated rewrite tool may be provided only if it is deterministic, dry-run-first, and reversible.

# 45. Testing Requirements

Use `node:test` and existing RawNode testing infrastructure.

## DX contract tests

Test that a minimal page can be created with:

* one inline route;
* one page class;
* one convention-only page.

Assert all compile to the same effective descriptor.

## Inheritance tests

Test:

* global defaults;
* application defaults;
* layout defaults;
* group defaults;
* page overrides;
* request overrides;
* `undefined` inheritance;
* explicit clearing;
* array merge behavior;
* metadata origins.

## Convention tests

Test:

* ID inference;
* path inference;
* route-name inference;
* view inference;
* module inference;
* collision detection;
* namespace behavior;
* explicit overrides.

## Shell tests

Test:

* one shell declaration;
* shell identity propagation;
* direct request;
* SDSPA request;
* layout persistence;
* build mismatch;
* selector mismatch;
* shell switch.

## Data tests

Test:

* application data;
* layout data;
* page data;
* request context;
* cancellation;
* tenant data;
* auth data;
* no cross-request state leakage.

## Generator tests

Test:

* minimal page;
* advanced page;
* Markdown page;
* Live page;
* Reactive page;
* application generation;
* dry run;
* diff;
* force;
* atomic rollback;
* no duplicate imports;
* no redundant defaults.

## Browser UX tests

Test:

* pending navigation state;
* progress delay;
* duplicate-click suppression;
* prefetch;
* focus;
* scroll;
* back;
* forward;
* error recovery;
* offline;
* reduced motion;
* transitions;
* dirty-form guard;
* no manual refresh.

# 46. Real-Browser Validation

Use the existing zero-dependency browser-testing approach.

Where Chromium is available, use Chrome DevTools Protocol through primitive Node.js and RawNode WebSocket facilities.

Validate:

* direct first load;
* same-shell navigation;
* page with no module;
* page with module;
* page with Live component;
* page with Reactive island;
* page with Editor region;
* back and forward;
* focus restoration;
* scroll restoration;
* navigation feedback;
* transition cleanup;
* offline state;
* build mismatch;
* no duplicate listeners;
* no duplicate page modules;
* no full document reload during healthy navigation.

Report unexecuted browser checks honestly.

# 47. Required Implementation Process

Follow this order:

1. audit current SDSPA authoring surfaces;
2. identify every repeated responsibility in the uploaded example;
3. determine which values RawNode can infer safely;
4. identify current application/page/layout definitions;
5. determine whether Studio contracts should be promoted to Core;
6. create architecture decision records;
7. design the experience levels;
8. choose one canonical happy path;
9. define inheritance and merge rules;
10. define the effective-descriptor compiler;
11. define conventions;
12. define diagnostics;
13. show the complete proposed directory structure;
14. implement the first complete vertical slice;
15. provide tests;
16. migrate the uploaded example;
17. validate direct and SDSPA requests;
18. provide final acceptance evidence.

Do not begin with code.

# 48. Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical Authoring Surfaces**
2. **Current Developer-Experience Pain Map**
3. **Current End-User Experience Pain Map**
4. **Design Principles**
5. **Architecture Decision Records**
6. **Developer-Experience Levels**
7. **Canonical Happy-Path API**
8. **Complete Proposed Directory Structure**
9. **Application, Shell, Layout, and Page Ownership**
10. **Inheritance and Merge Semantics**
11. **Effective Descriptor Compiler**
12. **Page Context and Data Providers**
13. **Fluent Router and Route Groups**
14. **Convention-Based Discovery and Registration**
15. **Assets, Modules, Regions, and Integrations**
16. **Navigation, Menus, Breadcrumbs, and Route Names**
17. **End-User Navigation Experience**
18. **Links, Forms, Loading, Transitions, and Offline**
19. **Errors, Explainability, Diagnostics, and Studio**
20. **Console Commands and Generators**
21. **Types and IDE Experience**
22. **Security and Production Manifest Behavior**
23. **Performance and Scalability**
24. **Complete Implementation**
25. **Complete Tests**
26. **Before-and-After Migration of the Uploaded Example**
27. **Real-Browser Validation**
28. **Backward Compatibility and Migration**
29. **Run and Verification Procedure**
30. **Final Acceptance Checklist**

# 49. Mandatory Code-Change Protocol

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

Never use placeholder code.

# 50. Optional Upgrade Overlay

When practical, produce:

```text
rawnode-sdspa-experience/
├── src/
├── resources/
├── config/
├── types/
├── tests/
├── examples/
├── tools/
├── docs/
├── install.mjs
├── rollback.mjs
├── MANIFEST.json
└── README.md
```

The installer must:

* dry-run by default;
* create backups;
* verify source checksums;
* detect conflicts;
* use atomic writes;
* run syntax checks;
* verify imports;
* verify package exports;
* verify generated manifests;
* run tests;
* support rollback;
* add no external dependency.

# 51. Final Acceptance Criteria

The redesign is complete only when:

1. The uploaded route example continues to work unchanged.
2. `Router.sdspa()` remains compatible.
3. `Router.spa()` remains compatible.
4. `Router.liveSpa()` remains compatible.
5. Protocol version 3 remains canonical.
6. Protocol version 2 compatibility remains available.
7. The browser runtime is not duplicated.
8. The router is not duplicated.
9. The page descriptor is not duplicated.
10. The layout descriptor is not duplicated.
11. Studio and runtime definitions do not drift.
12. One application definition owns shared defaults.
13. One shell definition owns shell identity.
14. A shell is declared once.
15. A basic page does not repeat its layout.
16. A basic page does not repeat its page target.
17. A basic page does not repeat its layout target.
18. A basic page does not repeat its layout version.
19. A basic page does not repeat its layout key.
20. A basic page does not repeat its build ID.
21. A basic page does not repeat its morph policy.
22. A basic page does not repeat its scroll policy.
23. A basic page does not implement `requestPath()`.
24. A basic page does not implement route-local layout data.
25. Application layout data is injected automatically.
26. Current path is available through page context.
27. Current route name is available through page context.
28. Menu providers receive normalized navigation context.
29. A basic page can be created through one concise route declaration.
30. A page class can declare only its differences.
31. Convention-only registration works.
32. Production convention discovery uses a manifest.
33. Route IDs are inferred deterministically.
34. Route names are inferred deterministically.
35. View names are inferred deterministically.
36. Convention collisions fail clearly.
37. Every inherited field is inspectable.
38. Every effective field reports its source.
39. One command can explain a page’s effective descriptor.
40. Error messages include actionable fixes.
41. Generated pages contain no redundant defaults.
42. Browser modules are created only when needed.
43. Direct document and SDSPA navigation use the same page contract.
44. Direct first load remains complete.
45. Same-shell navigation preserves the layout.
46. Same-shell navigation causes no full reload.
47. Navigation feedback works by default.
48. Fast navigation does not flash a loading indicator.
49. Duplicate navigation is suppressed.
50. Stale navigation cannot commit.
51. Focus restoration works.
52. Scroll restoration works.
53. Back navigation works.
54. Forward navigation works.
55. Reduced-motion preferences are respected.
56. Dirty-form navigation is handled safely.
57. Offline state is visible.
58. Error recovery is available.
59. Internal links require no unnecessary special markup.
60. Full-navigation opt-out remains available.
61. Security defaults are inherited.
62. Authorization remains server-side.
63. Auto-discovery cannot import arbitrary modules.
64. Production manifests are bounded.
65. Production registries freeze.
66. No runtime filesystem scanning occurs in production.
67. Descriptor resolution is not repeated unnecessarily.
68. No hidden cross-request state exists.
69. No duplicate page-module mount occurs.
70. No duplicate listener occurs.
71. No timer leak occurs.
72. No observer leak occurs.
73. No active navigation survives shutdown.
74. Finite SDSPA commands start no transport.
75. Finite generators start no application services.
76. Generated code passes syntax checks.
77. Type declarations match runtime APIs.
78. Unit tests pass.
79. integration tests pass.
80. real-browser validation status is reported honestly.
81. No external dependency is introduced.
82. No current working SDSPA behavior is silently removed.
83. The low-level explicit API remains available.
84. The primary documentation begins with the simple happy path.
85. Developers can discover the internal effective contract when needed.

The finished system should establish RawNode SDSPA as:

```text
simple by default
explicit when necessary
convention-driven
manifest-backed
fully inspectable
layout-aware
asset-correct
module-lifecycle-aware
history-correct
focus-correct
scroll-correct
accessible
secure
observable
zero-dependency
production-ready
enterprise-ready
```

The defining experience should be:

```text
Create a page.
Give it a path, view, and title.
RawNode safely handles the rest.
```
