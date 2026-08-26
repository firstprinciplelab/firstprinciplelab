The key architectural correction is that **RawNode Live should not create a second Markdown parser**. RawNode View already provides the canonical Markdown engine: `.md` resolution, front matter, token interpolation, TOC generation, embedded View components, a configurable Markdown pipeline, and HTML/docs rendering.   RawNode View’s extension pipeline already supports stages such as `beforeParse`, `afterHtml`, and `afterCompile`, with built-in extensions for admonitions, task lists, and code tabs. 

The HTTP layer already proves this architecture through `res.docs()`: it delegates to `view.renderDocs()`, composes Markdown with a layout, and propagates SDSPA metadata such as the layout identity, target, page modules, regions, build ID, trace ID, title, and morph policy. 

The actual integration gap is narrower and clearer: Live already injects the canonical View service into every component, but `LiveComponent.renderInner()` currently delegates only to `view.render()`, which is the `.rnv` rendering path.   The enterprise solution is therefore a **format-aware Live view rendering layer** that routes `.rnv`, `.md`, and docs-oriented Markdown through the appropriate existing RawNode View APIs while preserving signed snapshots, explicit actions, limits, state scopes, and room policies. 

The canonical Markdown extension should remain **`.md`**. The `.mk` reference should be treated as a typo unless a deliberate compatibility alias is later justified and tested.

# Improved prompt

---

You are the Lead Architect and Principal Maintainer of **RawNode Live** and **RawNode View**.

Using the **latest uploaded source code as the sole implementation authority**, audit, design, and implement first-class Markdown view support for RawNode Live.

The goal is to allow a Live component to use:

```text
.rnv views
.md Markdown views
docs-oriented Markdown views
```

through one coherent, secure, production-grade rendering architecture—without breaking any existing RawNode Live, RawNode View, HTTP, routing, full-page Live, Reactive, or SDSPA behavior.

This is not a request to add a second Markdown parser to RawNode Live.

RawNode View must remain the single canonical authority for:

* Markdown file resolution;
* Markdown source loading;
* front matter;
* token interpolation;
* Markdown parsing;
* safe HTML generation;
* TOC generation;
* Markdown extensions;
* embedded View components;
* docs resolution;
* layout composition;
* caching;
* precompilation;
* security;
* profiling;
* import maps.

RawNode Live should provide the **Live-specific integration layer**:

* selecting the correct view format;
* supplying Live state and props to Markdown;
* rendering Markdown inside a Live component;
* preserving signed snapshots;
* rerendering Markdown after Live actions;
* integrating embedded child Live components;
* producing component-targeted updates;
* coordinating browser hydration;
* integrating with full-page Live and SDSPA;
* exposing diagnostics, metrics, tests, generators, and production configuration.

The implementation must remain:

* zero external dependencies;
* modern ESM;
* server-authoritative;
* build-free for normal application usage;
* non-event-loop-blocking;
* secure by default;
* bounded under load;
* backward compatible;
* compatible with current `.rnv` Live components.

# 1. Authoritative Source Files

Inspect the complete latest versions of all relevant files before proposing implementation changes, especially:

* `rawnode-src-live-full-code.txt`
* `rawnode-resources-assets-js-live-full-code.txt`
* `rawnode-src-view-full-code.txt`
* `rawnode-src-routes-full-code.txt`
* the latest HTTP `Response` implementation
* `LiveServiceProvider.js`
* `ViewServiceProvider.js`
* `HttpServiceProvider.js`
* `resources/assets/js/live.js`
* `resources/assets/js/rawnode-live-page.js`
* `resources/assets/js/rawnode-sdspa.js`
* `resources/assets/js/rawnode-reactive.js`
* the complete `resources/assets/js/live/` module graph
* the complete Reactive browser graph
* the complete RawSocketClient graph
* `config/live.js`
* `config/view.js`
* `config/sdspa.js`
* `config/importmap.js`
* the current framework `package.json`
* the current `.rnv` layouts
* current `.md` documentation files
* current docs resolver and navigation configuration
* current Live components and views
* current HTTP routes and controllers
* current Live page renderer
* current SDSPA response protocol
* current View Markdown compiler and extension pipeline
* current View security policy
* current View cache manager
* current View precompiler and manifest
* current Live and View Console commands
* all current tests, declarations, fixtures, benchmarks, compatibility adapters, and examples

When duplicate, copied, legacy, or similarly named files exist, identify the canonical implementation through:

1. package imports;
2. package exports;
3. service-provider imports;
4. container bindings;
5. browser import-map entries;
6. asset publication;
7. route registration;
8. test imports;
9. layout script references;
10. actual runtime boot paths.

Do not patch an inactive copy.

Do not combine APIs from different generations unless a compatibility adapter is explicitly designed and tested.

# 2. Primary Objective

Implement a unified Live view architecture supporting three explicit rendering modes:

```text
RNV
    Existing RawNode View .rnv template rendering

Markdown
    Raw Markdown content rendered as a Live component fragment

Docs
    Markdown rendered through RawNode View’s docs pipeline,
    including metadata, TOC, layout integration, navigation context,
    page modules, and SDSPA metadata
```

A Live component should be able to declare its rendering mode without losing any current Live capabilities.

The implementation must support:

* initial server-side render;
* signed component state;
* explicit Live actions;
* state synchronization;
* validation errors;
* persistence;
* broadcasting;
* rooms;
* nested Live components;
* component events;
* browser events;
* targeted rerenders;
* full-page Live;
* SDSPA navigation;
* Reactive enhancement;
* production caching;
* precompilation;
* diagnostics;
* observability.

# 3. Existing Behavior That Must Remain Valid

Existing components must continue working unchanged:

```js
'use strict';

import {
  LiveComponent,
} from '#live';

export default class Counter extends LiveComponent {
  static key = 'counter';
  static view = 'live.counter';
  static actions = [
    'increment',
    'decrement',
    'reset',
  ];

  async mount(props = {}) {
    await super.mount({
      count: 0,
      ...props,
    });

    return this;
  }

  increment() {
    this.state.count++;
  }

  decrement() {
    this.state.count--;
  }

  reset() {
    this.state.count = 0;
  }
}
```

The existing string form:

```js
static view = 'live.counter';
```

must continue to mean an `.rnv` view unless an explicit, compatibility-preserving format-detection rule is implemented.

Preserve:

* current `LiveComponent.renderInner()` overrides;
* current `static view`;
* current `static key`;
* current `static actions`;
* current action policies;
* current state synchronization;
* current persistence settings;
* current broadcast settings;
* current component registration;
* current aliases;
* current signed snapshots;
* current checksum compatibility;
* current protocol versions;
* current browser directives;
* current Live page rendering;
* current SDSPA behavior;
* current helpers such as `app.liveComponent()`;
* current View `live()` helper and `@live` directive;
* current Console commands;
* current package imports and exports.

# 4. Canonical Architectural Rule

The final implementation must obey this dependency direction:

```text
RawNode Live
    ↓ delegates rendering to
RawNode View
    ↓ dispatches to
RNV renderer | Markdown renderer | Docs renderer
```

It must never become:

```text
RawNode Live
    ↓
Second Markdown parser
    ↓
Second front-matter parser
    ↓
Second TOC engine
    ↓
Second security policy
    ↓
Second cache
```

RawNode View remains responsible for the content-rendering engine.

RawNode Live remains responsible for component state, lifecycle, actions, transport, signed state, component identity, targeted updates, and browser coordination.

# 5. Required Source Audit

Before implementation, document the current behavior of:

## RawNode View

* `.rnv` name normalization;
* `.md` name normalization;
* safe path resolution;
* source caching;
* front-matter parsing;
* token interpolation;
* Markdown rendering;
* HTML escaping;
* raw HTML handling;
* URL security;
* TOC generation;
* heading IDs;
* code fences;
* tables;
* lists;
* block quotes;
* links;
* images;
* View components inside Markdown;
* Markdown extensions;
* `compileMarkdown()`;
* `markdown()`;
* `renderMarkdown()`;
* `includeMarkdown()`;
* `renderDocs()`;
* layouts;
* docs resolver;
* cache management;
* View manifests;
* precompilation;
* observability.

## RawNode Live

* current `LiveComponent.renderInner()`;
* component construction;
* injected View service;
* initial render flow;
* action rerender flow;
* nested component rendering;
* component tree behavior;
* prop resolution;
* state serialization;
* snapshot signing;
* output wrapping;
* browser patching;
* full-page rendering;
* SDSPA integration;
* Live page adapter;
* component discovery after navigation;
* cache and metric behavior.

## HTTP and Routes

* `res.render()`;
* `res.markdown()` if present;
* `res.docs()`;
* SDSPA request detection;
* SDSPA headers;
* response manifests;
* layout targets;
* page modules;
* regions;
* build IDs;
* cache headers;
* trace IDs;
* title handling;
* morph handling.

For every capability, classify it as:

* canonical;
* already sufficient;
* partially integrated;
* duplicated;
* missing from Live;
* missing from tests;
* unsafe;
* compatibility-only;
* ready for production.

# 6. Feasibility Decision

State clearly:

1. whether Live Markdown views are feasible with the current source;
2. which existing RawNode View APIs should be reused;
3. which Live-specific integration classes are needed;
4. which capabilities already exist;
5. which missing capabilities must be implemented;
6. which proposed capabilities should be rejected;
7. whether `.md` should be the only canonical extension;
8. whether `.markdown` should be an optional alias;
9. why `.mk` should not become a default extension;
10. how backward compatibility will be preserved.

Do not begin implementation before reaching this decision.

# 7. Unified Live View Descriptor

Design one backward-compatible way for a component to identify its view and rendering mode.

Evaluate designs such as:

## Option A — View descriptor

```js
export default class DocsSearch extends LiveComponent {
  static view = {
    name: 'docs.live.search',
    format: 'markdown',

    options: {
      toc: false,
      components: true,
    },
  };
}
```

## Option B — Separate format declaration

```js
export default class DocsSearch extends LiveComponent {
  static view = 'docs.live.search';
  static viewFormat = 'markdown';
}
```

## Option C — Dedicated Markdown declaration

```js
export default class DocsSearch extends LiveComponent {
  static markdownView = 'docs.live.search';
}
```

Select one canonical API after evaluating:

* backward compatibility;
* clarity;
* type support;
* extensibility;
* format-specific options;
* inheritance;
* tooling;
* generated code;
* runtime overhead.

Avoid supporting several overlapping APIs without a strong compatibility reason.

The selected descriptor should support concepts such as:

```js
{
  name,
  format,
  layout,
  toc,
  tocDepth,
  components,
  extensions,
  security,
  cache,
  pageModules,
  sdspaRegions,
  morph,
}
```

Only include fields that are implemented and validated.

# 8. View Format Registry

Create or extend a format registry rather than hard-coding a growing `if` chain.

A possible architecture is:

```text
LiveViewRenderer
    ↓
LiveViewFormatRegistry
    ├── RnvLiveViewAdapter
    ├── MarkdownLiveViewAdapter
    └── DocsLiveViewAdapter
```

These names are illustrative.

The final implementation should provide a contract equivalent to:

```js
class LiveViewAdapter {
  async render(context) {}
  async inspect(context) {}
  async warm(context) {}
}
```

The registry should support:

* register;
* unregister where safe;
* resolve;
* has;
* list;
* aliases;
* metadata;
* duplicate policy;
* production freeze;
* diagnostics;
* type declarations.

Production should reject untrusted or late format registration unless explicitly allowed.

Do not load executable adapters from Markdown front matter or browser input.

# 9. RNV Adapter

The RNV adapter must preserve the current behavior exactly:

```js
await view.render(viewName, {
  ...component.state,
  $component: component,
  $errors: component.errors(),
});
```

Preserve:

* helper availability;
* layouts;
* components;
* slots;
* sections;
* stacks;
* directives;
* import maps;
* hydration;
* current compiler selection.

Existing `.rnv` Live components must not change output merely because Markdown support was added.

# 10. Markdown Adapter

The Markdown adapter must delegate to RawNode View’s existing Markdown pipeline.

It should use the appropriate current method, such as:

```js
await view.renderMarkdown(
  viewName,
  data,
  options,
);
```

or:

```js
const compiled = await view.compileMarkdown(
  viewName,
  data,
  options,
);
```

Select the method based on whether Live needs:

* rendered HTML;
* title;
* metadata;
* TOC;
* source file identity;
* compilation timing;
* dependency information.

The Live Markdown adapter must not read files directly when RawNode View already owns resolution and caching.

# 11. Docs Adapter

Docs mode should delegate to:

```js
await view.renderDocs(
  viewName,
  data,
  options,
);
```

Preserve the same semantics used by `res.docs()`.

Support:

* docs layouts;
* front-matter layout override;
* docs resolver;
* title;
* description;
* body classes;
* TOC;
* sidebar data;
* breadcrumbs;
* previous/next links;
* canonical URL;
* navigation context;
* page modules;
* SDSPA regions;
* build identity;
* trace identity;
* component rendering;
* safe Markdown HTML.

Do not create a separate Live documentation renderer that drifts from `res.docs()`.

# 12. Live Render Context

Define exactly what data is available to a Markdown Live view.

A possible safe context includes:

```js
{
  ...publicState,
  ...publicProps,

  $component,
  $errors,
  $props,
  $state,
  $live,
}
```

The final context must distinguish:

* public state;
* public props;
* protected props;
* private runtime data;
* validation errors;
* computed values;
* request context;
* authenticated identity;
* tenant identity.

Protected or sensitive values must not be exposed automatically.

Do not spread internal component properties into Markdown data.

Do not expose:

* secret keys;
* complete request objects;
* response objects;
* database connections;
* service-container instances;
* repositories;
* signed snapshot internals;
* authorization decisions;
* session secrets;
* private component fields.

# 13. Token Interpolation

Use the current RawNode View token interpolation system.

Requirements:

* escaped by default;
* blocked prototype keys;
* bounded key count;
* bounded nesting depth;
* bounded replacement size;
* clear missing-value behavior;
* deterministic rendering;
* no arbitrary JavaScript expressions;
* no function execution;
* no property getters with side effects;
* no access to global variables;
* no access to process environment unless explicitly passed by trusted application code.

Provide examples such as:

```md
# {{ title }}

Current count: **{{ count }}**
```

Document whether the exact current token syntax is `{{ ... }}` or another syntax after verifying the source.

# 14. Front Matter

Support the current front-matter parser.

Define an allowlist of metadata fields appropriate for Live Markdown views, such as:

```yaml
---
title: RawNode Live Markdown
description: Interactive documentation rendered through RawNode Live.
layout: layouts.docs
toc: true
tocDepth: 3
---
```

The exact supported keys must come from current View behavior.

Front matter may control presentation metadata only through validated, allowlisted fields.

Front matter must not be able to define:

* server action names;
* action middleware;
* authorization abilities;
* persistence keys;
* tenant identity;
* user identity;
* component IDs;
* snapshot values;
* arbitrary JavaScript modules;
* arbitrary script URLs;
* arbitrary service bindings;
* arbitrary filesystem paths;
* arbitrary layouts outside registered roots;
* arbitrary browser commands.

Apply limits for:

* front-matter bytes;
* number of fields;
* key length;
* value length;
* nesting depth;
* array length.

# 15. Markdown Extensions

Reuse RawNode View’s Markdown extension pipeline.

Support current extensions such as:

* admonitions;
* task lists;
* code tabs.

Document the actual extension names and behavior from the latest source.

Allow trusted application code to register additional extensions through a stable API.

Extension hooks should remain equivalent to:

```text
beforeParse
afterHtml
afterCompile
```

Requirements:

* deterministic ordering;
* priority where justified;
* duplicate policy;
* production freeze;
* execution timeout;
* cancellation where supported;
* output limits;
* error isolation;
* diagnostics;
* no registration from Markdown content;
* no arbitrary module imports from front matter.

# 16. Embedded RawNode View Components

Preserve current support for rendering registered RawNode View components from Markdown.

Document the exact syntax supported by the latest Markdown compiler.

Requirements:

* component name validation;
* component allowlists;
* bounded props;
* bounded slot content;
* maximum component nesting depth;
* cycle protection;
* server-side rendering;
* TrustedHtml enforcement;
* compatibility with layouts;
* cache correctness;
* meaningful errors.

Do not allow a Markdown file to resolve arbitrary filesystem component paths.

# 17. Embedded Live Components

Design first-class support for embedding a Live component inside trusted Markdown.

This must be distinct from embedding an ordinary View component.

Possible authoring syntax may resemble:

```md
:::live
component: docs.search
key: docs-search
props:
  section: rawmongo
:::
```

or:

```html
<rn-live
  component="docs.search"
  rn:key="docs-search">
</rn-live>
```

These forms are illustrative.

Select a syntax that:

* can be parsed without `eval`;
* is clear to documentation authors;
* works with the current Markdown parser;
* supports stable child keys;
* supports validated props;
* creates an explicit nested Live boundary;
* preserves child state during parent Markdown rerenders;
* supports component-tree diagnostics;
* rejects unknown components;
* prevents arbitrary module loading;
* prevents untrusted Markdown from mounting protected components.

Support must be governed by:

* a trusted-content policy;
* a component allowlist;
* a maximum number of embedded Live components;
* maximum nesting depth;
* stable keys;
* tenant and authorization checks.

# 18. Trusted and Untrusted Markdown

Define three security classes:

## Application-trusted Markdown

Examples:

```text
resources/views/docs/**/*.md
resources/views/live/**/*.md
```

Authored and deployed with application source.

May use explicitly enabled registered components and extensions.

## Tenant-managed Markdown

Stored in a controlled content repository and edited by authorized users.

Must use stricter component, HTML, URL, and extension policies.

## Untrusted user-generated Markdown

Must default to:

* no raw HTML;
* no Live component embedding;
* no arbitrary View components;
* no executable extensions;
* safe URLs only;
* safe images only;
* strict size limits;
* complete escaping.

Do not apply application-trusted rules to user content merely because the file extension is `.md`.

# 19. Raw HTML Policy

Use RawNode View’s current security policy.

Production should default to escaping or rejecting untrusted raw HTML.

Raw HTML should require a deliberate trusted boundary.

Block or sanitize at least:

* `<script>`;
* event attributes such as `onclick`;
* dangerous URLs;
* `javascript:`;
* unsafe `data:` URLs;
* embedded forms where disallowed;
* iframes unless explicitly allowlisted;
* unsafe SVG;
* object/embed elements;
* meta refresh;
* executable style patterns where relevant.

Do not implement a false “sanitizer” based on a single regular expression.

Where current RawNode View supports only escape-or-trust behavior, preserve that honest contract and document it.

# 20. Links and Images

Markdown links and images must use the canonical View URL security policy.

Support safe protocols such as those explicitly allowed by configuration.

Requirements:

* relative URL support;
* fragment support;
* protocol allowlist;
* control-character rejection;
* encoded-scheme normalization;
* dangerous scheme rejection;
* optional external-link policy;
* optional `rel` attributes;
* optional image-host policy;
* bounded URL length;
* bounded alt text;
* no JavaScript URLs;
* no arbitrary filesystem URLs.

