# RawNode SDSPA Application Experience 1.0.0

> Extreme depth internally. Exceptional simplicity externally.

This report is the implementation record for the source-grounded RawNode SDSPA application-authoring and navigation-experience overlay. It preserves the canonical protocol, manager, descriptor, route, response, browser, Live, Reactive, View, and Foundation execution paths while adding one inspectable authoring layer above them.

## 1. **Source Audit and Canonical Authoring Surfaces**

### Canonical runtime map

| Surface | Classification | Canonical path | Result |
|---|---|---|---|
| Server package API | Canonical server API | `src/sdspa/index.js` | Continues exporting the dedicated SDSPA module and now also exports `./application/index.js`. |
| Server manager | Canonical server API | `src/sdspa/server/SdspaManager.js` | Remains the sole page-building, response-transformation, security, and protocol manager. |
| Service provider | Canonical integration | `src/sdspa/integrations/SdspaServiceProvider.js` | Owns container bindings and now binds `sdspa.experience`, `sdspa.compiler`, `sdspa.applications`, and `sdspa.conventions`. |
| Foundation provider | Compatibility re-export | `src/foundation/providers/SdspaServiceProvider.js` | Still delegates to the dedicated module; no second provider was created. |
| Route integration | Framework integration | `src/routes/http/Router.js` | Existing `Router.app()`, `Router.sdspa()`, `Router.spa()`, and `Router.liveSpa()` remain; fluent authoring is additive. |
| Response integration | Framework integration | `src/routes/http/Response.js` | `render()` and `docs()` now compile the effective page contract before View rendering, then continue through the canonical manager. |
| Browser client | Canonical browser API | `resources/assets/js/sdspa/index.js` | Remains the singleton boot surface and now exposes the default navigation-experience runtime. |
| Browser compatibility entry | Framework integration | `resources/assets/js/rawnode-sdspa.js` | Still delegates to `./sdspa/index.js`; it does not duplicate the client. |
| Protocol v3 | Canonical protocol | `src/sdspa/core/constants.js`, `src/sdspa/protocol/` | Version 3 remains canonical. |
| Protocol v2 | Compatibility protocol | `src/sdspa/protocol/compatibility.js` | Remains available and delegates to canonical implementations. |
| View integration | Framework integration | `src/foundation/providers/ViewServiceProvider.js`, RawNode View | Continues owning RNV, Markdown, layout inheritance, import maps, and docs resolution. |
| Live integration | Framework integration | `Router.liveSpa()`, Live adapter | Live remains component owner; SDSPA remains page-navigation owner. |
| Reactive integration | Framework integration | SDSPA integration manager + Reactive runtime | Reactive hydrates committed islands and does not become a second page router. |
| Studio definitions | Promoted/re-exported contracts | `src/sdspa/application/` plus Studio compatibility contracts | Application, page, and layout authoring definitions now have a runtime-owned canonical home. |

### Active boot path

```text
config/sdspa.js
    ↓
SdspaServiceProvider
    ↓
sdspa.manager + sdspa.experience + sdspa.compiler
    ↓
Router/Response integration
    ↓
SdspaManager + protocol v3
    ↓
/assets/js/rawnode-sdspa.js
    ↓
resources/assets/js/sdspa/index.js
    ↓
one SdspaClient singleton
```

No new page descriptor, layout descriptor, browser router, history owner, or asset runtime was introduced. The overlay compiles developer-facing declarations into the existing canonical runtime contract.

## 2. **Current Developer-Experience Pain Map**

The audited explicit API was powerful but made ordinary pages repeat framework-owned information:

```text
layout view
page target
layout target
layout version
layout key
build identity
morph policy
scroll policy
title strategy
request-path parsing
layout data
menu data
route metadata
```

The repeated `APP_SHELL`, `requestPath()`, route-local `layoutData()`, and copied SDSPA options created five risks:

1. shell identity drift between pages;
2. direct-request and SDSPA-request drift;
3. inconsistent menus and current-route state;
4. accidental security-policy weakening;
5. generated code that teaches infrastructure rather than application intent.

The new application experience removes those repetitions from the happy path while preserving every explicit option as an escape hatch.

## 3. **Current End-User Experience Pain Map**

