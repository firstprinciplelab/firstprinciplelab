'use strict';

// config/docs/menus/view/catalog.js

import { deepFreeze } from '../menu-utils.js';

export const VIEW_DOCS_SCHEMA_VERSION = 1;
export const VIEW_DOCS_EXPECTED_PAGE_COUNT = 150;

export const VIEW_DOCS_STATUSES = deepFreeze([
  'stable',
  'advanced',
  'compatibility',
  'operational',
  'internal',
  'roadmap',
]);

export const VIEW_DOCS_CONTENT_STATUSES = deepFreeze([
  'planned',
  'draft',
  'review',
  'published',
  'deprecated',
]);

export const VIEW_DOCS_BOOKS = deepFreeze([
  {
    "key": "start-rendering",
    "id": "view-book-start-rendering",
    "label": "Book I — Start Here & Rendering",
    "shortLabel": "Start Here & Rendering",
    "icon": "tabler-rocket",
    "description": "Render pages through the View engine and the request-aware HTTP response layer.",
    "order": 10
  },
  {
    "key": "rnv-language",
    "id": "view-book-rnv-language",
    "label": "Book II — The RNV Language",
    "shortLabel": "The RNV Language",
    "icon": "tabler-code",
    "description": "Learn the complete practical RNV template language and composition model.",
    "order": 20
  },
  {
    "key": "components-data",
    "id": "view-book-components-data",
    "label": "Book III — Components & View Data",
    "shortLabel": "Components & View Data",
    "icon": "tabler-components",
    "description": "Build reusable components and establish safe data contracts.",
    "order": 30
  },
  {
    "key": "resolution-applications",
    "id": "view-book-resolution-applications",
    "label": "Book IV — Resolution & Large Applications",
    "shortLabel": "Resolution & Large Applications",
    "icon": "tabler-route-alt-left",
    "description": "Resolve views across namespaces, themes, tenants, locales, and large applications.",
    "order": 40
  },
  {
    "key": "markdown-docs",
    "id": "view-book-markdown-docs",
    "label": "Book V — Markdown & Documentation Rendering",
    "shortLabel": "Markdown & Docs Rendering",
    "icon": "tabler-markdown",
    "description": "Render Markdown and build complete documentation applications.",
    "order": 50
  },
  {
    "key": "assets-compilation",
    "id": "view-book-assets-compilation",
    "label": "Book VI — Assets, Import Maps & Compilation",
    "shortLabel": "Assets, Import Maps & Compilation",
    "icon": "tabler-binary-tree-2",
    "description": "Manage browser modules and understand the compiler pipeline.",
    "order": 60
  },
  {
    "key": "runtime-foundation",
    "id": "view-book-runtime-foundation",
    "label": "Book VII — Runtime, Security, Cache, Manifests & Profiles",
    "shortLabel": "Runtime & Production Foundations",
    "icon": "tabler-shield-cog",
    "description": "Operate View through bounded runtime, security, cache, manifests, and profiles.",
    "order": 70
  },
  {
    "key": "universal-view",
    "id": "view-book-universal-view",
    "label": "Book VIII — RawNode Universal View",
    "shortLabel": "RawNode Universal View",
    "icon": "tabler-browser-check",
    "description": "Add capability-scoped browser behavior without replacing the server-first View platform.",
    "order": 80
  },
  {
    "key": "studio-operations",
    "id": "view-book-studio-operations",
    "label": "Book IX — View Studio & Operations",
    "shortLabel": "View Studio & Operations",
    "icon": "tabler-tools",
    "description": "Discover, analyze, preview, validate, and govern View applications.",
    "order": 90
  },
  {
    "key": "production-integrations",
    "id": "view-book-production-integrations",
    "label": "Book X — Production, Performance, Migration & Integrations",
    "shortLabel": "Production & Integrations",
    "icon": "tabler-building-factory-2",
    "description": "Prepare, deploy, measure, migrate, and integrate RawNode View.",
    "order": 100
  },
  {
    "key": "tutorials",
    "id": "view-book-tutorials",
    "label": "Book XI — Complete Tutorials",
    "shortLabel": "Complete Tutorials",
    "icon": "tabler-school",
    "description": "Build complete applications from basic rendering through enterprise release.",
    "order": 110
  },
  {
    "key": "reference-internals",
    "id": "view-book-reference-internals",
    "label": "Book XII — Reference & Internals",
    "shortLabel": "Reference & Internals",
    "icon": "tabler-braces",
    "description": "Browse public contracts and study extension and contributor architecture.",
    "order": 120
  }
]);