For official RawNode documentation, support application asset helpers or registered docs asset resolution without allowing arbitrary template execution.

# 21. Code Blocks

Provide production-grade Markdown code blocks.

Support or preserve:

* language identifiers;
* escaped code;
* line numbers where configured;
* highlighted lines where supported;
* code tabs;
* copy buttons through a page module;
* SSR output;
* accessibility;
* long-line wrapping option;
* maximum block bytes;
* maximum number of code blocks;
* no code execution.

Code enhancement must occur through trusted page modules after HTML is committed.

Do not execute Markdown code fences.

# 22. TOC and Heading Identity

Preserve RawNode View’s TOC generation.

Support:

* configurable depth;
* stable heading IDs;
* duplicate heading disambiguation;
* escaped heading text;
* nested TOC;
* empty TOC behavior;
* heading limits;
* SDSPA anchor navigation;
* scroll restoration;
* accessibility.

A Live action rerender should not change heading IDs unnecessarily.

# 23. Live Action Rerendering

After a Live action:

1. verify signed state;
2. authorize the action;
3. validate parameters;
4. apply state changes;
5. resolve the component’s view descriptor;
6. render through the selected adapter;
7. produce the new signed snapshot;
8. return the appropriate patch or HTML;
9. apply the browser update in sequence.

Markdown actions must preserve all current delivery and idempotency behavior.

Do not create a special insecure “Markdown action” route.

A Markdown-backed component must use the same action pipeline as an RNV-backed component.

# 24. Markdown Compilation and Dynamic State

Separate these phases:

```text
Static source phase
    read file
    parse front matter
    normalize Markdown
    compile structural representation
    discover headings/components/dependencies

Dynamic render phase
    interpolate current Live data
    render HTML
    render embedded components
    generate TOC/title/meta
```

The exact split must reflect the current View compiler.

Do not reread and reparse an unchanged large Markdown source on every Live action when safe structural caching is possible.

Do not cache user-specific rendered output globally.

# 25. Cache Architecture

Use RawNode View’s existing caches and cache manager.

Do not create an unrelated global Live Markdown cache.

Where additional Live-specific caching is needed, define separate layers:

```text
Markdown source cache
Markdown parsed/compiled cache
Live render metadata cache
Optional safe rendered-fragment cache
```

Cache keys should include relevant values such as:

* canonical file path;
* content hash or mtime;
* Markdown compiler version;
* pipeline version;
* extension manifest;
* security profile;
* component manifest version;
* locale;
* theme;
* tenant where relevant;
* rendering mode;
* format options.

Never globally cache output containing:

* user-specific state;
* tenant-specific state;
* session data;
* validation errors;
* authorization-dependent output;
* signed snapshots.

All caches must have:

* maximum entries;
* maximum bytes where practical;
* explicit invalidation;
* diagnostics;
* hit/miss metrics;
* deterministic clearing;
* development watch invalidation;
* production manifest support.

# 26. Precompilation

Extend or integrate the current View precompiler so production deployments can precompile Markdown assets where beneficial.

Support or evaluate:

* front-matter extraction;
* normalized Markdown source;
* parsed structural representation;
* TOC metadata;
* dependency manifest;
* component references;
* content hash;
* extension manifest;
* security profile;
* generated SSR artifact.

Do not precompile user-specific Live state.

Provide commands such as:

```bash
node raw live:markdown:precompile
node raw live:markdown:manifest
```

only when implemented and justified.

The existing View precompiler should remain canonical where it can support the required target.

# 27. Layout Composition

Markdown Live components must distinguish:

## Component fragment

A Markdown file renders only the component body and is wrapped by Live’s component root.

## Full-page Markdown Live

A Markdown file participates in a full-page Live layout.

## Docs Markdown Live

A Markdown file is rendered through the docs layout and docs resolver.

Do not apply a complete HTML layout inside a nested Live component.

Validate incompatible combinations.

For example:

```text
nested component + full document layout = configuration error
```

# 28. Full-Page Live

Support Markdown as the content source for a full-page Live route.

Preserve:

* initial HTTP SSR;
* Live page configuration;
* Live page styles;
* Live page scripts;
* import maps;
* CSP;
* title;
* head metadata;
* connection status;
* accessibility;
* component discovery;
* graceful disconnected behavior.

A directly requested Markdown Live page must render useful semantic HTML before the WebSocket connects.

# 29. SDSPA Integration

Markdown Live pages must work correctly inside RawNode SDSPA.

Preserve the current ownership model:

```text
SDSPA owns broad page navigation.
Live owns component actions and component patches.
Reactive owns declared local islands.
View owns Markdown compilation.
```

On SDSPA navigation:

1. server renders the Markdown through RawNode View;
2. response includes the same page metadata as `res.docs()`;
3. SDSPA loads required styles and page modules;
4. SDSPA commits the document;
5. Reactive enhancements run;
6. Live discovers newly inserted components;
7. removed Live components are disposed;
8. persistent compatible components remain mounted;
9. final ready state occurs only after required page modules are mounted.

Preserve:

* layout identity;
* target;
* layout target;
* page modules;
* regions;
* build ID;
* trace ID;
* title;
* morph policy;
* scroll behavior;
* focus behavior;
* cache variation.

A Markdown page must work:

* on direct first load;
* after SDSPA navigation;
* after back navigation;
* after forward navigation;
* without a manual refresh.

# 30. Markdown Morph Policy

Evaluate the correct patch policy for Markdown.

The current docs pipeline may prefer replacing the semantic article tree and then enhancing it rather than deeply morphing every Markdown node.

Define explicit policies such as:

```text
replace
keyed-morph
region-patch
auto
```

Use only policies implemented by the final system.

Default policy should prioritize correctness for:

* code blocks;
* tables;
* heading anchors;
* TOC;
* custom elements;
* embedded Live child boundaries;
* Editor-owned regions;
* focused inputs;
* selection.

Embedded child Live components must retain their state where their stable keys are unchanged.

# 31. Browser Lifecycle

Markdown output itself must not execute scripts.

Browser behavior must come from:

* Live directives;
* registered custom elements;
* trusted page modules;
* Reactive components;
* Live child components.

Define lifecycle order:

```text
Markdown HTML committed
    ↓
custom elements upgraded
    ↓
Reactive page controller mounted
    ↓
Live directives compiled
    ↓
Live child components mounted
    ↓
docs enhancements mounted
    ↓
page ready
```