The canonical client already handled transactional navigation, but applications still had to provide consistent feedback and guard behavior themselves. Common UX gaps were:

```text
no immediate acknowledgement after a click
progress indicators flashing on fast requests
repeated clicks starting equivalent navigation work
dirty forms navigating without a deliberate decision
o default offline state marker
error recovery varying by application
page readiness not reflected consistently in ARIA state
```

The new `NavigationExperience` adds delayed feedback, minimum-visible timing, duplicate-active-navigation suppression, dirty-form tracking, online/offline state, accessibility announcements, and in-shell retry/recovery without becoming another router.

## 4. **Design Principles**

1. **One canonical execution path.** Simple and advanced pages compile to the existing manager and protocol.
2. **Declare differences, inherit the rest.** A page primarily declares path, view, title, data, and authorization.
3. **No hidden magic.** Every effective value has an origin and can be explained.
4. **Direct and SDSPA requests share one contract.** Compilation occurs before View rendering in both cases.
5. **One owner per concern.** SDSPA owns page navigation; View owns rendering; Live owns Live roots; Reactive owns Reactive islands.
6. **Production is manifest-backed.** Development discovery is optional; production does not require runtime filesystem scanning.
7. **Security remains server-side and inherited.** Authorization and origin/module policies are not delegated to the browser.
8. **No unnecessary browser code.** A page receives a browser module only when it declares client lifecycle behavior.
9. **Compatibility is additive.** Existing explicit APIs and protocol-v2 compatibility remain available.
10. **Finite commands stay finite.** Compile, explain, list, migrate-scan, and generators do not start application transports.

## 5. **Architecture Decision Records**

### ADR-001 — Promote application authoring into the canonical module

Application, page, and shell definitions now live in `src/sdspa/application/`. Studio consumes/re-exports these contracts rather than owning an independent runtime model.

### ADR-002 — Compile one effective descriptor

`SdspaDescriptorCompiler` merges global, application, shell, route-group, page, route, and request layers into one immutable `SdspaEffectiveDescriptor` with field-origin metadata.

### ADR-003 — Compile before rendering

`Response.render()` and `Response.docs()` call the application experience before View rendering. This allows inherited application data, menu state, title, current path, shell identity, and layout data to affect both the full document and the SDSPA response.

### ADR-004 — Preserve the canonical manager

`SdspaManager` remains the only server runtime that builds page descriptors, enforces security, negotiates protocol versions, and transforms rendered documents.

### ADR-005 — One browser navigation owner

`SdspaClient` remains the sole owner of links, history, fetches, cancellation, DOM commit, assets, and page modules. `NavigationExperience` observes and augments lifecycle events only.

### ADR-006 — Manifest-backed production discovery

Development may scan bounded configured definition roots. Production loads an explicit schema-v2 application manifest and verifies definition IDs and fingerprints.

### ADR-007 — Explicit clearing is distinct from inheritance

`undefined` means inherit. `SDSPA_CLEAR` or `clearSdspa()` means remove the inherited value. This prevents `null`, omission, and clearing from being ambiguous.

### ADR-008 — Arrays append and deduplicate by contract

Middleware, assets, modules, regions, tags, integrations, and layout assets append across layers and deduplicate stably. Other arrays replace unless explicitly modeled otherwise.

### ADR-009 — Compatibility route methods remain aliases

`Router.spa()` and `Router.sdspa()` continue delegating through `Router.app()`. `Router.liveSpa()` continues selecting the Live adapter. Fluent methods update the same route options consumed by the existing manager.

### ADR-010 — Browser feedback is delayed, bounded, and accessible

Fast navigation does not flash progress UI. Slow navigation gains pending state and announcement. Errors remain in-shell when hard fallback is disabled.

## 6. **Developer-Experience Levels**

### Level 1 — One route and one view

```js
Router
  .sdspa('/about', 'about')
  .title('About')
  .name('about');
```

### Level 2 — Application-aware route

```js
Router.sdspaGroup('support', {
  prefix: '/support',
  name: 'support.',
}, (router) => {
  router.sdspa('/', OverviewPage).name('overview');
  router.sdspa('/tickets', TicketsPage).name('tickets');
});
```

### Level 3 — Page definition class

