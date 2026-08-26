# RawNode View Official Documentation Master Plan — Version 2

## Executive decision

The original 375-topic proposal is an excellent **coverage inventory**, but it should not become a flat 375-page documentation sidebar.

RawNode View now has three documentation pillars:

```text
RawNode View
│
├── 1. Authoring & Rendering Platform
│   ├── RNV
│   ├── rendering APIs
│   ├── layouts, sections, stacks, includes, and components
│   ├── helpers, globals, composers, and creators
│   ├── Markdown and documentation rendering
│   ├── resolution, themes, tenants, namespaces, and locales
│   ├── security, caching, compilation, and manifests
│   └── framework response integration
│
├── 2. RawNode Universal View
│   ├── split server/browser architecture
│   ├── descriptors and public state
│   ├── hydration and lifecycle ownership
│   ├── islands and companions
│   ├── browser capability authorization
│   ├── module policy and integrity
│   └── Reactive, SDSPA, Live, Editor, Auth, and realtime integration
│
└── 3. View Studio & Operations
    ├── definitions and discovery
    ├── source and dependency analysis
    ├── security and accessibility analysis
    ├── stories, fixtures, scenarios, and snapshots
    ├── preview control plane
    ├── commands and generators
    ├── observability and performance budgets
    ├── manifests and release gates
    └── production validation
```

The 375 original topics remain valuable as a requirements matrix, search-keyword catalogue, and conformance checklist. They should be consolidated into approximately **150 canonical pages**, with many of the original items becoming page sections, tables, examples, or generated reference entries.

---

# 1. Documentation principles

## 1.1 Teach by successful outcomes

A reader should render a working page before reading framework philosophy.

Recommended progression:

```text
Render a page
    ↓
Pass data safely
    ↓
Compose layouts and components
    ↓
Use request-scoped globals
    ↓
Render Markdown and documentation
    ↓
Understand security, caching, and compilation
    ↓
Add browser behavior with Universal View
    ↓
Operate and validate with View Studio
    ↓
Deploy through verified manifests and release gates
    ↓
Study internals and extension contracts
```

## 1.2 Keep runtime ownership explicit

Every integration page must preserve this ownership model:

```text
RawNode View
    templates, SSR, DOM artifacts, descriptors, manifests, and presentation security

RawNode Reactive
    signals, effects, resources, browser cache, persistence, Store, Model, directives,
    and local browser behavior

RawNode Routes
    HTTP request-aware data, status, headers, cancellation, SDSPA adaptation,
    res.render(), res.renderUniversal(), and res.streamView()

RawNode SDSPA
    server-driven navigation and page commit

RawNode Live
    server-authoritative interactive component state

RawSocketClient / application realtime owner
    physical realtime connection and reconnect lifecycle

RawNode Editor
    editor document state and editor-owned DOM

View Studio
    discovery, analysis, stories, preview, manifests, and release governance
```

## 1.3 Separate shipped behavior from roadmap ideas

Every page must declare one status:

- **Stable** — public, tested, recommended API.
- **Advanced** — public and supported, but requires deeper platform knowledge.
- **Compatibility** — preserved for existing applications; not the preferred new path.
- **Operational** — Studio, CLI, diagnostics, build, or deployment functionality.
- **Internal** — implementation architecture, not a public application contract.
- **Roadmap** — proposed, not yet a current API.

No roadmap API may appear in an ordinary guide without a visible roadmap label.

## 1.4 Use exact product vocabulary

Use these names consistently:

- **RawNode View** — the complete platform.
- **RNV** — the template language and `.rnv` format.
- **RawView** — the server rendering runtime/class.
- **RawNode Universal View** — the browser-enhanced split-runtime mode.
- **View Studio** — the operational and authoring control plane.
- **View manifest** — compiled SSR/DOM artifact manifest.
- **Universal View manifest** — Universal descriptors and authorized browser artifacts.
- **View Studio manifest** — Studio definitions, analysis, and operational metadata.

Avoid using the generic term “manifest” where the type is ambiguous.

---

# 2. Canonical information architecture

Recommended documentation root:

```text
/docs/1.x/view
│
├── start
├── rendering
├── rnv
├── composition
├── components
├── data
├── organization
├── markdown
├── docs-rendering
├── assets
├── compilation
├── runtime
├── security
├── caching
├── manifests
├── profiles
├── universal
├── studio
├── operations
├── integrations
├── tutorials
├── reference
└── internals
```

The sidebar should expose no more than two or three nested levels at once. Deep details belong in a page table of contents, not another sidebar branch.

---

# 3. Revised canonical page catalogue

The following 150 pages consolidate the original 375-topic inventory without losing coverage.

## BOOK I — START HERE & RENDERING

### Start Here

1. **RawNode View Overview**
2. **Quick Start: Render Your First View**
3. **Installation, Service Provider, and Boot**
4. **Directory Structure and View Conventions**
5. **The RawNode View Mental Model**
6. **Choosing a Rendering Mode**
7. **View vs Routes vs SDSPA vs Universal View**
8. **Debugging Your First Render**

### Rendering APIs

9. **Rendering HTTP Pages with `res.render()`**
10. **Rendering HTML with `view.render()`**
11. **Render Data, Options, and Request Context**
12. **Markdown and Documentation Rendering APIs**
13. **Universal View Rendering APIs**
14. **Streaming and Large Responses**
15. **Cancellation, Deadlines, and Execution Budgets**
16. **Return Types and Transport Ownership**
17. **RawViewError and Rendering Failure Handling**

## BOOK II — THE RNV LANGUAGE

18. **RNV Files, View Names, and Dot Notation**
19. **Expressions and Data Scope**
20. **Escaped Output, Raw Output, and Trusted Values**
21. **Conditional Rendering**
22. **Loops and Iteration**
23. **`switch`, `unless`, `isset`, `empty`, and `forelse`**
24. **Async Values and Async Helpers**
25. **Comments and Verbatim Content**
26. **JSON, Class, and Style Directives**
27. **Forms, CSRF, Method Fields, Old Input, and Errors**
28. **Layouts and the Two-Phase Rendering Order**
29. **Sections, Yield, Defaults, Parent, and Show**
30. **Stacks, Push, Prepend, and Render-Once Content**
31. **Includes, Conditional Includes, First Includes, and Collection Includes**
32. **Macros, Custom Directives, and the Complete RNV Syntax Model**

## BOOK III — COMPONENTS & VIEW DATA

33. **View Components and Component Resolution**
34. **Props, Defaults, and Component Data Scope**
35. **`AttributesBag`, Fallthrough Attributes, and Class/Style Merging**
36. **Default and Named Slots**
37. **Slot Inspection, Rendering, Forwarding, and Fallthrough**
38. **Nested Components, Strict Slots, and Component Contracts**
39. **Components in Universal Views**
40. **View Helpers and Global Functions**
41. **Shared Data, Composers, and Creators**
42. **Request-Scoped Data, Auth, Access, Session, and Framework Globals**
43. **Variable Contracts, Required Data, Types, and Sensitive Values**
44. **Safe Data Bags, Data Limits, and Contract Testing**

## BOOK IV — RESOLUTION & LARGE APPLICATIONS

45. **The View Resolver and Resolution Pipeline**
46. **Namespaces**
47. **Themes and Theme Inheritance**
48. **Tenant-Specific Views and Tenant Themes**
49. **Locales and Locale-Aware Resolution**
50. **Resolution Precedence, Fallbacks, and Overrides**
51. **Root Enforcement, Real Paths, and Dependency Cycles**
52. **Organizing Large Applications and Understanding Studio Definitions**

## BOOK V — MARKDOWN & DOCUMENTATION RENDERING

53. **Markdown Overview and Rendering APIs**
54. **Front Matter and Markdown Data Interpolation**
55. **Headings, Stable Slugs, and Tables of Contents**
56. **Code Fences and Code Highlighter Integration**
57. **Lists, Tables, Admonitions, Tasks, and Code Tabs**
58. **Links, Images, URL Safety, and Markdown HTML Policy**
59. **Markdown Extensions and Transforms**
60. **Markdown Components and Slots**
61. **Docs Rendering, Docs Resolvers, and Docs Registries**
62. **Documentation Metadata, Navigation, Breadcrumbs, Layouts, and Chrome**
63. **Building Documentation Applications with View, SDSPA, and Live**