On removal:

```text
page controller unmounted
    ↓
Live child components disposed
    ↓
directive listeners removed
    ↓
observers stopped
    ↓
timers cleared
    ↓
page assets released
```

Prevent duplicate initialization after repeated Live or SDSPA updates.

# 32. Import Maps and Page Modules

Use the canonical View import-map system.

The import map must exist in the initial document before dependent modules.

Markdown files must not define arbitrary browser module paths.

Page modules should be selected from trusted server configuration, route metadata, docs resolver output, or allowlisted front matter.

Support:

* module preload;
* canonical aliases;
* deduplication;
* one mount per page instance;
* one unmount per page instance;
* build-ID compatibility;
* CSP;
* module-load timeout;
* clear errors.

When a destination needs an incompatible import map, perform a defined hard navigation rather than continuing with an invalid module graph.

# 33. Official RawNode Documentation Platform

Build a complete demonstration showing how this capability can power RawNode’s official documentation.

The application should support:

```text
resources/views/docs/
├── index.md
├── live/
│   ├── index.md
│   ├── components.md
│   ├── actions.md
│   ├── forms.md
│   └── markdown.md
├── rawmongo/
├── view/
├── reactive/
└── ...
```

Provide:

* docs layout;
* version selector;
* language selector;
* sidebar;
* breadcrumbs;
* TOC;
* previous/next navigation;
* canonical URLs;
* SEO metadata;
* code tabs;
* code copy;
* search;
* page feedback;
* page edit link;
* last-updated metadata;
* page modules;
* SDSPA navigation;
* Live search component;
* Live version switcher;
* Live feedback component;
* optional persistent sidebar component;
* offline-friendly docs cache where appropriate.

Use Markdown for the primary documentation content.

Use `.rnv` for the surrounding layout and reusable structural components.

Use Live only where interactivity provides real value.

Do not force every static paragraph through the Live protocol.

# 34. Docs Search

Create a production-oriented documentation search example.

Evaluate:

* statically generated search index;
* RawMongo-backed search;
* server-side indexed metadata;
* bounded prefix search;
* section filters;
* version filters;
* language filters;
* result highlighting;
* keyboard navigation;
* debounce;
* cancellation;
* stale-result rejection.

Do not scan all Markdown files on every keystroke.

Do not return unbounded results.

# 35. Markdown Includes

Audit whether current Markdown includes are supported.

Where includes are added, require:

* registered roots;
* path traversal protection;
* extension allowlist;
* maximum include depth;
* cycle detection;
* maximum combined bytes;
* cache dependency tracking;
* invalidation;
* clear source-location errors.

Do not allow arbitrary absolute file inclusion.

# 36. Multi-Tenancy

Markdown resolution and caching must remain tenant-safe.

Where tenant-specific Markdown is supported:

* tenant identity comes from authenticated server context;
* roots are registered by trusted configuration;
* cache keys include tenant scope;
* one tenant cannot resolve another tenant’s content;
* layouts are allowlisted;
* component embedding is tenant-policy controlled;
* page modules are allowlisted;
* diagnostics redact tenant-sensitive paths.

# 37. Security Threat Model

Test and defend against:

* path traversal;
* encoded traversal;
* absolute path escape;
* symlink root escape where relevant;
* malicious front matter;
* front-matter prototype pollution;
* oversized source files;
* excessive heading counts;
* excessive TOC depth;
* excessive code block size;
* excessive component count;
* recursive component embedding;
* include cycles;
* unsafe URLs;
* unsafe images;
* raw HTML injection;
* script injection;
* inline event attributes;
* arbitrary Live component mounting;
* arbitrary View component mounting;
* arbitrary page modules;
* arbitrary layouts;
* arbitrary browser commands;
* snapshot tampering;
* Live state leakage;
* cross-tenant content access;
* cache poisoning;
* stale compiled artifacts;
* diagnostics leakage.

Production must fail closed.

# 38. Limits

Add or reuse bounded limits for:

```text
maximum Markdown source bytes
maximum front-matter bytes
maximum front-matter keys
maximum token replacements
maximum token value bytes
maximum headings
maximum TOC entries
maximum Markdown blocks
maximum code block bytes
maximum links
maximum images
maximum embedded View components
maximum embedded Live components
maximum component depth
maximum include depth
maximum rendered HTML bytes
maximum render duration
```

Do not create duplicate limits when RawNode View or Live already enforces the same boundary.

Normalize shared limits once.

# 39. Cancellation and Deadlines

Markdown rendering must participate in Live action deadlines where possible.

Support:

* action cancellation;
* render deadline;
* stale-render cancellation;
* SDSPA navigation abort;
* component disposal during render;
* shutdown cancellation.

A completed obsolete render must not overwrite newer component state.

Where current View parsing cannot be interrupted mid-function, document that limitation and enforce cancellation before and after bounded phases.

# 40. Error Model

Create stable errors such as:

```text
LIVE_VIEW_FORMAT_UNKNOWN
LIVE_VIEW_DESCRIPTOR_INVALID
LIVE_MARKDOWN_VIEW_NOT_FOUND
LIVE_MARKDOWN_RENDER_FAILED
LIVE_MARKDOWN_SOURCE_TOO_LARGE
LIVE_MARKDOWN_FRONT_MATTER_INVALID
LIVE_MARKDOWN_COMPONENT_DENIED
LIVE_MARKDOWN_COMPONENT_LIMIT
LIVE_MARKDOWN_INCLUDE_CYCLE
LIVE_MARKDOWN_LAYOUT_INVALID
LIVE_MARKDOWN_PAGE_MODULE_DENIED
LIVE_MARKDOWN_TIMEOUT
```

Use existing RawNode error conventions.

Errors should include:

* stable code;
* safe message;
* HTTP status where relevant;
* retryability;
* component identity;
* source view name;
* redacted details;
* cause for server logs.

Production responses must not reveal filesystem paths or stack traces.

# 41. Observability

Add metrics such as:

```text
rawnode_live_view_render_total
rawnode_live_view_render_duration_ms
rawnode_live_view_render_failures_total
rawnode_live_view_format_total
rawnode_live_markdown_compile_total
rawnode_live_markdown_compile_duration_ms
rawnode_live_markdown_cache_hits_total
rawnode_live_markdown_cache_misses_total
rawnode_live_markdown_source_bytes
rawnode_live_markdown_html_bytes
rawnode_live_markdown_toc_entries
rawnode_live_markdown_components_total
rawnode_live_markdown_component_failures_total
rawnode_live_markdown_security_rejections_total
rawnode_live_markdown_precompiled_hits_total
```