```js
export default class OverviewPage extends SdspaPageDefinition {
  static application = 'support';
  static path = '/support';
  static view = 'sdspa.pages.support.overview';
  static title = 'Support Overview';

  static async data(context) {
    return {
      openTickets:
        await context.resolve('support.tickets')?.countOpen?.({
          user: context.user,
        }) ?? 0,
    };
  }
}
```

### Level 4 — Convention-only page

```text
app/Sdspa/Pages/Support/OverviewPage.js
resources/views/sdspa/pages/support/overview.rnv
```

Development discovery can register it; production uses the compiled application manifest.

### Level 5 — Explicit low-level control

```js
Router.sdspa('/reports', ReportsPage, {
  layout: 'layouts.reports',
  target: '#report-page',
  layoutTarget: '#report-shell',
  assets: [...],
  modules: [...],
  security: {...},
});
```

This remains supported and compiles through the same descriptor compiler.

## 7. **Canonical Happy-Path API**

The preferred starting point is intentionally small:

```js
import { Router } from '#Router';

Router
  .sdspa('/about', 'about')
  .title('About')
  .name('about');
```

The effective shell, targets, build, security, morphing, focus, history, scroll, cache, and prefetch policies come from the registered application and shell. The route can add only what differs:

```js
Router
  .sdspa('/reports', ReportsPage)
  .title('Reports')
  .authorize('reports.view')
  .transition('fade')
  .cache(false)
  .name('reports');
```

The method names added by the overlay are:

```text
sdspaOptions()
application()
shell()
title()
description()
data()
authorize()
layout()
transition()
cache()
prefetch()
assets()
modules()
regions()
sdspaGroup()
```

## 8. **Complete Proposed Directory Structure**

```text
src/sdspa/
├── application/
│   ├── SdspaApplicationDefinition.js
│   ├── SdspaApplicationRegistry.js
│   ├── SdspaAuthoringError.js
│   ├── SdspaConventionResolver.js
│   ├── SdspaDescriptorCompiler.js
│   ├── SdspaEffectiveDescriptor.js
│   ├── SdspaExperienceManager.js
│   ├── SdspaPageContext.js
│   ├── SdspaPageDefinition.js
│   ├── SdspaShellDefinition.js
│   ├── define.js
│   ├── merge.js
│   ├── support.js
│   └── index.js
├── console/
│   ├── SdspaApplicationsCommand.js
│   ├── SdspaCompileCommand.js
│   ├── SdspaExplainCommand.js
│   ├── SdspaMigrateScanCommand.js
│   └── SdspaPagesCommand.js
├── core/
├── contracts/
├── protocol/
├── server/
├── security/
├── observability/
├── studio/
└── index.js

resources/assets/js/sdspa/
├── client/
├── assets/
├── dom/
├── protocol/
├── integrations/
├── experience/
│   ├── NavigationExperience.js
│   └── index.js
└── index.js

types/
├── application.d.ts
├── router.d.ts
├── index.d.ts
└── sdspa-application.d.ts

examples/
├── minimal/
├── support-portal/
└── tenant-console/

tests/
├── application-authoring.test.mjs
├── router-dx.test.mjs
├── response-integration.test.mjs
├── browser-experience.test.mjs
├── studio-generator.test.mjs
└── fixtures/

tools/
├── browser-validation.mjs
├── check-source.mjs
└── test-installer.mjs
```

## 9. **Application, Shell, Layout, and Page Ownership**

### Application

Owns domain-level defaults and context:

```text
base path
route-name namespace
default shell
middleware
security
data provider
layout-data provider
menu provider
authorization
discovery policy
```

### Shell

Owns persistent browser identity:

```text
layout view
layout target
page target
version
compatibility key
build ID
import-map identity
shell assets
shell modules
persistent regions
default focus/scroll/transition policy
```

### Page

Owns differences:

```text
path
view
title
data
authorization
page assets
page modules
page regions
page-specific cache/prefetch/transition overrides
```

### Runtime ownership

| Area | Owner |
|---|---|
| Persistent layout shell | SDSPA layout runtime |
| Main page outlet | SDSPA page runtime |
| Named server region | SDSPA region runtime |
| Managed head | SDSPA head manager |
| Page assets/modules | SDSPA asset/module runtime |
| Live component root | RawNode Live |
| Reactive island | RawNode Reactive |
| Editor canvas | RawNode Editor integration |
| RNV/Markdown/layout rendering | RawNode View |