## BOOK VI — ASSETS, IMPORT MAPS & COMPILATION

64. **Asset, Source, Route, and Configuration Helpers**
65. **Import Maps and `@importmap`**
66. **Scopes, Module Resolution, and Import Map Render State**
67. **Module Preloads, CSP, Integrity, Profiles, and Diagnostics**
68. **How View Compilation Works**
69. **The IR Compiler**
70. **The Legacy Compiler and Compatibility Role**
71. **SSR and DOM Compilation Targets**
72. **Expression Transformation, Compiler Metadata, and Dependencies**
73. **Template Loading and Compiler Cache Identity**
74. **Generated Source, Source URLs, and Compiler Debugging**
75. **`clientModule()` and Custom Directive Compiler Contracts**

## BOOK VII — RUNTIME, SECURITY, CACHE, MANIFESTS & PROFILES

76. **RenderContext and ViewRuntime**
77. **Runtime Lifecycle, Ownership, and Disposal**
78. **Execution Budgets, Cancellation, and Bounded Rendering**
79. **The RawNode View Security Model**
80. **Trusted Values and Raw Output Policies**
81. **Attribute, URL, Inline Script, and CSP Security**
82. **Reserved Helpers, Safe Data Bags, and Root Security**
83. **View Cache Architecture and Cache Layers**
84. **Cache Identities, Variants, and Build Awareness**
85. **Invalidation, Warming, Watch Mode, and Cache Diagnostics**
86. **Manifest Taxonomy: View, Universal, and Studio**
87. **The View Artifact Manifest**
88. **The Universal View Manifest**
89. **The View Studio Manifest**
90. **Integrity, Byte Verification, Build Identity, Drift, and Release Evidence**
91. **Compatibility Profiles: Complete Matrix**
92. **Choosing and Migrating Between Profiles**

## BOOK VIII — RAWNODE UNIVERSAL VIEW

93. **Universal View Architecture and Runtime Ownership**
94. **Your First Universal View**
95. **Universal APIs and the Universal Result Envelope**
96. **Descriptors and Public State**
97. **Public-State DTOs, Redaction, and Security Budgets**
98. **Browser Capabilities and Capability Resolution**
99. **Universal Boot, Root Selection, Wrapping, and Script Embedding**
100. **Hydration Markers, Text Bindings, and HTML-Range Bindings**
101. **HydrationScope, Effect Ownership, and Deterministic Disposal**
102. **Hydration Mismatches, Protocol Versions, Build Mismatches, and Recovery**
103. **Activation Strategies: Load, Idle, Visible, Interaction, Media, Manual, Never**
104. **View Islands**
105. **Island Modules, Props, Lifecycle, Cleanup, Errors, and Timeouts**
106. **View Companions**
107. **Companion Mount Contracts, Scope, Cancellation, Cleanup, and Timeouts**
108. **Browser Module Policy, Prefixes, Origins, Integrity, and Manifest Authorization**
109. **Resources, Cache, Persistence, Cross-Tab, Offline, Store, Model, and MVC**
110. **Realtime, Live, SDSPA, Editor, Auth, Production, Testing, and Diagnostics**

## BOOK IX — VIEW STUDIO & OPERATIONS

111. **View Studio Overview and Definition Model**
112. **Discovery, Registries, Catalogues, and Runtime Registration**
113. **Source Analysis, Dependency Graphs, References, and Variables**
114. **Security, Accessibility, Markdown, Performance, and Integration Analysis**
115. **Stories, Fixtures, Scenarios, and Snapshots**
116. **View Studio Preview Server, Authentication, and Local Control Plane**
117. **Generators and `make:view-*` Workflows**
118. **Core View and Universal View Commands**
119. **Inspection, Validation, Lint, Security, Accessibility, and Markdown Commands**
120. **Manifest, Release, Cache, Watch, and Snapshot Commands**
121. **Health, Metrics, Prometheus, Profiling, Slow Views, and Automation APIs**

## BOOK X — PRODUCTION, PERFORMANCE, MIGRATION & INTEGRATIONS