Do not use high-cardinality labels for:

* full view path;
* component instance ID;
* user ID;
* tenant ID;
* request ID;
* operation ID.

Use structured logs or traces for those identifiers.

# 42. Diagnostics

Extend Live diagnostics to report:

* supported view formats;
* default view format;
* Markdown renderer availability;
* docs renderer availability;
* View service binding;
* Markdown pipeline extensions;
* security profile;
* source limits;
* cache status;
* manifest status;
* precompiled Markdown count;
* registered embedded components;
* page-module allowlist;
* layout allowlist;
* missing files;
* incompatible descriptors;
* render metrics;
* SDSPA readiness.

Diagnostics must redact:

* absolute production paths where configured;
* secrets;
* signed snapshots;
* protected state;
* tenant-sensitive metadata.

# 43. Configuration

Reuse RawNode View’s Markdown configuration as the canonical content-rendering configuration.

Add only Live-specific settings under a coherent namespace such as:

```js
live: {
  views: {
    defaultFormat: 'rnv',
    formats: [
      'rnv',
      'markdown',
      'docs',
    ],

    autoDetect: false,

    markdown: {
      enabled: true,
      allowComponents: true,
      allowLiveComponents: false,
      rerenderPolicy: 'auto',
    },

    docs: {
      enabled: true,
    },
  },
}
```

This is illustrative.

Do not duplicate View configuration for:

* Markdown extensions;
* raw HTML policy;
* allowed URL protocols;
* Markdown cache;
* docs resolver;
* View roots.

Every new setting must:

* have a safe default;
* have a documented type;
* be normalized once;
* be consumed by runtime code;
* be included in diagnostics;
* have a test;
* have an environment override only where useful.

# 44. Service Provider

Extend the canonical Live provider with bindings equivalent to:

```text
live.viewRenderer
live.viewFormats
live.viewFormat.rnv
live.viewFormat.markdown
live.viewFormat.docs
live.markdown
live.markdown.diagnostics
```

Use names consistent with the existing container conventions.

Requirements:

* no filesystem work during `register()`;
* no network I/O during `register()`;
* lazy resolution;
* no duplicate singleton instances;
* clear missing-View failure;
* compatibility aliases where necessary;
* idempotent teardown;
* no background worker for ordinary Markdown rendering;
* no transport startup during finite commands.

Do not make the Foundation compatibility provider drift from the canonical Live provider.

# 45. LiveComponent API

Refactor `LiveComponent.renderInner()` through the new canonical renderer while preserving overrides.

The behavior should be equivalent to:

```text
custom renderInner override
    → remains authoritative

otherwise:
    static view descriptor
    → LiveViewRenderer
    → selected View adapter
```

Do not break components that override `renderInner()`.

Add useful component helpers only where justified, potentially including:

```js
await this.renderView();
await this.renderMarkdown();
await this.renderDocs();
```

Avoid introducing redundant helpers when the descriptor already provides a clean API.

# 46. HTTP Response Integration

Preserve `res.docs()` as the canonical HTTP docs renderer.

Evaluate whether a Live-specific response helper is needed, such as:

```js
res.liveDocs(...)
```

Add it only if it provides a real contract not already covered by:

```text
res.docs()
LivePageRenderer
Router.liveSpa()
```

Do not add a helper merely for naming symmetry.

The ordinary HTTP docs route must continue working without Live.

# 47. Console and Generators

Preserve existing `make:live` behavior.

Add format-aware generation through a coherent option such as:

```bash
node raw make:live DocsSearch --view=markdown
node raw make:live DocsPage --view=docs
node raw make:live Counter --view=rnv
```

The exact flag must be selected after auditing the current generator.

Potential commands include:

```bash
node raw live:markdown:doctor
node raw live:markdown:lint
node raw live:markdown:manifest
node raw live:markdown:precompile
node raw live:markdown:warm
node raw live:docs:doctor
node raw live:docs:index
```

Implement only commands with a clear operational purpose.

Generators must support:

* nested component names;
* deterministic view names;
* `.md` creation;
* `.rnv` default compatibility;
* front-matter templates;
* optional TOC;
* optional docs layout;
* optional tests;
* dry-run;
* force protection;
* safe paths;
* atomic writes;
* no duplicate imports.

Finite commands must not start:

* HTTP;
* WebSocket;
* TCP;
* UDP;
* Unified Server;
* Redis subscribers;
* Live cluster loops;
* View watchers unless explicitly required;
* background workers.

# 48. Type and IDE Support

Provide declarations and JSDoc for:

* Live view descriptors;
* view format names;
* view adapters;
* Markdown render options;
* docs render options;
* compiled Markdown results;
* front-matter metadata;
* embedded component descriptors;
* Markdown diagnostics;
* Markdown errors;
* configuration;
* Console results.

Add strict NodeNext consumer tests.

Do not expose declarations for runtime APIs that do not exist.

# 49. Tests

Use `node:test`, existing RawNode Test utilities, and first-party browser harnesses only.

Do not install a Markdown package, DOM package, or browser automation dependency.

## Compatibility tests

Test:

1. existing string `.rnv` view;
2. component overriding `renderInner()`;
3. existing signed snapshot;
4. existing action;
5. existing persistence;
6. existing broadcasting;
7. existing full-page Live;
8. existing SDSPA component;
9. current View helpers;
10. current Console commands.

## Format tests

Test:

1. explicit RNV descriptor;
2. explicit Markdown descriptor;
3. explicit docs descriptor;
4. unknown format;
5. missing descriptor name;
6. malformed descriptor;
7. disabled Markdown;
8. auto-detection if implemented;
9. `.md` extension;
10. `.markdown` alias only if implemented;
11. `.mk` rejection unless explicitly configured.

## Markdown tests

Test:

1. basic paragraph;
2. headings;
3. heading IDs;
4. TOC;
5. duplicate headings;
6. links;
7. images;
8. code fences;
9. lists;
10. tables;
11. block quotes;
12. front matter;
13. tokens;
14. Markdown extensions;
15. View components;
16. embedded Live components;
17. validation errors;
18. action rerender;
19. no-op rerender;
20. cache hit.

## Security tests

Test:

1. path traversal;
2. encoded path traversal;
3. absolute path denial;
4. oversized Markdown;
5. oversized front matter;
6. prototype-pollution front matter;
7. dangerous URL;
8. raw script;
9. inline event handler;
10. unauthorized embedded component;
11. excessive component count;
12. recursive components;
13. include cycle;
14. arbitrary layout;
15. arbitrary page module;
16. protected-state leakage;
17. cross-tenant cache leakage;
18. unsafe raw HTML.

## Live tests

Test:

1. Markdown initial signed render;
2. Markdown action execution;
3. new signed state;
4. state interpolation;
5. prop interpolation;
6. error rendering;
7. persistence;
8. broadcasting;
9. child Live component identity;
10. child state preservation;
11. stale response rejection;
12. cancellation.

## Docs tests

Test:

1. docs layout;
2. front-matter layout;
3. docs resolver;
4. sidebar data;
5. TOC data;
6. title;
7. metadata;
8. page modules;
9. regions;
10. build ID;
11. trace ID;
12. canonical URL.

## SDSPA tests

Test:

1. direct first load;
2. first client navigation;
3. Markdown CSS loaded;
4. docs page module mounted;
5. Live child mounted;
6. old page disposed;
7. back navigation;
8. forward navigation;
9. no manual refresh;
10. no duplicate socket;
11. no duplicate page module;
12. no duplicate Live listener;
13. no duplicate component mount.

## Cache tests

Test:

1. source cache;
2. compiled cache;
3. invalidation;
4. file modification;
5. extension change;
6. security-profile change;
7. component-manifest change;
8. locale variation;
9. tenant isolation;
10. bounded eviction.

## Lifecycle tests

Test:

1. repeated render;
2. repeated mount;
3. repeated unmount;
4. shutdown;
5. active render during shutdown;
6. no timer leak;
7. no watcher leak;
8. no listener leak;
9. no pending promise leak;
10. no `MaxListenersExceededWarning`.

# 50. Real-Browser Validation

Create a zero-dependency real-browser validation harness.

Where a Chromium-compatible browser is installed, control it through Chrome DevTools Protocol using primitive Node.js and RawNode WebSocket capabilities.

Do not install Playwright or Puppeteer.

Validate:

* direct Markdown Live page load;
* Markdown content visible before WebSocket connection;
* Live action after connection;
* TOC links;
* code-copy enhancement;
* custom elements;
* embedded child Live component;
* focused-input preservation;
* SDSPA navigation;
* browser back;
* browser forward;
* page-module mount count;
* page-module cleanup count;
* no full reload;
* offline display;
* reconnect;
* mobile layout;
* accessibility;
* memory after repeated navigation.

Clearly distinguish:

* executed and passed;
* automated but not executed;
* source-verified;
* manual validation required.

# 51. Performance and Benchmarking

Create reproducible benchmarks for:

```text
cold RNV render
warm RNV render
cold Markdown render
warm Markdown render
cold docs render
warm docs render
Markdown Live action rerender
Markdown with TOC
Markdown with code blocks
Markdown with embedded View components
Markdown with embedded Live components
10 KB Markdown
100 KB Markdown
1 MB Markdown
concurrent Markdown component renders
cache invalidation
precompiled artifact load
SDSPA Markdown navigation
browser patch duration
```

Measure:

* p50;
* p95;
* p99;
* throughput;
* CPU;
* memory;
* event-loop delay;
* source bytes;
* HTML bytes;
* cache hit rate;
* component count;
* browser commit duration.

Compare RNV and Markdown only when rendering equivalent content.

Do not claim one format is faster without reproducible evidence.

# 52. Phased Delivery

Organize implementation into complete vertical phases.

## Phase 0 — Source Audit and Baseline

* identify canonical source files;
* document current View Markdown behavior;
* document current Live rendering behavior;
* create compatibility manifest;
* add baseline RNV tests;
* add baseline Markdown View tests;
* record current performance.

## Phase 1 — Unified Live View Renderer

* view descriptor;
* format registry;
* RNV adapter;
* Markdown adapter;
* docs adapter;
* `LiveComponent.renderInner()` integration;
* configuration;
* provider bindings;
* compatibility tests.

This phase must produce a fully working Markdown-backed Live component.

## Phase 2 — Docs and Full-Page Integration

* docs metadata;
* layouts;
* TOC;
* full-page Live;
* page modules;
* browser enhancement;
* diagnostics.

## Phase 3 — SDSPA Integration

* response metadata parity;
* page-module lifecycle;
* embedded Live discovery;
* ownership;
* first-load correctness;
* history;
* back/forward;
* browser regression tests.

## Phase 4 — Embedded Components and Extensibility

* View components;
* Live components;
* extension allowlists;
* include policy;
* custom extensions;
* diagnostics;
* generators.

## Phase 5 — Enterprise Hardening

* trust profiles;
* tenant isolation;
* precompilation;
* manifest integrity;
* security fuzzing;
* observability;
* official documentation application;
* benchmarks;
* production documentation.

Do not scatter incomplete files across all phases.

When the complete upgrade is too large for one response, fully implement the earliest incomplete phase and define exact contracts for subsequent phases.

# 53. Required Implementation Process

Follow this order:

1. inspect the latest source;
2. identify canonical implementations;
3. establish the current compatibility baseline;
4. provide a feasibility verdict;
5. identify confirmed gaps;
6. make architecture decisions;
7. show the complete proposed directory structure;
8. define public contracts;
9. implement the first complete vertical phase;
10. provide complete tests;
11. provide complete examples;
12. validate syntax and imports;
13. document migration;
14. provide the final checklist.

Do not begin with code.

# 54. Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical Runtime Map**
2. **Feasibility Verdict**
3. **Current RawNode View Markdown Capabilities**
4. **Current RawNode Live Rendering Gap**
5. **Compatibility Baseline**
6. **Architecture Decision Records**
7. **Complete Proposed Directory Structure**
8. **Unified Live View Descriptor**
9. **View Format Registry and Adapter Contracts**
10. **RNV Adapter**
11. **Markdown Adapter**
12. **Docs Adapter**
13. **Live Render Context and State Exposure**
14. **Front Matter and Token Interpolation**
15. **Markdown Extensions**
16. **Embedded View and Live Components**
17. **Trust Profiles and Security**
18. **Caching, Invalidation, and Precompilation**
19. **Full-Page Live Integration**
20. **SDSPA and Browser Lifecycle Integration**
21. **Official RawNode Documentation Architecture**
22. **Configuration and Service Provider**
23. **Console Commands and Generators**
24. **Types and Developer Experience**
25. **Complete Implementation**
26. **Complete Tests**
27. **Real-Browser Validation**
28. **Benchmarks**
29. **Migration and Backward Compatibility**
30. **Run and Verification Procedure**
31. **Final Acceptance Checklist**