export const VIEW_DOCS_GROUPS = deepFreeze([
  {
    "key": "start",
    "book": "start-rendering",
    "id": "view-group-start",
    "label": "Start Here",
    "icon": "tabler-rocket",
    "description": "Understand RawNode View and reach the first successful render quickly.",
    "order": 10,
    "root": "start",
    "status": "stable",
    "pillar": "authoring",
    "archetype": "guide",
    "audience": [
      "application"
    ],
    "sourceRefs": [
      "src/view/index.js",
      "src/foundation/providers/ViewServiceProvider.js"
    ],
    "keywords": [
      "getting started",
      "overview",
      "installation"
    ]
  },
  {
    "key": "rendering",
    "book": "start-rendering",
    "id": "view-group-rendering",
    "label": "Rendering APIs",
    "icon": "tabler-browser",
    "description": "Choose the correct View-engine or HTTP response rendering API.",
    "order": 20,
    "root": "rendering",
    "status": "stable",
    "pillar": "authoring",
    "archetype": "api",
    "audience": [
      "application"
    ],
    "sourceRefs": [
      "src/view/index.js",
      "src/routes/http/Response.js"
    ],
    "keywords": [
      "render",
      "response",
      "streaming",
      "http"
    ]
  },
  {
    "key": "rnv",
    "book": "rnv-language",
    "id": "view-group-rnv",
    "label": "The RNV Language",
    "icon": "tabler-code",
    "description": "Author safe and expressive .rnv templates.",
    "order": 30,
    "root": "rnv",
    "status": "stable",
    "pillar": "authoring",
    "archetype": "guide",
    "audience": [
      "application",
      "extension"
    ],
    "sourceRefs": [
      "src/view/compiler/index.js",
      "src/view/compiler/directives.js",
      "src/view/compiler/lexer2.js"
    ],
    "keywords": [
      "rnv",
      "templates",
      "directives",
      "expressions"
    ]
  },
  {
    "key": "composition",
    "book": "rnv-language",
    "id": "view-group-composition",
    "label": "Composition",
    "icon": "tabler-layout-board",
    "description": "Compose layouts, sections, stacks, includes, and macros.",
    "order": 40,
    "root": "composition",
    "status": "stable",
    "pillar": "authoring",
    "archetype": "guide",
    "audience": [
      "application"
    ],
    "sourceRefs": [
      "src/view/compiler/directives.js",
      "src/view/runtime/client.js"
    ],
    "keywords": [
      "layouts",
      "sections",
      "stacks",
      "includes"
    ]
  },
  {
    "key": "components",
    "book": "components-data",
    "id": "view-group-components",
    "label": "Components & Slots",
    "icon": "tabler-components",
    "description": "Build reusable component contracts with props, attributes, and slots.",
    "order": 50,
    "root": "components",
    "status": "stable",
    "pillar": "authoring",
    "archetype": "guide",
    "audience": [
      "application",
      "extension"
    ],
    "sourceRefs": [
      "src/view/index.js",
      "src/view/compiler/directives.js"
    ],
    "keywords": [
      "components",
      "slots",
      "props",
      "attributes"
    ]
  },
  {
    "key": "data",
    "book": "components-data",
    "id": "view-group-data",
    "label": "View Data & Globals",
    "icon": "tabler-database",
    "description": "Pass data safely and use helpers, composers, creators, and request-scoped globals.",
    "order": 60,
    "root": "data",
    "status": "stable",
    "pillar": "authoring",
    "archetype": "guide",
    "audience": [
      "application"
    ],
    "sourceRefs": [
      "src/view/index.js",
      "src/view/runtime/ViewDataBag.js",
      "src/view/integrations/AuthAccessViewBridge.js"
    ],
    "keywords": [
      "data",
      "helpers",
      "globals",
      "composers"
    ]
  },
  {
    "key": "organization",
    "book": "resolution-applications",
    "id": "view-group-organization",
    "label": "Resolution & Large Applications",
    "icon": "tabler-route",
    "description": "Organize and resolve views across namespaces and application variants.",
    "order": 70,
    "root": "organization",
    "status": "advanced",
    "pillar": "authoring",
    "archetype": "guide",
    "audience": [
      "application",
      "platform"
    ],
    "sourceRefs": [
      "src/view/resolution/ViewResolver.js",
      "src/view/fs/loader.js"
    ],
    "keywords": [
      "resolver",
      "namespace",
      "theme",
      "tenant",
      "locale"
    ]
  },
  {
    "key": "markdown",
    "book": "markdown-docs",
    "id": "view-group-markdown",
    "label": "Markdown",
    "icon": "tabler-markdown",
    "description": "Compile Markdown safely with metadata, code, components, and transforms.",
    "order": 80,
    "root": "markdown",
    "status": "stable",
    "pillar": "authoring",
    "archetype": "guide",
    "audience": [
      "documentation",
      "application"
    ],
    "sourceRefs": [
      "src/view/markdown/index.js",
      "src/view/markdown/extensions.js"
    ],
    "keywords": [
      "markdown",
      "front matter",
      "toc",
      "code fences"
    ]
  },
  {
    "key": "docs-rendering",
    "book": "markdown-docs",
    "id": "view-group-docs-rendering",
    "label": "Documentation Rendering",
    "icon": "tabler-books",
    "description": "Build documentation shells, navigation, metadata, and application integrations.",
    "order": 90,
    "root": "docs-rendering",
    "status": "advanced",
    "pillar": "authoring",
    "archetype": "guide",
    "audience": [
      "documentation",
      "platform"
    ],
    "sourceRefs": [
      "src/view/docs/registry.js",
      "src/view/markdown/index.js"
    ],
    "keywords": [
      "documentation",
      "docs resolver",
      "breadcrumbs",
      "navigation"
    ]
  },
  {
    "key": "assets",
    "book": "assets-compilation",
    "id": "view-group-assets",
    "label": "Assets & Import Maps",
    "icon": "tabler-package",
    "description": "Resolve assets and authorize browser module graphs through import maps.",
    "order": 100,
    "root": "assets",
    "status": "advanced",
    "pillar": "authoring",
    "archetype": "guide",
    "audience": [
      "application",
      "universal",
      "operator"
    ],
    "sourceRefs": [
      "src/view/importmap/ImportMapManager.js",
      "src/view/importmap/ImportMapPolicy.js",
      "src/foundation/providers/ViewServiceProvider.js"
    ],
    "keywords": [
      "assets",
      "import map",
      "modules",
      "preload"
    ]
  },
  {
    "key": "compilation",
    "book": "assets-compilation",
    "id": "view-group-compilation",
    "label": "Compilation",
    "icon": "tabler-binary-tree-2",
    "description": "Understand IR, legacy compatibility, targets, generated source, and compiler extensions.",
    "order": 110,
    "root": "compilation",
    "status": "advanced",
    "pillar": "authoring",
    "archetype": "concept",
    "audience": [
      "extension",
      "contributor",
      "platform"
    ],
    "sourceRefs": [
      "src/view/compiler/ir/index.js",
      "src/view/compiler/ir/codegen_ssr.js",
      "src/view/compiler/ir/codegen_dom.js",
      "src/view/compiler/ir/expr.js"
    ],
    "keywords": [
      "compiler",
      "ir",
      "ssr",
      "dom",
      "codegen"
    ]
  },
  {
    "key": "runtime",
    "book": "runtime-foundation",
    "id": "view-group-runtime",
    "label": "Runtime",
    "icon": "tabler-cpu",
    "description": "Operate request-scoped render execution, ownership, budgets, and disposal.",
    "order": 120,
    "root": "runtime",
    "status": "advanced",
    "pillar": "authoring",
    "archetype": "concept",
    "audience": [
      "platform",
      "operator",
      "extension"
    ],
    "sourceRefs": [
      "src/view/runtime/ViewRuntime.js",
      "src/view/runtime/ViewExecutionBudget.js",
      "src/view/index.js"
    ],
    "keywords": [
      "runtime",
      "render context",
      "lifecycle",
      "budget"
    ]
  },
  {
    "key": "security",
    "book": "runtime-foundation",
    "id": "view-group-security",
    "label": "Security",
    "icon": "tabler-shield-lock",
    "description": "Apply trusted values, output policies, URL rules, CSP, and root enforcement.",
    "order": 130,
    "root": "security",
    "status": "advanced",
    "pillar": "authoring",
    "archetype": "guide",
    "audience": [
      "application",
      "security",
      "operator"
    ],
    "sourceRefs": [
      "src/view/security/ViewSecurityPolicy.js",
      "src/view/security/TrustedValues.js",
      "src/view/runtime/ViewDataBag.js"
    ],
    "keywords": [
      "security",
      "trusted html",
      "csp",
      "url policy"
    ]
  },
  {
    "key": "caching",
    "book": "runtime-foundation",
    "id": "view-group-caching",
    "label": "Caching",
    "icon": "tabler-database-cog",
    "description": "Understand cache layers, identities, invalidation, warming, and diagnostics.",
    "order": 140,
    "root": "caching",
    "status": "advanced",
    "pillar": "authoring",
    "archetype": "operations",
    "audience": [
      "operator",
      "platform"
    ],
    "sourceRefs": [
      "src/view/cache/ViewCacheKey.js",
      "src/view/cache/ViewCacheManager.js",
      "src/view/fs/loader.js"
    ],
    "keywords": [
      "cache",
      "identity",
      "invalidation",
      "warming"
    ]
  },
  {
    "key": "manifests",
    "book": "runtime-foundation",
    "id": "view-group-manifests",
    "label": "Manifests",
    "icon": "tabler-file-certificate",
    "description": "Distinguish and verify View, Universal View, and View Studio manifests.",
    "order": 150,
    "root": "manifests",
    "status": "operational",
    "pillar": "studio",
    "archetype": "operations",
    "audience": [
      "operator",
      "platform"
    ],
    "sourceRefs": [
      "src/view/manifest/ViewManifest.js",
      "src/view/manifest/precompile.js",
      "src/view/universal/manifest/UniversalViewManifest.js",
      "src/view/studio/manifest/ViewStudioManifestManager.js"
    ],
    "keywords": [
      "manifest",
      "integrity",
      "build id",
      "drift"
    ]
  },
  {
    "key": "profiles",
    "book": "runtime-foundation",
    "id": "view-group-profiles",
    "label": "Compatibility Profiles",
    "icon": "tabler-adjustments",
    "description": "Choose and migrate between compat, enterprise, production, strict, and test behavior.",
    "order": 160,
    "root": "profiles",
    "status": "advanced",
    "pillar": "authoring",
    "archetype": "reference",
    "audience": [
      "application",
      "operator",
      "platform"
    ],
    "sourceRefs": [
      "src/view/compatibility/CompatibilityProfile.js",
      "src/view/configuration/ViewConfiguration.js"
    ],
    "keywords": [
      "profiles",
      "compatibility",
      "production",
      "strict"
    ]
  },
  {
    "key": "universal",
    "book": "universal-view",
    "id": "view-group-universal",
    "label": "RawNode Universal View",
    "icon": "tabler-browser-check",
    "description": "Hydrate server-rendered views through explicit public state and capability ownership.",
    "order": 170,
    "root": "universal",
    "status": "advanced",
    "pillar": "universal",
    "archetype": "guide",
    "audience": [
      "universal",
      "application",
      "platform"
    ],
    "sourceRefs": [
      "src/view/universal/index.js",
      "src/view/universal/UniversalViewManager.js",
      "resources/assets/js/view/universal/index.js",
      "resources/assets/js/view/universal/runtime/UniversalViewRuntime.js"
    ],
    "keywords": [
      "universal view",
      "hydration",
      "public state",
      "islands",
      "companions"
    ]
  },
  {
    "key": "studio",
    "book": "studio-operations",
    "id": "view-group-studio",
    "label": "View Studio",
    "icon": "tabler-tools",
    "description": "Model, discover, analyze, preview, and generate View applications.",
    "order": 180,
    "root": "studio",
    "status": "operational",
    "pillar": "studio",
    "archetype": "operations",
    "audience": [
      "operator",
      "extension",
      "contributor"
    ],
    "sourceRefs": [
      "src/view/studio/index.js",
      "src/view/studio/ViewStudioManager.js",
      "src/view/studio/contracts/index.js"
    ],
    "keywords": [
      "view studio",
      "definitions",
      "analysis",
      "preview"
    ]
  },
  {
    "key": "studio-operations",
    "book": "studio-operations",
    "id": "view-group-studio-operations",
    "label": "Studio Commands & Observability",
    "icon": "tabler-terminal-2",
    "description": "Operate View and Universal View through commands, health, metrics, and automation.",
    "order": 190,
    "root": "operations",
    "status": "operational",
    "pillar": "studio",
    "archetype": "operations",
    "audience": [
      "operator",
      "platform"
    ],
    "sourceRefs": [
      "src/view/console/ViewCommands.js",
      "src/view/universal/console/UniversalViewCommands.js",
      "src/view/studio/console/ViewStudioCommands.js",
      "src/view/observability/ViewProfiler.js"
    ],
    "keywords": [
      "cli",
      "commands",
      "health",
      "metrics",
      "profiling"
    ]
  },
  {
    "key": "production",
    "book": "production-integrations",
    "id": "view-group-production",
    "label": "Production & Performance",
    "icon": "tabler-building-factory-2",
    "description": "Prepare, verify, benchmark, deploy, roll back, and migrate RawNode View.",
    "order": 200,
    "root": "operations",
    "status": "operational",
    "pillar": "studio",
    "archetype": "operations",
    "audience": [
      "operator",
      "platform",
      "application"
    ],
    "sourceRefs": [
      "src/view/manifest/precompile.js",
      "src/view/runtime/ViewRuntime.js",
      "src/routes/http/Response.js"
    ],
    "keywords": [
      "production",
      "deployment",
      "performance",
      "migration"
    ]
  },
  {
    "key": "integrations",
    "book": "production-integrations",
    "id": "view-group-integrations",
    "label": "Integrations",
    "icon": "tabler-plug-connected",
    "description": "Integrate RawNode View with framework and browser platform owners without duplicating runtimes.",
    "order": 210,
    "root": "integrations",
    "status": "advanced",
    "pillar": "cross-platform",
    "archetype": "integration",
    "audience": [
      "application",
      "platform",
      "extension"
    ],
    "sourceRefs": [
      "src/foundation/providers/ViewServiceProvider.js",
      "src/routes/http/Response.js",
      "src/view/adapters/express.js",
      "src/view/adapters/fastify.js"
    ],
    "keywords": [
      "integration",
      "routes",
      "reactive",
      "sdspa",
      "live",
      "editor"
    ]
  },
  {
    "key": "tutorials",
    "book": "tutorials",
    "id": "view-group-tutorials",
    "label": "Complete Tutorials",
    "icon": "tabler-school",
    "description": "Build complete applications through task-oriented end-to-end tutorials.",
    "order": 220,
    "root": "tutorials",
    "status": "stable",
    "pillar": "cross-platform",
    "archetype": "tutorial",
    "audience": [
      "application",
      "documentation",
      "universal",
      "operator"
    ],
    "sourceRefs": [
      "src/view/index.js",
      "resources/views"
    ],
    "keywords": [
      "tutorial",
      "application",
      "build",
      "example"
    ]
  },
  {
    "key": "reference",
    "book": "reference-internals",
    "id": "view-group-reference",
    "label": "Reference",
    "icon": "tabler-braces",
    "description": "Browse indexed APIs, directives, helpers, configuration, errors, events, and metrics.",
    "order": 230,
    "root": "reference",
    "status": "stable",
    "pillar": "cross-platform",
    "archetype": "reference",
    "audience": [
      "application",
      "extension",
      "operator"
    ],
    "sourceRefs": [
      "src/view/index.js",
      "types/view/index.d.ts"
    ],
    "keywords": [
      "reference",
      "api",
      "directives",
      "configuration"
    ]
  },
  {
    "key": "internals",
    "book": "reference-internals",
    "id": "view-group-internals",
    "label": "Internals & Contributor Guide",
    "icon": "tabler-hierarchy-3",
    "description": "Study architecture, extension contracts, testing, and contributor workflows.",
    "order": 240,
    "root": "internals",
    "status": "internal",
    "pillar": "cross-platform",
    "archetype": "internal",
    "audience": [
      "contributor",
      "extension"
    ],
    "sourceRefs": [
      "src/view",
      "resources/assets/js/view"
    ],
    "keywords": [
      "internals",
      "architecture",
      "extensions",
      "contributors"
    ]
  }
]);