## 10. **Inheritance and Merge Semantics**

Precedence is deterministic:

```text
global defaults
    ↓
application defaults
    ↓
shell defaults
    ↓
route-group defaults
    ↓
page definition
    ↓
route overrides
    ↓
request overrides
```

Rules:

- `undefined`: inherit;
- `SDSPA_CLEAR` / `clearSdspa()`: clear the inherited value;
- plain objects: merge recursively;
- append-array fields: append and stable-deduplicate;
- other arrays: replace;
- scalar values: highest declared layer wins;
- unsafe prototype keys: ignored/rejected;
- origins: recorded as `{ source, precedence, action }`.

Append-array fields include:

```text
middleware
assets
layoutAssets
modules
regions
tags
integrations
```

## 11. **Effective Descriptor Compiler**

`SdspaDescriptorCompiler.compile()` performs one bounded request-time compilation:

```text
resolve application
resolve/infer page
resolve shell
create request-scoped page context
authorize application/page/route
merge descriptor layers
resolve application data
resolve shell/layout data
resolve page data
resolve route props
resolve menu
resolve title/head
create immutable effective descriptor
attach field origins and fingerprint
```

The returned `SdspaEffectiveDescriptor` exposes:

```text
application
shell
page
context
options
origins
layers
fingerprint
```

The manager stores the effective descriptor on the route options non-enumerably for reuse, preventing repeated compilation during the same response transformation.

## 12. **Page Context and Data Providers**

`SdspaPageContext` is request-scoped and immutable. It exposes:

```text
app
req
res
route
routeName
currentPath
url
method
params
query
headers
user
tenant
session
locale
requestId
traceId
signal
isInitial
isSdspa
application
shell
page
config
```

Helpers include:

```js
context.resolve('projects');
context.routeIs('support.*');
context.urlFor('support.tickets', { id: 10 });
context.throwIfAborted();
```

Application, shell, page, and route providers receive the same normalized context. New context objects are created per request; no request data is retained in shared definitions.

## 13. **Fluent Router and Route Groups**

The fluent API updates the existing route record’s `_sdspaOptions` and mirrored route metadata. It does not register another route type.

```js
Router
  .sdspa('/overview', OverviewPage)
  .title('Overview')
  .authorize('overview.view')
  .name('overview');
```

Application-aware groups propagate path, route-name prefix, application identity, and defaults:

```js
Router.sdspaGroup('docs', {
  prefix: '/docs',
  name: 'docs.',
  shell: 'docs',
  cache: { ttlMs: 30_000 },
}, (router) => {
  router.sdspa('/overview', OverviewPage).name('overview');
});
```

Compatibility remains:

```text
Router.spa()      → Router.app()
Router.sdspa()    → Router.app()
Router.liveSpa()  → Router.app() with adapter: live
```

`RouteRegistrar` exposes the same fluent methods under prefix/name registrars.

## 14. **Convention-Based Discovery and Registration**

The convention resolver can infer:

```text
application ID
page ID
route path
route name
view name
shell selection
```

Typical mapping:

```text
app/Sdspa/Pages/App/OverviewPage.js
    → application: app
    → page ID: app.overview
    → path: /overview or application-prefixed path
    → route name: app.overview
    → view: sdspa.pages.app.overview
```

Development discovery is bounded by configured roots and maximum-file limits. Every discovered file is realpath-checked against its configured root. Production loads a schema-v2 manifest containing bounded module paths, export names, IDs, and fingerprints. Arbitrary runtime imports are rejected.

## 15. **Assets, Modules, Regions, and Integrations**

The overlay does not change the canonical asset or module descriptors. It lets declarations inherit cleanly from application, shell, group, page, route, and request layers.

### Page asset

```js
static assets = [{
  id: 'tenant-overview-css',
  type: 'style',
  url: '/assets/css/tenant-overview.css',
  scope: 'page',
  required: true,
  critical: true,
  blocking: true,
}];
```

### Page module