# 55. Mandatory Code-Change Protocol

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

Never use an anchor from an older uploaded source.

Never use placeholders such as:

```js
// existing code
// omitted
// implementation here
// TODO
```

Every payload must be complete.

# 56. Required Demonstration Components

Provide at least the following complete examples.

## Markdown Counter

```text
app/Http/Live/MarkdownCounter.js
resources/views/live/markdown-counter.md
tests/live/markdown-counter.test.js
```

It must demonstrate:

* Markdown view descriptor;
* state interpolation;
* increment;
* decrement;
* reset;
* signed state;
* action rerender;
* validation error;
* no external dependencies.

## Markdown Documentation Search

```text
app/Http/Live/DocsSearch.js
resources/views/live/docs-search.md
resources/assets/js/pages/docs.js
tests/live/docs-search.test.js
```

It must demonstrate:

* docs-oriented Markdown;
* Live search;
* result streaming or bounded replacement;
* page-module enhancement;
* keyboard navigation;
* cancellation;
* SDSPA compatibility.

## Embedded Live Component

A Markdown page containing a nested Live component with:

* stable child key;
* props;
* child action;
* child state preservation;
* parent Markdown rerender;
* proper cleanup.

## Official Documentation Section

Create a complete RawNode Live documentation section rendered from Markdown and enhanced through Live and SDSPA.

# 57. Overlay Deliverable

When practical, produce an additive upgrade overlay:

```text
rawnode-live-markdown-enterprise/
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
* source checksum validation;
* conflict detection;
* no overwrite without `--apply`;
* syntax verification;
* relative-import verification;
* package-export verification;
* import-map verification;
* tests;
* rollback;
* zero external dependencies.

# 58. Final Acceptance Criteria

The upgrade is complete only when:

1. Existing `.rnv` Live components remain unchanged.
2. Existing `static view = 'live.counter'` behavior remains valid.
3. Existing `renderInner()` overrides remain authoritative.
4. Existing signed snapshots remain compatible.
5. Existing actions remain compatible.
6. Existing persistence remains compatible.
7. Existing broadcasting remains compatible.
8. Existing full-page Live remains compatible.
9. Existing SDSPA Live behavior remains compatible.
10. `.md` is the canonical Markdown extension.
11. `.mk` is not silently treated as Markdown.
12. Live uses RawNode View’s Markdown compiler.
13. Live does not contain a second Markdown parser.
14. Live does not contain a second front-matter parser.
15. Live does not contain a second TOC engine.
16. Live does not contain a conflicting Markdown security policy.
17. A Markdown-backed Live component renders initially.
18. A Markdown-backed Live component executes actions.
19. Markdown rerenders after state changes.
20. New state is signed normally.
21. Explicit actions remain required in production.
22. Markdown state interpolation is escaped by default.
23. Protected state is not exposed.
24. Sensitive props are not exposed.
25. Front matter is parsed.
26. Front matter is bounded.
27. Front matter cannot define actions.
28. Front matter cannot select arbitrary modules.
29. Front matter cannot select arbitrary filesystem paths.
30. TOC generation works.
31. Heading IDs remain stable.
32. Code blocks are escaped.
33. Code fences never execute.
34. Dangerous URLs are rejected.
35. Raw HTML follows the canonical View security policy.
36. Application-trusted and untrusted Markdown have distinct policies.
37. Existing Markdown extensions work.
38. Custom extensions can be registered by trusted application code.
39. Extension registries freeze in production.
40. View components can render inside trusted Markdown.
41. Live components can render inside trusted Markdown.
42. Embedded Live components require allowlisted names.
43. Embedded Live components require stable keys.
44. Embedded Live child state survives parent rerenders.
45. Removed embedded components dispose exactly once.
46. Component nesting limits are enforced.
47. Source-byte limits are enforced.
48. Front-matter limits are enforced.
49. Heading limits are enforced.
50. Code-block limits are enforced.
51. Component-count limits are enforced.
52. Include cycles fail safely.
53. Path traversal fails safely.
54. Absolute path escape fails safely.
55. Tenant content cannot cross tenant boundaries.
56. Markdown caches are bounded.
57. Cache invalidation works in development.
58. Production precompilation works where implemented.
59. User-specific output is not globally cached.
60. Tenant-specific output is not globally shared.
61. Docs mode delegates to `view.renderDocs()`.
62. HTTP `res.docs()` remains canonical for ordinary docs routes.
63. Full-page Markdown Live renders without JavaScript.
64. SDSPA Markdown navigation works on the first visit.
65. No manual refresh is required.
66. Required page modules mount exactly once.
67. Removed page modules unmount exactly once.
68. Live discovery after SDSPA commit occurs exactly once.
69. No duplicate browser WebSocket is created.
70. No duplicate Live listener is created.
71. No duplicate component mount occurs.
72. Browser history works.
73. Back navigation works.
74. Forward navigation works.
75. Scroll restoration works.
76. Focus restoration works.
77. CSP behavior remains valid.
78. Import-map behavior remains valid.
79. Scripts embedded in Markdown do not execute.
80. Arbitrary module imports are rejected.
81. Markdown errors have stable error codes.
82. Production errors redact filesystem paths.
83. Metrics avoid high-cardinality labels.
84. Diagnostics redact sensitive data.
85. `live:doctor` reports Markdown integration status.
86. Generators preserve `.rnv` as the default.
87. Markdown generation is explicit.
88. Finite Markdown and Live commands start no transports.
89. Finite commands leave no active handles.
90. Shutdown is idempotent.
91. No cache timer leak remains.
92. No file watcher leak remains.
93. No browser listener leak remains.
94. No component leak remains.
95. No `MaxListenersExceededWarning` occurs.
96. Type declarations match runtime behavior.
97. Source checks pass.
98. Import checks pass.
99. Tests pass.
100. No external dependency is introduced.

The final result should establish this unified model:

```text
RawNode View
    owns RNV and Markdown rendering

RawNode Live
    owns interactive server components

RawNode SDSPA
    owns server-driven page navigation

RawNode Reactive
    owns declared local browser state

RawSocketClient
    owns the physical realtime connection
```

With that separation, RawNode can use Markdown not merely as static documentation text, but as a secure, cached, component-aware, Live-enhanced, SDSPA-compatible authoring format capable of powering the complete official RawNode documentation platform.