const PAGE_DEFINITIONS = [
  [
    1,
    "start",
    "",
    "RawNode View Overview",
    {
      "label": "Overview",
      "aliases": [
        "home",
        "overview",
        "landing"
      ],
      "index": true,
      "featured": true,
      "publicationPhase": 1,
      "badge": "Start",
      "badgeTone": "primary"
    }
  ],
  [
    2,
    "start",
    "start/quick-start",
    "Quick Start: Render Your First View",
    {
      "label": "Quick Start",
      "aliases": [
        "quick-start",
        "getting-started",
        "first-view"
      ],
      "index": false,
      "featured": true,
      "publicationPhase": 1,
      "badge": "Quick Start",
      "badgeTone": "success"
    }
  ],
  [
    3,
    "start",
    "start/installation",
    "Installation, Service Provider, and Boot",
    {
      "label": "Installation & Boot",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1,
      "archetype": "guide"
    }
  ],
  [
    4,
    "start",
    "start/directory-structure",
    "Directory Structure and View Conventions",
    {
      "label": "Directory Structure",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    5,
    "start",
    "start/mental-model",
    "The RawNode View Mental Model",
    {
      "label": "Mental Model",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    6,
    "start",
    "start/rendering-modes",
    "Choosing a Rendering Mode",
    {
      "label": "Choosing a Rendering Mode",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    7,
    "start",
    "start/ownership-boundaries",
    "View vs Routes vs SDSPA vs Universal View",
    {
      "label": "Ownership Boundaries",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    8,
    "start",
    "start/debugging",
    "Debugging Your First Render",
    {
      "label": "Debugging the First Render",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    9,
    "rendering",
    "rendering",
    "Rendering HTTP Pages with `res.render()`",
    {
      "label": "res.render()",
      "aliases": [
        "res-render",
        "http-rendering"
      ],
      "index": true,
      "featured": true,
      "publicationPhase": 1,
      "badge": "HTTP",
      "badgeTone": "info"
    }
  ],
  [
    10,
    "rendering",
    "rendering/view-render",
    "Rendering HTML with `view.render()`",
    {
      "label": "view.render()",
      "aliases": [
        "view-render",
        "html-string-rendering"
      ],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    11,
    "rendering",
    "rendering/data-options-context",
    "Render Data, Options, and Request Context",
    {
      "label": "Data, Options & Context",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    12,
    "rendering",
    "rendering/markdown-docs-apis",
    "Markdown and Documentation Rendering APIs",
    {
      "label": "Markdown & Docs APIs",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    13,
    "rendering",
    "rendering/universal-apis",
    "Universal View Rendering APIs",
    {
      "label": "Universal Rendering APIs",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    14,
    "rendering",
    "rendering/streaming",
    "Streaming and Large Responses",
    {
      "label": "Streaming",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1,
      "archetype": "guide"
    }
  ],
  [
    15,
    "rendering",
    "rendering/cancellation-deadlines-budgets",
    "Cancellation, Deadlines, and Execution Budgets",
    {
      "label": "Cancellation & Budgets",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1,
      "archetype": "guide"
    }
  ],
  [
    16,
    "rendering",
    "rendering/return-types-ownership",
    "Return Types and Transport Ownership",
    {
      "label": "Return Types & Ownership",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    17,
    "rendering",
    "rendering/errors",
    "RawViewError and Rendering Failure Handling",
    {
      "label": "Rendering Errors",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "security"
      ]
    }
  ],
  [
    18,
    "rnv",
    "rnv",
    "RNV Files, View Names, and Dot Notation",
    {
      "label": "RNV Files & View Names",
      "aliases": [
        "rnv-language"
      ],
      "index": true,
      "featured": true,
      "publicationPhase": 1,
      "badge": "Language",
      "badgeTone": "info"
    }
  ],
  [
    19,
    "rnv",
    "rnv/expressions-and-data-scope",
    "Expressions and Data Scope",
    {
      "label": "Expressions and Data Scope",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    20,
    "rnv",
    "rnv/output-security",
    "Escaped Output, Raw Output, and Trusted Values",
    {
      "label": "Output & Trusted Values",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    21,
    "rnv",
    "rnv/conditional-rendering",
    "Conditional Rendering",
    {
      "label": "Conditional Rendering",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    22,
    "rnv",
    "rnv/loops-and-iteration",
    "Loops and Iteration",
    {
      "label": "Loops and Iteration",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    23,
    "rnv",
    "rnv/advanced-conditionals",
    "`switch`, `unless`, `isset`, `empty`, and `forelse`",
    {
      "label": "Advanced Conditionals",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    24,
    "rnv",
    "rnv/async-values-and-async-helpers",
    "Async Values and Async Helpers",
    {
      "label": "Async Values and Async Helpers",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    25,
    "rnv",
    "rnv/comments-and-verbatim-content",
    "Comments and Verbatim Content",
    {
      "label": "Comments and Verbatim Content",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    26,
    "rnv",
    "rnv/json-class-style",
    "JSON, Class, and Style Directives",
    {
      "label": "JSON, Class, and Style Directives",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    27,
    "rnv",
    "rnv/forms",
    "Forms, CSRF, Method Fields, Old Input, and Errors",
    {
      "label": "Forms, CSRF & Errors",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1,
      "archetype": "guide"
    }
  ],
  [
    28,
    "composition",
    "composition",
    "Layouts and the Two-Phase Rendering Order",
    {
      "label": "Layouts & Render Order",
      "aliases": [],
      "index": true,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    29,
    "composition",
    "composition/sections",
    "Sections, Yield, Defaults, Parent, and Show",
    {
      "label": "Sections, Yield, Defaults, Parent, and Show",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    30,
    "composition",
    "composition/stacks",
    "Stacks, Push, Prepend, and Render-Once Content",
    {
      "label": "Stacks, Push, Prepend, and Render-Once Content",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    31,
    "composition",
    "composition/includes",
    "Includes, Conditional Includes, First Includes, and Collection Includes",
    {
      "label": "Includes, Conditional Includes, First Includes, and Collection Includes",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    32,
    "composition",
    "composition/macros-custom-directives",
    "Macros, Custom Directives, and the Complete RNV Syntax Model",
    {
      "label": "Macros & Custom Directives",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    33,
    "components",
    "components",
    "View Components and Component Resolution",
    {
      "label": "Components & Resolution",
      "aliases": [
        "view-components"
      ],
      "index": true,
      "featured": true,
      "publicationPhase": 1,
      "badge": "Components",
      "badgeTone": "success"
    }
  ],
  [
    34,
    "components",
    "components/props",
    "Props, Defaults, and Component Data Scope",
    {
      "label": "Props, Defaults, and Component Data Scope",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    35,
    "components",
    "components/attributes-bag",
    "`AttributesBag`, Fallthrough Attributes, and Class/Style Merging",
    {
      "label": "AttributesBag & Fallthrough",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    36,
    "components",
    "components/slots",
    "Default and Named Slots",
    {
      "label": "Default and Named Slots",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    37,
    "components",
    "components/slot-operations",
    "Slot Inspection, Rendering, Forwarding, and Fallthrough",
    {
      "label": "Slot Operations",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    38,
    "components",
    "components/contracts",
    "Nested Components, Strict Slots, and Component Contracts",
    {
      "label": "Strict Slots & Contracts",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    39,
    "components",
    "components/universal-view",
    "Components in Universal Views",
    {
      "label": "Components in Universal Views",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    40,
    "data",
    "data",
    "View Helpers and Global Functions",
    {
      "label": "View Helpers and Global Functions",
      "aliases": [],
      "index": true,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    41,
    "data",
    "data/shared-data-composers-creators",
    "Shared Data, Composers, and Creators",
    {
      "label": "Shared Data, Composers, and Creators",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    42,
    "data",
    "data/request-globals",
    "Request-Scoped Data, Auth, Access, Session, and Framework Globals",
    {
      "label": "Request-Scoped Globals",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    43,
    "data",
    "data/contracts-sensitive-values",
    "Variable Contracts, Required Data, Types, and Sensitive Values",
    {
      "label": "Variable Contracts",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    44,
    "data",
    "data/safe-data-bags",
    "Safe Data Bags, Data Limits, and Contract Testing",
    {
      "label": "Safe Data Bags",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "security"
      ]
    }
  ],
  [
    45,
    "organization",
    "organization",
    "The View Resolver and Resolution Pipeline",
    {
      "label": "Resolver Pipeline",
      "aliases": [],
      "index": true,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    46,
    "organization",
    "organization/namespaces",
    "Namespaces",
    {
      "label": "Namespaces",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    47,
    "organization",
    "organization/themes",
    "Themes and Theme Inheritance",
    {
      "label": "Themes and Theme Inheritance",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    48,
    "organization",
    "organization/tenants",
    "Tenant-Specific Views and Tenant Themes",
    {
      "label": "Tenant Views",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    49,
    "organization",
    "organization/locales",
    "Locales and Locale-Aware Resolution",
    {
      "label": "Locale Resolution",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    50,
    "organization",
    "organization/precedence-fallbacks",
    "Resolution Precedence, Fallbacks, and Overrides",
    {
      "label": "Precedence & Fallbacks",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    51,
    "organization",
    "organization/root-security-cycles",
    "Root Enforcement, Real Paths, and Dependency Cycles",
    {
      "label": "Root Security & Cycles",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    52,
    "organization",
    "organization/large-applications-studio-definitions",
    "Organizing Large Applications and Understanding Studio Definitions",
    {
      "label": "Large Applications & Studio Definitions",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 1
    }
  ],
  [
    53,
    "markdown",
    "markdown",
    "Markdown Overview and Rendering APIs",
    {
      "label": "Markdown Overview",
      "aliases": [
        "markdown-overview"
      ],
      "index": true,
      "featured": true,
      "publicationPhase": 2,
      "badge": "Markdown",
      "badgeTone": "info"
    }
  ],
  [
    54,
    "markdown",
    "markdown/front-matter-data",
    "Front Matter and Markdown Data Interpolation",
    {
      "label": "Front Matter and Markdown Data Interpolation",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    55,
    "markdown",
    "markdown/headings-toc",
    "Headings, Stable Slugs, and Tables of Contents",
    {
      "label": "Headings & TOC",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    56,
    "markdown",
    "markdown/code-fences-highlighter",
    "Code Fences and Code Highlighter Integration",
    {
      "label": "Code Fences & Highlighter",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    57,
    "markdown",
    "markdown/lists-tables-admonitions",
    "Lists, Tables, Admonitions, Tasks, and Code Tabs",
    {
      "label": "Lists, Tables, Admonitions, Tasks, and Code Tabs",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    58,
    "markdown",
    "markdown/links-images-security",
    "Links, Images, URL Safety, and Markdown HTML Policy",
    {
      "label": "Links, Images & URL Safety",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2,
      "archetype": "guide",
      "audience": [
        "application",
        "documentation",
        "operator",
        "security"
      ]
    }
  ],
  [
    59,
    "markdown",
    "markdown/extensions-transforms",
    "Markdown Extensions and Transforms",
    {
      "label": "Markdown Extensions and Transforms",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    60,
    "markdown",
    "markdown/components-slots",
    "Markdown Components and Slots",
    {
      "label": "Markdown Components and Slots",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    61,
    "docs-rendering",
    "docs-rendering",
    "Docs Rendering, Docs Resolvers, and Docs Registries",
    {
      "label": "Docs Resolver & Registry",
      "aliases": [
        "docs-rendering-overview"
      ],
      "index": true,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    62,
    "docs-rendering",
    "docs-rendering/metadata-navigation",
    "Documentation Metadata, Navigation, Breadcrumbs, Layouts, and Chrome",
    {
      "label": "Metadata, Navigation & Chrome",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    63,
    "docs-rendering",
    "docs-rendering/view-sdspa-live",
    "Building Documentation Applications with View, SDSPA, and Live",
    {
      "label": "View + SDSPA + Live Docs",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    64,
    "assets",
    "assets",
    "Asset, Source, Route, and Configuration Helpers",
    {
      "label": "Asset, Source, Route & Config Helpers",
      "aliases": [],
      "index": true,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    65,
    "assets",
    "assets/import-maps",
    "Import Maps and `@importmap`",
    {
      "label": "Import Maps",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    66,
    "assets",
    "assets/scopes-resolution-state",
    "Scopes, Module Resolution, and Import Map Render State",
    {
      "label": "Scopes & Module Resolution",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    67,
    "assets",
    "assets/preloads-csp-integrity",
    "Module Preloads, CSP, Integrity, Profiles, and Diagnostics",
    {
      "label": "Preloads, CSP & Integrity",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "security",
        "universal"
      ]
    }
  ],
  [
    68,
    "compilation",
    "compilation",
    "How View Compilation Works",
    {
      "label": "Compilation Overview",
      "aliases": [
        "compiler-overview"
      ],
      "index": true,
      "featured": false,
      "publicationPhase": 2,
      "badge": "Compiler",
      "badgeTone": "warning"
    }
  ],
  [
    69,
    "compilation",
    "compilation/ir-compiler",
    "The IR Compiler",
    {
      "label": "The IR Compiler",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    70,
    "compilation",
    "compilation/legacy-compiler",
    "The Legacy Compiler and Compatibility Role",
    {
      "label": "The Legacy Compiler and Compatibility Role",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    71,
    "compilation",
    "compilation/ssr-dom-targets",
    "SSR and DOM Compilation Targets",
    {
      "label": "SSR and DOM Compilation Targets",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    72,
    "compilation",
    "compilation/expressions-metadata-dependencies",
    "Expression Transformation, Compiler Metadata, and Dependencies",
    {
      "label": "Expressions, Metadata & Dependencies",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    73,
    "compilation",
    "compilation/loading-cache-identity",
    "Template Loading and Compiler Cache Identity",
    {
      "label": "Loading & Cache Identity",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    74,
    "compilation",
    "compilation/generated-source-debugging",
    "Generated Source, Source URLs, and Compiler Debugging",
    {
      "label": "Generated Source & Debugging",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    75,
    "compilation",
    "compilation/client-module-custom-directives",
    "`clientModule()` and Custom Directive Compiler Contracts",
    {
      "label": "clientModule() & Compiler Extensions",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    76,
    "runtime",
    "runtime",
    "RenderContext and ViewRuntime",
    {
      "label": "RenderContext & ViewRuntime",
      "aliases": [],
      "index": true,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    77,
    "runtime",
    "runtime/lifecycle-ownership",
    "Runtime Lifecycle, Ownership, and Disposal",
    {
      "label": "Lifecycle & Disposal",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    78,
    "runtime",
    "runtime/budgets-cancellation",
    "Execution Budgets, Cancellation, and Bounded Rendering",
    {
      "label": "Execution Budgets",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2,
      "archetype": "guide",
      "audience": [
        "extension",
        "operator",
        "platform",
        "security"
      ]
    }
  ],
  [
    79,
    "security",
    "security",
    "The RawNode View Security Model",
    {
      "label": "Security Model",
      "aliases": [
        "security-overview"
      ],
      "index": true,
      "featured": true,
      "publicationPhase": 2,
      "badge": "Security",
      "badgeTone": "danger"
    }
  ],
  [
    80,
    "security",
    "security/trusted-values",
    "Trusted Values and Raw Output Policies",
    {
      "label": "Trusted Values and Raw Output Policies",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "security"
      ]
    }
  ],
  [
    81,
    "security",
    "security/attributes-urls-scripts-csp",
    "Attribute, URL, Inline Script, and CSP Security",
    {
      "label": "Attributes, URLs, Scripts & CSP",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "security"
      ]
    }
  ],
  [
    82,
    "security",
    "security/helpers-data-roots",
    "Reserved Helpers, Safe Data Bags, and Root Security",
    {
      "label": "Helpers, Data & Root Security",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "security"
      ]
    }
  ],
  [
    83,
    "caching",
    "caching",
    "View Cache Architecture and Cache Layers",
    {
      "label": "Cache Architecture",
      "aliases": [
        "cache-overview"
      ],
      "index": true,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    84,
    "caching",
    "caching/identities-variants",
    "Cache Identities, Variants, and Build Awareness",
    {
      "label": "Cache Identities & Variants",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    85,
    "caching",
    "caching/invalidation-warming-watch",
    "Invalidation, Warming, Watch Mode, and Cache Diagnostics",
    {
      "label": "Invalidation, Warming & Watch",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2,
      "archetype": "guide"
    }
  ],
  [
    86,
    "manifests",
    "manifests",
    "Manifest Taxonomy: View, Universal, and Studio",
    {
      "label": "Manifest Taxonomy",
      "aliases": [
        "manifest-overview"
      ],
      "index": true,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    87,
    "manifests",
    "manifests/view-artifact",
    "The View Artifact Manifest",
    {
      "label": "View Artifact Manifest",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    88,
    "manifests",
    "manifests/universal-view",
    "The Universal View Manifest",
    {
      "label": "Universal View Manifest",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    89,
    "manifests",
    "manifests/view-studio",
    "The View Studio Manifest",
    {
      "label": "View Studio Manifest",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    90,
    "manifests",
    "manifests/integrity-drift-release",
    "Integrity, Byte Verification, Build Identity, Drift, and Release Evidence",
    {
      "label": "Integrity, Drift & Release Evidence",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2,
      "archetype": "guide",
      "audience": [
        "operator",
        "platform",
        "security"
      ]
    }
  ],
  [
    91,
    "profiles",
    "profiles",
    "Compatibility Profiles: Complete Matrix",
    {
      "label": "Profile Matrix",
      "aliases": [
        "profile-matrix"
      ],
      "index": true,
      "featured": false,
      "publicationPhase": 2
    }
  ],
  [
    92,
    "profiles",
    "profiles/migration",
    "Choosing and Migrating Between Profiles",
    {
      "label": "Profile Migration",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 2,
      "archetype": "guide"
    }
  ],
  [
    93,
    "universal",
    "universal",
    "Universal View Architecture and Runtime Ownership",
    {
      "label": "Architecture & Ownership",
      "aliases": [
        "universal-view",
        "universal-overview"
      ],
      "index": true,
      "featured": true,
      "publicationPhase": 3,
      "badge": "Universal",
      "badgeTone": "primary"
    }
  ],
  [
    94,
    "universal",
    "universal/quick-start",
    "Your First Universal View",
    {
      "label": "Universal Quick Start",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    95,
    "universal",
    "universal/apis-result-envelope",
    "Universal APIs and the Universal Result Envelope",
    {
      "label": "APIs & Result Envelope",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    96,
    "universal",
    "universal/descriptors-public-state",
    "Descriptors and Public State",
    {
      "label": "Descriptors & Public State",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    97,
    "universal",
    "universal/public-state-security",
    "Public-State DTOs, Redaction, and Security Budgets",
    {
      "label": "Public-State Security",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "platform",
        "security",
        "universal"
      ]
    }
  ],
  [
    98,
    "universal",
    "universal/capabilities",
    "Browser Capabilities and Capability Resolution",
    {
      "label": "Browser Capabilities",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    99,
    "universal",
    "universal/boot-roots-embedding",
    "Universal Boot, Root Selection, Wrapping, and Script Embedding",
    {
      "label": "Boot, Roots & Embedding",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    100,
    "universal",
    "universal/hydration-markers-bindings",
    "Hydration Markers, Text Bindings, and HTML-Range Bindings",
    {
      "label": "Hydration Markers & Bindings",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    101,
    "universal",
    "universal/hydration-scope",
    "HydrationScope, Effect Ownership, and Deterministic Disposal",
    {
      "label": "HydrationScope & Disposal",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    102,
    "universal",
    "universal/mismatch-recovery",
    "Hydration Mismatches, Protocol Versions, Build Mismatches, and Recovery",
    {
      "label": "Mismatch & Recovery",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "platform",
        "security",
        "universal"
      ]
    }
  ],
  [
    103,
    "universal",
    "universal/activation-strategies",
    "Activation Strategies: Load, Idle, Visible, Interaction, Media, Manual, Never",
    {
      "label": "Activation Strategies",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    104,
    "universal",
    "universal/islands",
    "View Islands",
    {
      "label": "Islands",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    105,
    "universal",
    "universal/island-modules",
    "Island Modules, Props, Lifecycle, Cleanup, Errors, and Timeouts",
    {
      "label": "Island Modules",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    106,
    "universal",
    "universal/companions",
    "View Companions",
    {
      "label": "Companions",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    107,
    "universal",
    "universal/companion-contracts",
    "Companion Mount Contracts, Scope, Cancellation, Cleanup, and Timeouts",
    {
      "label": "Companion Contracts",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    108,
    "universal",
    "universal/module-policy",
    "Browser Module Policy, Prefixes, Origins, Integrity, and Manifest Authorization",
    {
      "label": "Browser Module Policy",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "platform",
        "security",
        "universal"
      ]
    }
  ],
  [
    109,
    "universal",
    "universal/data-runtime",
    "Resources, Cache, Persistence, Cross-Tab, Offline, Store, Model, and MVC",
    {
      "label": "Resources, Cache & MVC",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    110,
    "universal",
    "universal/integrations-production",
    "Realtime, Live, SDSPA, Editor, Auth, Production, Testing, and Diagnostics",
    {
      "label": "Universal Integrations & Production",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 3
    }
  ],
  [
    111,
    "studio",
    "studio",
    "View Studio Overview and Definition Model",
    {
      "label": "Studio Overview",
      "aliases": [
        "view-studio",
        "studio-overview"
      ],
      "index": true,
      "featured": true,
      "publicationPhase": 4,
      "badge": "Studio",
      "badgeTone": "warning"
    }
  ],
  [
    112,
    "studio",
    "studio/discovery-registries",
    "Discovery, Registries, Catalogues, and Runtime Registration",
    {
      "label": "Discovery & Registries",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    113,
    "studio",
    "studio/source-analysis-dependencies",
    "Source Analysis, Dependency Graphs, References, and Variables",
    {
      "label": "Source & Dependency Analysis",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    114,
    "studio",
    "studio/analysis-pipelines",
    "Security, Accessibility, Markdown, Performance, and Integration Analysis",
    {
      "label": "Analysis Pipelines",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    115,
    "studio",
    "studio/stories-fixtures-snapshots",
    "Stories, Fixtures, Scenarios, and Snapshots",
    {
      "label": "Stories, Fixtures & Snapshots",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    116,
    "studio",
    "studio/preview-control-plane",
    "View Studio Preview Server, Authentication, and Local Control Plane",
    {
      "label": "Preview Control Plane",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    117,
    "studio",
    "studio/generators",
    "Generators and `make:view-*` Workflows",
    {
      "label": "Generators",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    118,
    "studio-operations",
    "operations",
    "Core View and Universal View Commands",
    {
      "label": "View Commands",
      "aliases": [
        "view-commands"
      ],
      "index": true,
      "featured": false,
      "publicationPhase": 4,
      "badge": "CLI",
      "badgeTone": "secondary"
    }
  ],
  [
    119,
    "studio-operations",
    "operations/inspection-validation",
    "Inspection, Validation, Lint, Security, Accessibility, and Markdown Commands",
    {
      "label": "Inspection & Validation Commands",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    120,
    "studio-operations",
    "operations/manifests-release-cache",
    "Manifest, Release, Cache, Watch, and Snapshot Commands",
    {
      "label": "Manifest, Release & Cache Commands",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    121,
    "studio-operations",
    "operations/observability-automation",
    "Health, Metrics, Prometheus, Profiling, Slow Views, and Automation APIs",
    {
      "label": "Health, Metrics & Automation",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    122,
    "production",
    "operations/production-readiness",
    "Production Readiness Checklist",
    {
      "label": "Production Readiness",
      "aliases": [
        "production-readiness"
      ],
      "index": false,
      "featured": true,
      "publicationPhase": 4,
      "badge": "Production",
      "badgeTone": "danger",
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "platform",
        "security"
      ]
    }
  ],
  [
    123,
    "production",
    "operations/production-configuration",
    "Production Configuration and Security",
    {
      "label": "Production Configuration",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "platform",
        "security"
      ]
    }
  ],
  [
    124,
    "production",
    "operations/precompilation-manifests",
    "Precompilation and Production Manifests",
    {
      "label": "Precompilation & Manifests",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "platform",
        "security"
      ]
    }
  ],
  [
    125,
    "production",
    "operations/deployment-rollback",
    "Verification, Warming, Boot Health, Deployment, and Rollback",
    {
      "label": "Deployment & Rollback",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4,
      "archetype": "guide",
      "audience": [
        "application",
        "operator",
        "platform",
        "security"
      ]
    }
  ],
  [
    126,
    "production",
    "operations/performance",
    "RawNode View Performance Model",
    {
      "label": "Performance Model",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    127,
    "production",
    "operations/streaming-limitations",
    "Streaming Performance and Current Progressive-Rendering Limitations",
    {
      "label": "Streaming Limitations",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4,
      "archetype": "guide"
    }
  ],
  [
    128,
    "production",
    "operations/migration",
    "Compatibility and Migration Guide",
    {
      "label": "Compatibility & Migration",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4,
      "archetype": "guide"
    }
  ],
  [
    129,
    "integrations",
    "integrations",
    "Standalone RawView and Framework Integration",
    {
      "label": "Standalone & Framework Integration",
      "aliases": [
        "integration-overview"
      ],
      "index": true,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    130,
    "integrations",
    "integrations/routes",
    "RawNode Routes Integration",
    {
      "label": "Routes Integration",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    131,
    "integrations",
    "integrations/reactive",
    "RawNode Reactive Integration",
    {
      "label": "Reactive Integration",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    132,
    "integrations",
    "integrations/sdspa",
    "RawNode SDSPA Integration",
    {
      "label": "SDSPA Integration",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    133,
    "integrations",
    "integrations/live",
    "RawNode Live Integration",
    {
      "label": "Live Integration",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    134,
    "integrations",
    "integrations/editor",
    "RawNode Editor Integration",
    {
      "label": "Editor Integration",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    135,
    "integrations",
    "integrations/platform-services",
    "Cache, Events, Security, Auth, Access, Filesystem, and Code Highlighter Integration",
    {
      "label": "Platform Service Integrations",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    136,
    "integrations",
    "integrations/express-fastify",
    "Express and Fastify Adapters",
    {
      "label": "Express & Fastify Adapters",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 4
    }
  ],
  [
    137,
    "tutorials",
    "tutorials",
    "Build a Simple Website",
    {
      "label": "Build a Simple Website",
      "aliases": [
        "tutorials-home"
      ],
      "index": true,
      "featured": true,
      "publicationPhase": 5,
      "badge": "Tutorial",
      "badgeTone": "success"
    }
  ],
  [
    138,
    "tutorials",
    "tutorials/layout-application",
    "Build a Layout-Based Application",
    {
      "label": "Layout-Based Application",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    139,
    "tutorials",
    "tutorials/component-library",
    "Build a Reusable Component Library",
    {
      "label": "Reusable Component Library",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    140,
    "tutorials",
    "tutorials/authenticated-form",
    "Build an Authenticated Form Application",
    {
      "label": "Authenticated Form Application",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    141,
    "tutorials",
    "tutorials/markdown-docs-site",
    "Build a Markdown Documentation Site",
    {
      "label": "Markdown Documentation Site",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    142,
    "tutorials",
    "tutorials/multi-tenant-theme",
    "Build a Multi-Tenant Themed Application",
    {
      "label": "Multi-Tenant Themed Application",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    143,
    "tutorials",
    "tutorials/universal-dashboard",
    "Build a Universal Dashboard",
    {
      "label": "Universal Dashboard",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    144,
    "tutorials",
    "tutorials/islands-resources-offline",
    "Build an Islands, Resources, Cache, and Offline Application",
    {
      "label": "Islands, Resources & Offline",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    145,
    "tutorials",
    "tutorials/view-sdspa-live-editor",
    "Build a View + SDSPA + Live + Editor Application",
    {
      "label": "View + SDSPA + Live + Editor",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    146,
    "tutorials",
    "tutorials/production-enterprise",
    "Build and Release a Production Enterprise Application",
    {
      "label": "Production Enterprise Release",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    147,
    "reference",
    "reference",
    "API Reference Index: RawView, Routes Response, Markdown, Universal, Studio",
    {
      "label": "API Reference Index",
      "aliases": [
        "api-reference"
      ],
      "index": true,
      "featured": true,
      "publicationPhase": 5,
      "badge": "Reference",
      "badgeTone": "secondary"
    }
  ],
  [
    148,
    "reference",
    "reference/rnv",
    "RNV, Directives, Helpers, Globals, Components, Attributes, and Slots Reference",
    {
      "label": "RNV & Component Reference",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    149,
    "reference",
    "reference/operations",
    "CLI, Configuration, Environment, Profiles, Manifests, Errors, Events, and Metrics Reference",
    {
      "label": "Operations Reference",
      "aliases": [],
      "index": false,
      "featured": false,
      "publicationPhase": 5
    }
  ],
  [
    150,
    "internals",
    "internals",
    "Internals, Architecture Diagrams, Extension Authoring, Testing, and Contributor Guide",
    {
      "label": "Internals & Contributor Guide",
      "aliases": [
        "internals-home"
      ],
      "index": true,
      "featured": false,
      "publicationPhase": 5,
      "badge": "Internal",
      "badgeTone": "dark"
    }
  ]
];

const GROUPS_BY_KEY = new Map(VIEW_DOCS_GROUPS.map((group) => [group.key, group]));
const BOOKS_BY_KEY = new Map(VIEW_DOCS_BOOKS.map((book) => [book.key, book]));
const ALLOWED_STATUSES = new Set(VIEW_DOCS_STATUSES);
const ALLOWED_CONTENT_STATUSES = new Set(VIEW_DOCS_CONTENT_STATUSES);
const ROOT_SEGMENTS = new Set([
  'start', 'rendering', 'rnv', 'composition', 'components', 'data',
  'organization', 'markdown', 'docs-rendering', 'assets', 'compilation',
  'runtime', 'security', 'caching', 'manifests', 'profiles', 'universal',
  'studio', 'operations', 'integrations', 'tutorials', 'reference', 'internals',
]);

function clean(value) {
  return String(value ?? '').trim();
}

function pathParts(value) {
  return clean(value).split('/').map(clean).filter(Boolean);
}

function camelCase(value) {
  const words = clean(value)
    .replaceAll('/', '-')
    .split(/[^a-zA-Z0-9]+/g)
    .filter(Boolean);

  if (words.length === 0) return 'index';
  return words
    .map((word, index) => {
      const normalized = word.toLowerCase();
      return index === 0
        ? normalized
        : normalized.charAt(0).toUpperCase() + normalized.slice(1);
    })
    .join('');
}

function canonicalIdentity(path, indexPage) {
  const normalized = clean(path).replace(/^\/+|\/+$/g, '');
  if (!normalized) {
    return {
      slug: 'index',
      method: 'index',
      routeName: 'index',
      view: 'docs.view.index',
      source: 'resources/views/docs/view/index.md',
      docPath: 'view',
    };
  }

  const parts = pathParts(normalized);
  const dotPath = parts.join('.');
  const filePath = indexPage
    ? `${normalized}/index.md`
    : `${normalized}.md`;
  const viewPath = indexPage
    ? `${dotPath}.index`
    : dotPath;
  const routeName = indexPage
    ? `${dotPath}.index`
    : dotPath;

  return {
    slug: normalized,
    method: camelCase(indexPage ? `${normalized}/index` : normalized),
    routeName,
    view: `docs.view.${viewPath}`,
    source: `resources/views/docs/view/${filePath}`,
    docPath: `view/${normalized}`,
  };
}

function keywordList(title, group, options = {}) {
  const titleWords = clean(title)
    .replace(/[`()@]/g, ' ')
    .split(/[^a-zA-Z0-9+.*_-]+/g)
    .map((word) => word.toLowerCase())
    .filter((word) => word.length > 1);

  return [...new Set([
    'rawnode view',
    'rnv',
    group.key,
    group.label.toLowerCase(),
    ...(group.keywords || []),
    ...titleWords,
    ...(options.keywords || []),
  ].map(clean).filter(Boolean))];
}

function descriptionFor(title, group, archetype) {
  const subject = clean(title).replace(/[.]$/g, '');
  if (archetype === 'tutorial') {
    return `${subject} end to end through supported, production-aware RawNode View contracts.`;
  }
  if (archetype === 'operations') {
    return `Operate ${subject} with deterministic diagnostics, bounded behavior, and release-safe controls.`;
  }
  if (archetype === 'reference') {
    return `Reference the stable contracts, signatures, configuration, and compatibility behavior for ${subject}.`;
  }
  if (archetype === 'internal') {
    return `Study ${subject} as implementation architecture rather than an ordinary application contract.`;
  }
  if (archetype === 'integration') {
    return `Integrate ${subject} while preserving RawNode runtime ownership boundaries.`;
  }
  return `Learn ${subject} within the ${group.label} documentation, including lifecycle, security, and production behavior.`;
}

function createBasePage(definition) {
  const [chapter, groupKey, path, title, supplied = {}] = definition;
  const group = GROUPS_BY_KEY.get(groupKey);
  if (!group) throw new Error(`Unknown RawNode View documentation group '${groupKey}'.`);
  const book = BOOKS_BY_KEY.get(group.book);
  if (!book) throw new Error(`Unknown RawNode View documentation book '${group.book}'.`);

  const identity = canonicalIdentity(path, supplied.index === true);
  const status = supplied.status || group.status;
  const archetype = supplied.archetype || group.archetype;
  const audience = Array.isArray(supplied.audience)
    ? supplied.audience
    : group.audience;

  return {
    chapter,
    id: path ? `view-${path.replaceAll('/', '-')}` : 'view-index',
    ...identity,
    path: clean(path),
    title: clean(title),
    label: clean(supplied.label || title),
    book: book.key,
    group: group.key,
    order: chapter * 10,
    bookOrder: book.order,
    groupOrder: group.order,
    tocDepth: Number.isInteger(supplied.tocDepth) ? supplied.tocDepth : 4,
    icon: clean(supplied.icon || group.icon),
    badge: clean(supplied.badge),
    badgeTone: clean(supplied.badgeTone),
    description: clean(supplied.description || descriptionFor(title, group, archetype)),
    keywords: keywordList(title, group, supplied),
    aliases: [...new Set((supplied.aliases || []).map(clean).filter(Boolean))],
    status,
    contentStatus: supplied.contentStatus || 'published',
    since: clean(supplied.since || '1.0.0'),
    audience: [...new Set((audience || []).map(clean).filter(Boolean))],
    prerequisites: [],
    related: [],
    sourceRefs: [...new Set([...(group.sourceRefs || []), ...(supplied.sourceRefs || [])])],
    testRefs: [...new Set(supplied.testRefs || [])],
    publicationPhase: Number(supplied.publicationPhase) || 1,
    pillar: supplied.pillar || group.pillar,
    archetype,
    featured: supplied.featured === true,
    index: supplied.index === true,
  };
}

const BASE_PAGES = PAGE_DEFINITIONS.map(createBasePage);

export const VIEW_DOCS_PAGES = deepFreeze(
  BASE_PAGES.map((page, index) => {
    const previous = BASE_PAGES[index - 1] || null;
    const next = BASE_PAGES[index + 1] || null;
    return {
      ...page,
      prerequisites: previous ? [previous.id] : [],
      related: [previous?.id, next?.id].filter(Boolean),
    };
  }),
);

const PAGE_LOOKUP = new Map();
for (const page of VIEW_DOCS_PAGES) {
  for (const key of [
    page.id,
    page.slug,
    page.path,
    page.routeName,
    page.docPath,
    page.view,
    page.source,
    ...(page.aliases || []),
  ]) {
    const normalized = clean(key).toLowerCase();
    if (normalized) PAGE_LOOKUP.set(normalized, page);
  }
}

export function viewDocsPage(value) {
  const key = clean(value).replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!key || key === 'view') return VIEW_DOCS_PAGES[0];
  return PAGE_LOOKUP.get(key) || PAGE_LOOKUP.get(`view/${key}`) || null;
}

export function viewDocsPagesByGroup(groupKey) {
  const key = clean(groupKey).toLowerCase();
  return VIEW_DOCS_PAGES.filter((page) => page.group === key);
}

export function viewDocsPagesByBook(bookKey) {
  const key = clean(bookKey).toLowerCase();
  return VIEW_DOCS_PAGES.filter((page) => page.book === key);
}

export function validateViewDocsCatalog() {
  const errors = [];
  const ids = new Set();
  const paths = new Set();
  const methods = new Set();
  const routes = new Set();
  const views = new Set();
  const sources = new Set();
  const aliases = new Set();
  const chapters = new Set();

  if (VIEW_DOCS_PAGES.length !== VIEW_DOCS_EXPECTED_PAGE_COUNT) {
    errors.push(`Expected ${VIEW_DOCS_EXPECTED_PAGE_COUNT} View pages, received ${VIEW_DOCS_PAGES.length}.`);
  }

  for (const [index, page] of VIEW_DOCS_PAGES.entries()) {
    const location = `VIEW_DOCS_PAGES[${index}]`;
    const chapter = index + 1;
    if (page.chapter !== chapter) errors.push(`${location} chapter must be ${chapter}.`);
    if (chapters.has(page.chapter)) errors.push(`${location} duplicates chapter ${page.chapter}.`);
    chapters.add(page.chapter);

    for (const [label, value, set] of [
      ['id', page.id, ids],
      ['path', page.path, paths],
      ['method', page.method, methods],
      ['routeName', page.routeName, routes],
      ['view', page.view, views],
      ['source', page.source, sources],
    ]) {
      const normalized = clean(value);
      if (!normalized && !(label === 'path' && page.chapter === 1)) {
        errors.push(`${location} requires ${label}.`);
      }
      if (set.has(normalized)) errors.push(`${location} duplicates ${label} '${normalized}'.`);
      set.add(normalized);
    }

    if (!GROUPS_BY_KEY.has(page.group)) errors.push(`${location} references unknown group '${page.group}'.`);
    if (!BOOKS_BY_KEY.has(page.book)) errors.push(`${location} references unknown book '${page.book}'.`);
    if (!ALLOWED_STATUSES.has(page.status)) errors.push(`${location} has invalid status '${page.status}'.`);
    if (!ALLOWED_CONTENT_STATUSES.has(page.contentStatus)) errors.push(`${location} has invalid contentStatus '${page.contentStatus}'.`);
    if (!Array.isArray(page.audience)) errors.push(`${location} audience must be an array.`);
    if (!Array.isArray(page.sourceRefs)) errors.push(`${location} sourceRefs must be an array.`);
    if (!Array.isArray(page.testRefs)) errors.push(`${location} testRefs must be an array.`);

    if (page.chapter === 1) {
      if (page.path !== '') errors.push(`${location} landing path must be empty.`);
      if (page.view !== 'docs.view.index') errors.push(`${location} landing view must be docs.view.index.`);
      if (page.source !== 'resources/views/docs/view/index.md') errors.push(`${location} landing source is invalid.`);
      if (page.docPath !== 'view') errors.push(`${location} landing docPath must be view.`);
    } else {
      const root = pathParts(page.path)[0];
      if (!ROOT_SEGMENTS.has(root)) errors.push(`${location} uses unknown root segment '${root}'.`);
      const expectedIdentity = canonicalIdentity(page.path, page.index === true);
      for (const key of ['slug','method','routeName','view','source','docPath']) {
        if (page[key] !== expectedIdentity[key]) errors.push(`${location} ${key} is not canonical.`);
      }
    }

    for (const alias of page.aliases || []) {
      const key = clean(alias).toLowerCase();
      if (!key) errors.push(`${location} contains an empty alias.`);
      if (aliases.has(key)) errors.push(`${location} duplicates alias '${alias}'.`);
      if (PAGE_LOOKUP.get(key) && PAGE_LOOKUP.get(key) !== page) errors.push(`${location} alias '${alias}' collides with another page identity.`);
      aliases.add(key);
    }
  }

  for (let chapter = 1; chapter <= VIEW_DOCS_EXPECTED_PAGE_COUNT; chapter += 1) {
    if (!chapters.has(chapter)) errors.push(`Missing canonical RawNode View chapter ${chapter}.`);
  }

  for (const group of VIEW_DOCS_GROUPS) {
    if (viewDocsPagesByGroup(group.key).length === 0) errors.push(`Documentation group '${group.key}' has no pages.`);
  }
  for (const book of VIEW_DOCS_BOOKS) {
    if (viewDocsPagesByBook(book.key).length === 0) errors.push(`Documentation book '${book.key}' has no pages.`);
  }

  if (errors.length > 0) {
    const error = new Error(`Invalid RawNode View documentation catalogue:\n- ${errors.join('\n- ')}`);
    error.code = 'VIEW_DOCS_CATALOG_INVALID';
    error.details = errors;
    throw error;
  }

  return true;
}

validateViewDocsCatalog();

export default VIEW_DOCS_PAGES;