```js
static modules = [{
  id: 'tenant-overview',
  specifier: '#sdspa-app/modules/tenant-overview',
  scope: 'page',
  required: true,
  mount: 'mount',
  unmount: 'unmount',
}];
```

The canonical client still prepares required assets/modules before declaring readiness, unmounts outgoing modules, commits the DOM, mounts incoming modules, and rolls back on failure.

Named regions remain canonical descriptors. Application authors can declare region identity without repeating the shell contract. Live, Reactive, and Editor continue activating through the existing integration manager.

## 16. **Navigation, Menus, Breadcrumbs, and Route Names**

Menu providers receive `SdspaPageContext`, so they no longer parse request paths manually:

```js
static async menu(context) {
  return [
    {
      label: 'Overview',
      href: context.urlFor('support.overview'),
    },
    {
      label: 'Tickets',
      href: context.urlFor('support.tickets'),
    },
  ];
}
```

The compiler injects normalized navigation data into layout data:

```text
navigation
menu
appMenu
currentPath
currentRouteName
pageContext
```

Route names remain owned by RawNode Routes. SDSPA consumes them; it does not create a second URL generator.

## 17. **End-User Navigation Experience**

Default experience behavior:

```text
click acknowledgement is immediate
visual progress is delayed to avoid flicker
minimum-visible duration prevents flashing
equivalent active navigation shares one promise
stale navigation remains governed by the canonical client cancellation model
ready clears aria-busy and pending classes
errors expose in-shell recovery UI
offline state is visible on the document root
accessibility announcements describe progress and completion
reduced-motion preferences disable nonessential transitions
```

The experience runtime is lifecycle-driven and has no fetch, history, DOM-commit, asset, or module authority of its own.

## 18. **Links, Forms, Loading, Transitions, and Offline**

### Links

Normal same-origin links remain enough:

```html
<a href="/support/tickets">Tickets</a>
```

Full navigation opt-out remains available through the current SDSPA opt-out markers and native browser semantics such as external origins, downloads, or non-`_self` targets.

### Forms

The experience layer watches marked dirty forms, records dirty state on input/change, and asks for a deliberate decision before navigation. The canonical client still owns form interception and request execution.

### Loading

`NavigationExperience` manages:

```text
data-rn-sdspa-state
aria-busy
pending-link state
progress visibility
status announcements
```

### Transitions

Page or shell defaults can provide transition descriptors; per-page overrides are optional. Reduced-motion is respected.

### Offline

The document receives online/offline dataset and class state. A failed navigation can remain in-shell with retry instead of silently discarding the current page.

## 19. **Errors, Explainability, Diagnostics, and Studio**

Authoring errors use explicit codes and fixes, including:

```text
SDSPA_APPLICATION_NOT_RESOLVED
SDSPA_SHELL_NOT_RESOLVED
SDSPA_PAGE_FORBIDDEN
SDSPA_DISCOVERY_PATH_ESCAPE
SDSPA_MANIFEST_MODULE_UNSAFE
SDSPA_MANIFEST_FINGERPRINT_MISMATCH
```

`sdspa:explain` exposes the effective application, shell, page, values, origins, layers, and fingerprint for a path. `sdspa:migrate:scan` detects repeated shell infrastructure in existing routes without rewriting by default.

Studio application/page/layout contracts now delegate to canonical application definitions, preventing Studio/runtime drift. Existing Studio asset, region, module, form, and integration contracts remain unchanged.

## 20. **Console Commands and Generators**

New commands:

```text
sdspa:applications   list registered applications
sdspa:pages          list registered effective pages
sdspa:explain        explain one effective descriptor and its origins
sdspa:compile        compile the production application manifest
sdspa:migrate:scan   find verbose/repeated route contracts
```

The generator now favors concise output:

```text
minimal page
    → page definition + view only

page with --module
    → page definition + view + browser module

application
    → application definition + shell definition + layout
```

It does not create a browser module for a page that has no browser lifecycle behavior.

## 21. **Types and IDE Experience**

The overlay includes declarations for:

```text
SdspaApplicationDefinition
SdspaShellDefinition
SdspaPageDefinition
SdspaPageContext
SdspaEffectiveDescriptor
SdspaExperienceManager
SDSPA_CLEAR
clearSdspa()
defineSdspaApplication()
defineSdspaShell()
defineSdspaPage()
fluent Router methods
```