122. **Production Readiness Checklist**
123. **Production Configuration and Security**
124. **Precompilation and Production Manifests**
125. **Verification, Warming, Boot Health, Deployment, and Rollback**
126. **RawNode View Performance Model**
127. **Streaming Performance and Current Progressive-Rendering Limitations**
128. **Compatibility and Migration Guide**
129. **Standalone RawView and Framework Integration**
130. **RawNode Routes Integration**
131. **RawNode Reactive Integration**
132. **RawNode SDSPA Integration**
133. **RawNode Live Integration**
134. **RawNode Editor Integration**
135. **Cache, Events, Security, Auth, Access, Filesystem, and Code Highlighter Integration**
136. **Express and Fastify Adapters**

## BOOK XI — COMPLETE TUTORIALS

137. **Build a Simple Website**
138. **Build a Layout-Based Application**
139. **Build a Reusable Component Library**
140. **Build an Authenticated Form Application**
141. **Build a Markdown Documentation Site**
142. **Build a Multi-Tenant Themed Application**
143. **Build a Universal Dashboard**
144. **Build an Islands, Resources, Cache, and Offline Application**
145. **Build a View + SDSPA + Live + Editor Application**
146. **Build and Release a Production Enterprise Application**

## BOOK XII — REFERENCE & INTERNALS

147. **API Reference Index: RawView, Routes Response, Markdown, Universal, Studio**
148. **RNV, Directives, Helpers, Globals, Components, Attributes, and Slots Reference**
149. **CLI, Configuration, Environment, Profiles, Manifests, Errors, Events, and Metrics Reference**
150. **Internals, Architecture Diagrams, Extension Authoring, Testing, and Contributor Guide**

---

# 4. Important corrections to the original plan

## 4.1 Move Quick Start to the beginning

The original outline places eight conceptual pages before the first rendered view. The official guide should produce a visible result by page 2, then explain the deeper philosophy.

## 4.2 Do not make every topic a separate page

Examples of consolidation:

- `compat`, `enterprise`, `production`, `strict`, and `test` belong in one profile matrix plus one migration page.
- Seven activation strategies belong in one strategy reference page with examples, not seven isolated pages.
- Cache identity dimensions belong in one cache-identity page.
- Individual CLI commands belong in generated command reference groups; guides should teach workflows.
- View Studio APIs should be grouped by purpose rather than one page per endpoint.

## 4.3 Add the complete rendering API taxonomy

The docs must distinguish:

```text
View engine APIs
    view.render()
    view.renderMarkdown()
    view.compileMarkdown()
    view.renderDocs()
    view.renderUniversal()
    view.iterate()
    view.stream()
    view.clientModule()

HTTP response APIs
    res.render()
    res.renderUniversal()
    res.streamView()
```

Each page must explain return types, request-aware data, header ownership, cancellation, SDSPA behavior, and which layer sends the response.

## 4.4 Document streaming honestly

The current stream path performs a complete View render and then emits bounded chunks with backpressure. It is useful for transport behavior and large response delivery, but it is not yet compiler-native shell-first progressive SSR. That limitation must be explicit.

## 4.5 Complete the RNV language chapters

The original plan needs explicit coverage of:

- comments and verbatim blocks;
- `unless`, `isset`, `empty`, `forelse`, `for`, `while`, and `switch`;
- JSON, class, and style directives;
- CSRF and HTTP method fields;
- old input and validation errors;
- macro and custom-directive target behavior;
- asynchronous values and helper execution.

## 4.6 Deepen component documentation

Add first-class coverage for:

- `AttributesBag`;
- declared-prop removal from fallthrough attributes;
- class/style merging;
- default, named, inherited, forwarded, and fallthrough slots;
- slot helper methods;
- strict slots and allowed-slot contracts;
- component resolution and naming;
- components used inside Universal Views.

Rename “Universal Components” to **Components in Universal Views** unless a separately registered Universal component type becomes an explicit public contract.

## 4.7 Keep Studio definitions distinct from runtime requirements

Ordinary `.rnv` files do not require View Studio definitions. Studio definitions add discovery, contracts, stories, analysis, manifests, and operational governance. The docs must never make Studio metadata look mandatory for ordinary rendering.

Likewise, a Studio “filter” definition should not be documented as a new RNV pipe syntax unless the runtime source defines such syntax. Explain its actual registration relationship to helpers.

## 4.8 Move layout/page targets to SDSPA integration