`tsconfig.types.json` and `tests/types/consumer.ts` verify consumer-facing imports. The type test passed with strict `NodeNext` resolution.

## 22. **Security and Production Manifest Behavior**

Security invariants:

- authorization runs on the server before page data is rendered;
- application, page, and route authorizers compose rather than replace one another silently;
- same-origin, asset-origin, module-prefix, CSP, and protocol policies continue through the canonical manager;
- discovery roots are bounded and realpath-checked;
- manifest module paths cannot be absolute or contain `..`;
- manifest imports must remain within the configured definition root;
- IDs and fingerprints must match the compiled manifest;
- production can require the manifest and freeze the registry;
- request-scoped user/tenant/session state is never stored on shared definitions.

The compatibility profiles remain canonical: enterprise enables strict assets/modules, production disables permissive discovery and requires a strict manifest, and strict also requires stronger CSP/script behavior.

## 23. **Performance and Scalability**

The authoring layer is designed off the hot path where possible:

```text
definition normalization     → construction/boot
convention discovery         → development boot or compile command
production discovery         → manifest import
registry freezing            → boot
route options                → route registration
request descriptor merge     → one bounded compile per response
page descriptor/protocol     → existing canonical manager
browser commit               → existing canonical client
```

Additional safeguards:

- bounded registry counts;
- bounded discovery files;
- deterministic fingerprints;
- stable array deduplication;
- no production filesystem scan when manifest-required;
- no duplicate active navigation fetch;
- no second browser runtime;
- no browser module generated by default;
- no cross-request mutable context;
- shutdown clears experience listeners and active state.

## 24. **Complete Implementation**

The overlay contains 41 installable files:

```text
16 authoritative updates
25 additive files
```

Major implementation units:

```text
application definitions and registry
effective descriptor compiler
request-scoped page context
convention resolver
experience manager
fluent Router integration
pre-render Response integration
manager descriptor reuse
navigation feedback runtime
Studio contract promotion
concise Studio generator templates
console commands
type declarations
```

Exact payload checksums are in `OVERLAY.json` and `MANIFEST.json`. Exact source-to-payload patches are under `patches/`. The exhaustive Anchor/Action/Payload record is `CHANGE_LEDGER.md`.

## 25. **Complete Tests**

Executed automated coverage:

```text
17 node:test behavior tests passed
236 JavaScript files passed node --check
strict TypeScript consumer check passed
installer dry-run/apply/reapply/rollback passed
41 installable files checksum-verified
16 original files restored by rollback
25 created files removed by rollback
```

Behavior tests cover:

```text
inline/class/convention equivalence
inheritance and origins
explicit clearing
array append/deduplication
server authorization
request isolation
manifest generation/import restrictions
page context
menu/layout data
fluent routes and groups
spa/sdspa/liveSpa compatibility
Response.render pre-render compilation
Response.docs pre-render compilation
navigation feedback
duplicate navigation suppression
Studio generation rules
```

## 26. **Before-and-After Migration of the Uploaded Example**

### Before

```js
Router.sdspa('/app/sdspa/overview', 'sdspa.pages.example', {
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
  props: (req) => ({ currentPath: requestPath(req) }),
  layoutData: (req) => ({
    appCurrentPath: requestPath(req),
    appMenu: createAppMenu(requestPath(req)),
  }),
});
```

### After: basic route

```js
Router
  .sdspa('/app/overview', 'app.overview')
  .title('Overview')
  .name('app.overview');
```

### After: page class

```js
export default class OverviewPage extends SdspaPageDefinition {
  static application = 'app';
  static path = '/app/overview';
  static view = 'app.overview';
  static title = 'Overview';
}
```

### After: convention-only page

```text
app/Sdspa/Pages/App/OverviewPage.js
resources/views/sdspa/pages/app/overview.rnv
```

### After: explicit override

```js
Router
  .sdspa('/app/reports', ReportsPage)
  .cache(false)
  .transition('fade')
  .regions(['page-toolbar'])
  .name('app.reports');
```

The old explicit form continues to work unchanged.

## 27. **Real-Browser Validation**

A zero-dependency Chromium DevTools Protocol harness is included at `tools/browser-validation.mjs`. It is designed to validate:

```text
direct first load
singleton navigation owner
same-shell fetch navigation
no beforeunload on healthy navigation
dirty-form cancellation
duplicate-navigation suppression
required stylesheet readiness
page-module mount/unmount
focus restoration
back/forward
online/offline state
in-shell error recovery
no hard fallback
no duplicate page-module activation
```

Execution status in this build environment:

```text
Chromium found: yes
CDP available: yes
HTTP navigation executed: no
Reason: managed Chromium URLBlocklist contains "*"
Result: honestly reported as skipped, not passed
```

The harness detects this policy before launching the test. On an unrestricted Chromium installation, run `node tools/browser-validation.mjs` to execute the full matrix.

## 28. **Backward Compatibility and Migration**

Preserved contracts:

```text
Router.app()
Router.sdspa()
Router.spa()
Router.liveSpa()
explicit route options
protocol v3
protocol v2 compatibility
canonical SdspaManager
canonical SdspaClient
rawnode-sdspa.js entrypoint
existing Studio imports
existing Foundation compatibility provider
```

Migration is incremental:

1. install the overlay;
2. keep existing routes working;
3. define one application and shell;
4. remove repeated route options gradually;
5. move request-path/menu/layout data into application or shell providers;
6. compile the production manifest;
7. use `sdspa:explain` to compare effective descriptors before deleting adapters.

The included `sdspa:migrate:scan` is report-only. The package installer is dry-run-first, checksum-guarded, atomic, backed up, and reversible.

## 29. **Run and Verification Procedure**

### Package verification

```bash
node tools/check-source.mjs
node --test tests/*.test.mjs
tsc -p tsconfig.types.json --pretty false
node tools/test-installer.mjs
node tools/browser-validation.mjs
```

### Install dry run

```bash
node install.mjs \
  --root=/absolute/path/to/rawnode
```

### Apply

```bash
node install.mjs \
  --root=/absolute/path/to/rawnode \
  --apply
```

### Rollback preview

```bash
node rollback.mjs \
  --root=/absolute/path/to/rawnode
```

### Rollback

```bash
node rollback.mjs \
  --root=/absolute/path/to/rawnode \
  --apply
```

### Application commands after install

```bash
node raw sdspa:applications
node raw sdspa:pages
node raw sdspa:explain /about
node raw sdspa:compile
node raw sdspa:migrate:scan
node raw sdspa:doctor
node raw serve
```

## 30. **Final Acceptance Checklist**

### Passed in automated validation

- [x] Existing route methods preserved.
- [x] Protocol v3 remains canonical.
- [x] Protocol-v2 compatibility remains exported.
- [x] No second server manager or browser client introduced.
- [x] One application definition owns shared defaults.
- [x] One shell definition owns shell identity.
- [x] Basic route omits layout/targets/version/key/build/morph/scroll.
- [x] Page class declares only differences.
- [x] Convention inference is deterministic and collision-checked.
- [x] Every effective field can report its source.
- [x] `sdspa:explain` exposes the effective contract.
- [x] Direct View and docs rendering use the compiled contract before rendering.
- [x] Authorization remains server-side.
- [x] Request data is isolated.
- [x] Production manifest paths and fingerprints are validated.
- [x] Generated pages omit redundant browser modules.
- [x] Navigation feedback and duplicate suppression have automated tests.
- [x] Source syntax, unit/integration tests, types, and installer rollback pass.
- [x] No external runtime dependency introduced.

### Requires acceptance in the target RawNode application

- [ ] Run real-browser harness on unrestricted Chromium.
- [ ] Confirm the target application’s published browser assets match payload paths.
- [ ] Confirm direct request and SDSPA request through the real Unified server.
- [ ] Confirm Live, Reactive, and Editor integrations under the target layouts.
- [ ] Confirm CSP, import-map, tenant, Auth, Session, and Access policies in the deployment profile.
- [ ] Compile and verify the production application manifest.
- [ ] Run memory/listener/timer acceptance under sustained navigation.

The completed overlay establishes the requested authoring experience:

```text
Create a page.
Give it a path, view, and title.
RawNode safely handles the rest.
```