Layout targets and page targets are navigation and document-commit concerns. Core layout documentation should focus on inheritance, sections, stacks, and rendering order; target ownership belongs in the SDSPA integration chapter.

## 4.9 Separate base hydration from activation strategies

Base Universal hydration covers marker discovery, reactive bindings, scope ownership, protocol/build matching, and disposal. The `load`, `idle`, `visible`, `interaction`, `media`, `manual`, and `never` strategies should be taught as activation policies for islands and companions rather than presented as seven unrelated whole-page hydration systems.

## 4.10 Add current limitations and non-goals

The docs need an honest page or callout covering:

- server templates do not call browser globals during SSR;
- Universal View does not introduce another signal, cache, Store, Model, router, morph engine, Live registry, or socket owner;
- public state is an explicit browser DTO, not the complete server data object;
- current View streaming is buffered rendering followed by streamed delivery;
- Studio metadata is optional for runtime rendering;
- compatibility APIs remain available but may not be the recommended new path.

---

# 5. Canonical documentation catalogue

Create one deterministic page catalogue, following the same source-of-truth model used elsewhere in RawNode documentation:

```text
config/docs/menus/view/catalog.js
```

Each record should contain:

```js
{
  id: 'view-rendering-response-render',
  slug: 'res-render',
  path: 'rendering/res-render',
  method: 'resRender',
  routeName: 'rendering.res-render',
  view: 'docs.view.rendering.res-render',
  source: 'resources/views/docs/view/rendering/res-render.md',
  docPath: 'view/rendering/res-render',
  title: 'Rendering HTTP Pages with res.render()',
  label: 'res.render()',
  group: 'rendering',
  order: 100,
  tocDepth: 4,
  icon: 'tabler-file-code',
  status: 'stable',
  since: '1.0.0',
  audience: ['application'],
  prerequisites: ['view-quick-start'],
  related: ['view-rendering-view-render'],
  sourceRefs: ['src/routes/http/Response.js', 'src/view/index.js'],
  testRefs: ['tests/view/render-response.test.js'],
  description: 'Render a request-aware RawNode View through the HTTP response lifecycle.'
}
```

Generate from this catalogue:

- routes;
- controllers or controller method mapping;
- sidebar navigation;
- search records;
- sitemap entries;
- breadcrumbs;
- previous/next links;
- warming/preload lists;
- documentation manifests;
- link validation;
- missing-page reports;
- documentation coverage reports.

Never maintain separate hand-written copies of page identity in routes, sidebar, search, and sitemap files.

---

# 6. Page archetypes

## 6.1 Concept page

1. Definition
2. Why it exists
3. Mental model
4. Ownership boundaries
5. When to use it
6. When not to use it
7. Related concepts

## 6.2 Guide page

1. Goal
2. Prerequisites
3. Smallest working example
4. Step-by-step explanation
5. Production version
6. Security notes
7. Failure modes
8. Related pages

## 6.3 API page

1. Signature
2. Parameters
3. Return value
4. Lifecycle and ownership
5. Examples
6. Errors
7. Compatibility behavior
8. Source and test references

## 6.4 Operations page

1. Purpose
2. Preconditions
3. Dry run
4. Human output
5. JSON/machine output
6. Failure and exit behavior
7. Security/authorization
8. CI/CD usage
9. Rollback

## 6.5 Troubleshooting page

1. Symptom
2. Meaning
3. Likely causes
4. Diagnostic commands
5. Correct fix
6. Unsafe workarounds to avoid
7. Regression test

---

# 7. Generated reference policy

The following reference sections should be generated or source-verified during documentation builds:

- public exports;
- `RawView` public methods;
- Routes response methods;
- RNV directives;
- View helpers and globals;
- Auth/Access directives;
- Universal capabilities;
- activation strategies;
- command signatures;
- configuration keys;
- environment variables;
- compatibility profile values;
- error codes;
- events and metrics;
- manifest schema versions;
- package export paths and import-map aliases.

Hand-written explanation is still required, but the enumerated contract must come from source registries or conformance fixtures.

---

# 8. Documentation quality gates

A production documentation build should fail when:

1. A catalogue entry has no source file.
2. A source file has no catalogue entry unless explicitly excluded.
3. A route, sidebar item, search item, or sitemap item disagrees with the catalogue.
4. A documented command signature is absent from the command registry.
5. A documented public method is absent from the current public API.
6. A public export lacks reference coverage.
7. An RNV example fails compilation.
8. A rendering example fails execution.
9. A Universal example fails descriptor or browser validation.
10. A code block contains a known-invalid import alias.
11. An internal or roadmap API is presented as Stable.
12. A link, anchor, breadcrumb, or previous/next relation is broken.
13. A security-sensitive example exposes private state or uses raw HTML unsafely.
14. A production example omits manifest verification where the production profile requires it.
15. A page exceeds content, heading, or navigation budgets without an explicit exception.

Recommended build checks:

```text
catalog conformance
route conformance
sidebar conformance
search conformance
source-reference validation
snippet syntax checks
RNV compile checks
SSR fixture renders
Universal descriptor checks
browser smoke tests
accessibility analysis
security analysis
link and anchor checks
manifest verification
snapshot comparison
```

---

# 9. Publication roadmap

## Phase 0 — Documentation infrastructure

- Build the canonical View page catalogue.
- Generate routes, menu, search, sitemap, prev/next, and warm lists.
- Add page statuses, source references, and test references.
- Add documentation conformance commands and CI gates.

## Phase 1 — Core authoring experience

Publish pages 1–52:

- Quick Start;
- rendering APIs;
- complete RNV fundamentals;
- layouts, sections, stacks, includes;
- components and slots;
- helpers, composers, creators, request data;
- namespaces, themes, tenants, locales, resolver.

This is the minimum production-quality public release.

## Phase 2 — Markdown, security, compiler, cache, manifests

Publish pages 53–92:

- Markdown and Docs;
- import maps;
- compiler behavior;
- runtime and security;
- cache;
- manifests;
- profiles.

## Phase 3 — Universal View

Publish pages 93–110 as a distinct book within View.

Every page must preserve the server/browser ownership model and clearly identify public-state boundaries.

## Phase 4 — View Studio and operations

Publish pages 111–136:

- Studio definitions and analysis;
- stories and snapshots;
- preview;
- commands;
- observability;
- production and integrations.

## Phase 5 — Tutorials and generated reference

Publish pages 137–150, then continuously regenerate reference inventories from source.

---

# 10. Recommended documentation landing page

The View landing page should offer task-based entry points rather than exposing the entire reference tree immediately:

```text
Build with RawNode View
├── Render my first page
├── Learn the RNV language
├── Build layouts and components
├── Render Markdown documentation
├── Add browser behavior with Universal View
├── Operate View with View Studio
├── Prepare View for production
└── Browse the complete reference
```

Also offer audience tracks:

- **Application Developer** — rendering, RNV, components, data, forms.
- **Frontend/Universal Developer** — Universal View, Reactive, islands, companions.
- **Documentation Author** — Markdown, Docs, code highlighter, SDSPA.
- **Platform Operator** — profiles, manifests, Studio, release gates, metrics.
- **Extension Author** — directives, helpers, Markdown transforms, Studio definitions.
- **Framework Contributor** — compiler, runtime, manifests, internals.

---

# 11. Final acceptance criteria

The official RawNode View documentation is ready when it:

- gets a new developer to a successful render in minutes;
- documents every stable public rendering mode without confusing engine and HTTP APIs;
- covers the complete practical RNV language;
- documents `AttributesBag`, slot behavior, and request-scoped globals correctly;
- explains resolver precedence across namespace, tenant, theme, locale, and base views;
- distinguishes all three manifest types;
- states the current streaming contract honestly;
- treats Universal View as a split runtime rather than browser globals inside SSR;
- defines lifecycle ownership across View, Reactive, Routes, SDSPA, Live, Editor, and realtime;
- labels Studio metadata as operational rather than mandatory for ordinary views;
- marks compatibility, internal, and roadmap APIs visibly;
- derives contract inventories from the current source;
- validates every important code example;
- includes security, failure, performance, and production guidance;
- supports deterministic routes, navigation, search, sitemap, warming, and release validation from one canonical catalogue;
- can be published incrementally without breaking page identity or navigation.

The original 375-topic plan should be retained as `coverage-matrix.md`; this Version 2 plan should become the public information architecture and publication roadmap.
