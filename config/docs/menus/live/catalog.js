'use strict';

// config/docs/menus/live/catalog.js

import { deepFreeze } from '../menu-utils.js';

export const LIVE_DOCS_SCHEMA_VERSION = 1;
export const LIVE_DOCS_EXPECTED_PAGE_COUNT = 150;

export const LIVE_DOCS_STATUSES = deepFreeze([
  'stable',
  'advanced',
  'compatibility',
  'operational',
  'experimental',
  'internal',
  'roadmap',
]);

export const LIVE_DOCS_CONTENT_STATUSES = deepFreeze([
  'planned',
  'draft',
  'review',
  'published',
  'deprecated',
]);

export const LIVE_DOCS_BOOKS = deepFreeze([
  {
    "key": "start-here",
    "id": "live-book-start-here",
    "label": "Book I \u2014 Start Here",
    "shortLabel": "Start Here",
    "icon": "tabler-rocket",
    "description": "Reach a successful RawNode Live component quickly and understand the platform mental model.",
    "order": 10
  },
  {
    "key": "components-lifecycle",
    "id": "live-book-components-lifecycle",
    "label": "Book II \u2014 Components, State & Lifecycle",
    "shortLabel": "Components & Lifecycle",
    "icon": "tabler-components",
    "description": "Build long-lived server components with deterministic state, rendering, and cleanup.",
    "order": 20
  },
  {
    "key": "props-actions-forms",
    "id": "live-book-props-actions-forms",
    "label": "Book III \u2014 Props, Actions, Forms & Data",
    "shortLabel": "Props, Actions & Forms",
    "icon": "tabler-forms",
    "description": "Expose safe actions, synchronize browser input, validate forms, and persist application data.",
    "order": 30
  },
  {
    "key": "component-trees",
    "id": "live-book-component-trees",
    "label": "Book IV \u2014 Component Trees & Composition",
    "shortLabel": "Component Trees",
    "icon": "tabler-hierarchy-3",
    "description": "Compose nested keyed components with typed props and preserved child-local state.",
    "order": 40
  },
  {
    "key": "views-rendering",
    "id": "live-book-views-rendering",
    "label": "Book V \u2014 Views & Rendering",
    "shortLabel": "Views & Rendering",
    "icon": "tabler-template",
    "description": "Render Live components through RNV, Markdown, docs views, layouts, and page modules.",
    "order": 50
  },
  {
    "key": "browser-control-plane",
    "id": "live-book-browser-control-plane",
    "label": "Book VI \u2014 Browser Control Plane",
    "shortLabel": "Browser Control Plane",
    "icon": "tabler-browser-check",
    "description": "Understand browser ownership, patching, batching, streams, optimistic state, and diagnostics.",
    "order": 60
  },
  {
    "key": "reactive-integration",
    "id": "live-book-reactive-integration",
    "label": "Book VII \u2014 RawNode Reactive Integration",
    "shortLabel": "Reactive Integration",
    "icon": "tabler-activity",
    "description": "Combine server authority with local signals, effects, stores, and high-frequency browser interaction.",
    "order": 70
  },
  {
    "key": "full-page-sdspa",
    "id": "live-book-full-page-sdspa",
    "label": "Book VIII \u2014 Full-Page Live & SDSPA",
    "shortLabel": "Full-Page Live & SDSPA",
    "icon": "tabler-app-window",
    "description": "Build server-rendered Live pages with deterministic SDSPA navigation and page lifecycles.",
    "order": 80
  },
  {
    "key": "protocol-delivery",
    "id": "live-book-protocol-delivery",
    "label": "Book IX \u2014 Transport, Protocol & Delivery",
    "shortLabel": "Protocol & Delivery",
    "icon": "tabler-route-2",
    "description": "Understand version negotiation, acknowledgements, operation identity, scheduling, and recovery.",
    "order": 90
  },
  {
    "key": "state-realtime-cluster",
    "id": "live-book-state-realtime-cluster",
    "label": "Book X \u2014 State, Rooms, Realtime & Clustering",
    "shortLabel": "State & Clustering",
    "icon": "tabler-network",
    "description": "Persist and distribute component state through rooms, Redis, presence, and multi-node coordination.",
    "order": 100
  },
  {
    "key": "security-enterprise",
    "id": "live-book-security-enterprise",
    "label": "Book XI \u2014 Security & Enterprise Integration",
    "shortLabel": "Security & Enterprise",
    "icon": "tabler-shield-lock",
    "description": "Secure Live applications with signed state, bounded input, Auth, Access, Session, and tenancy.",
    "order": 110
  },
  {
    "key": "live-studio",
    "id": "live-book-live-studio",
    "label": "Book XII \u2014 Live Studio & Developer Tooling",
    "shortLabel": "Live Studio",
    "icon": "tabler-tools",
    "description": "Discover, validate, preview, test, diagnose, optimize, and govern Live applications.",
    "order": 120
  },
  {
    "key": "production-operations",
    "id": "live-book-production-operations",
    "label": "Book XIII \u2014 Production Operations",
    "shortLabel": "Production Operations",
    "icon": "tabler-building-factory-2",
    "description": "Configure, observe, deploy, diagnose, recover, and certify RawNode Live in production.",
    "order": 130
  },
  {
    "key": "tutorials-cookbook",
    "id": "live-book-tutorials-cookbook",
    "label": "Book XIV \u2014 Tutorials & Cookbook",
    "shortLabel": "Tutorials & Cookbook",
    "icon": "tabler-school",
    "description": "Build complete applications progressively from Counter through clustered enterprise systems.",
    "order": 140
  },
  {
    "key": "reference-internals",
    "id": "live-book-reference-internals",
    "label": "Book XV \u2014 Reference & Internals",
    "shortLabel": "Reference & Internals",
    "icon": "tabler-braces",
    "description": "Browse exact public contracts and study compatibility, architecture, and extension boundaries.",
    "order": 150
  }
]);

export const LIVE_DOCS_GROUPS = deepFreeze([
  {
    "key": "getting-started",
    "book": "start-here",
    "id": "live-group-getting-started",
    "label": "Start Here",
    "icon": "tabler-rocket",
    "description": "Understand RawNode Live and its runtime ownership before building the first component.",
    "order": 10,
    "root": "start",
    "status": "stable",
    "pillar": "build-applications",
    "archetype": "concept",
    "audience": [
      "application",
      "backend"
    ],
    "sourceRefs": [
      "src/live/src/index.js",
      "src/live/src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "keywords": [
      "overview",
      "server authority",
      "ownership",
      "installation"
    ],
    "publicationPhase": 1
  },
  {
    "key": "first-application",
    "book": "start-here",
    "id": "live-group-first-application",
    "label": "First Live Application",
    "icon": "tabler-bolt",
    "description": "Create, route, render, run, and verify the first server-authoritative Live component.",
    "order": 20,
    "root": "first-application",
    "status": "stable",
    "pillar": "build-applications",
    "archetype": "tutorial",
    "audience": [
      "application"
    ],
    "sourceRefs": [
      "src/live/src/components/LiveComponent.js",
      "src/live/src/server/LiveRuntime.js",
      "src/live/src/pages/LivePageRenderer.js",
      "resources/assets/js/live.js"
    ],
    "keywords": [
      "counter",
      "route",
      "rnv",
      "quick start"
    ],
    "publicationPhase": 1
  },
  {
    "key": "component-foundations",
    "book": "components-lifecycle",
    "id": "live-group-component-foundations",
    "label": "Component Foundations",
    "icon": "tabler-components",
    "description": "Define component identity, state boundaries, mounting, and rendering contracts.",
    "order": 30,
    "root": "components",
    "status": "stable",
    "pillar": "build-applications",
    "archetype": "guide",
    "audience": [
      "application",
      "backend"
    ],
    "sourceRefs": [
      "src/live/src/components/LiveComponent.js",
      "src/live/src/components/ComponentRegistry.js",
      "src/live/src/server/LiveRuntime.js"
    ],
    "keywords": [
      "component",
      "identity",
      "state",
      "mount",
      "render"
    ],
    "publicationPhase": 1
  },
  {
    "key": "lifecycle",
    "book": "components-lifecycle",
    "id": "live-group-lifecycle",
    "label": "Lifecycle & Cleanup",
    "icon": "tabler-recycle",
    "description": "Restore, render, dehydrate, unmount, and dispose components deterministically.",
    "order": 40,
    "root": "lifecycle",
    "status": "advanced",
    "pillar": "build-applications",
    "archetype": "guide",
    "audience": [
      "application",
      "backend",
      "extension"
    ],
    "sourceRefs": [
      "src/live/src/components/LiveComponent.js",
      "src/live/src/components/LiveComponentTreeRegistry.js",
      "src/live/src/server/LiveRuntime.js"
    ],
    "keywords": [
      "lifecycle",
      "hydrate",
      "dehydrate",
      "cleanup",
      "dispose"
    ],
    "publicationPhase": 1
  },
  {
    "key": "actions-binding",
    "book": "props-actions-forms",
    "id": "live-group-actions-binding",
    "label": "Actions & Browser Binding",
    "icon": "tabler-player-play",
    "description": "Expose explicit actions, enforce policy, synchronize state, and manage delivery feedback.",
    "order": 50,
    "root": "actions",
    "status": "stable",
    "pillar": "build-applications",
    "archetype": "guide",
    "audience": [
      "application",
      "backend",
      "security"
    ],
    "sourceRefs": [
      "src/live/src/components/ActionPolicy.js",
      "src/live/src/server/LiveRuntime.js",
      "src/live/src/server/LiveProtocolRouter.js",
      "resources/assets/js/live.js"
    ],
    "keywords": [
      "actions",
      "middleware",
      "validation",
      "acknowledgements",
      "binding"
    ],
    "publicationPhase": 2
  },
  {
    "key": "forms-data",
    "book": "props-actions-forms",
    "id": "live-group-forms-data",
    "label": "Forms & Application Data",
    "icon": "tabler-forms",
    "description": "Build validated forms and bind data safely to Validator, RawMongo, and upload tasks.",
    "order": 60,
    "root": "forms",
    "status": "stable",
    "pillar": "build-applications",
    "archetype": "guide",
    "audience": [
      "application",
      "backend",
      "security"
    ],
    "sourceRefs": [
      "src/live/src/components/LiveForm.js",
      "src/live/src/components/LiveComponent.js",
      "resources/assets/js/live/forms/LiveFormController.js",
      "src/foundation/providers/ValidatorServiceProvider.js"
    ],
    "keywords": [
      "forms",
      "model binding",
      "validation",
      "rawmongo",
      "uploads"
    ],
    "publicationPhase": 2
  },
  {
    "key": "tree-foundations",
    "book": "component-trees",
    "id": "live-group-tree-foundations",
    "label": "Tree Foundations",
    "icon": "tabler-hierarchy-3",
    "description": "Create nested keyed component trees with typed, validated parent-to-child props.",
    "order": 70,
    "root": "trees",
    "status": "advanced",
    "pillar": "build-applications",
    "archetype": "guide",
    "audience": [
      "application",
      "backend"
    ],
    "sourceRefs": [
      "src/live/src/components/LiveComponentTreeRegistry.js",
      "src/live/src/components/LiveProps.js",
      "src/live/src/server/LiveRuntime.js"
    ],
    "keywords": [
      "nested components",
      "keys",
      "props",
      "tree"
    ],
    "publicationPhase": 2
  },
  {
    "key": "tree-composition",
    "book": "component-trees",
    "id": "live-group-tree-composition",
    "label": "Tree Composition & Communication",
    "icon": "tabler-topology-star-3",
    "description": "Preserve child state, target child actions, reconcile props, and dispose descendants safely.",
    "order": 80,
    "root": "composition",
    "status": "advanced",
    "pillar": "build-applications",
    "archetype": "guide",
    "audience": [
      "application",
      "backend",
      "extension"
    ],
    "sourceRefs": [
      "src/live/src/components/LiveComponentTreeRegistry.js",
      "src/live/src/components/LiveProps.js",
      "src/live/src/components/LiveComponent.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js"
    ],
    "keywords": [
      "parent child",
      "propsUpdated",
      "child actions",
      "disposal",
      "communication"
    ],
    "publicationPhase": 2
  },
  {
    "key": "view-foundations",
    "book": "views-rendering",
    "id": "live-group-view-foundations",
    "label": "Live View Foundations",
    "icon": "tabler-template",
    "description": "Render Live components through RNV, renderInner overrides, layouts, and unified descriptors.",
    "order": 90,
    "root": "views",
    "status": "stable",
    "pillar": "browser-page-platform",
    "archetype": "guide",
    "audience": [
      "application",
      "documentation"
    ],
    "sourceRefs": [
      "src/live/src/views/LiveViewRenderer.js",
      "src/live/src/views/LiveViewDescriptor.js",
      "src/live/src/views/adapters/RnvLiveViewAdapter.js",
      "src/live/src/components/LiveComponent.js"
    ],
    "keywords": [
      "rnv",
      "renderInner",
      "layouts",
      "descriptors"
    ],
    "publicationPhase": 3
  },
  {
    "key": "markdown-rendering",
    "book": "views-rendering",
    "id": "live-group-markdown-rendering",
    "label": "Markdown & Docs Rendering",
    "icon": "tabler-markdown",
    "description": "Delegate Markdown and docs rendering to RawNode View while preserving Live interaction.",
    "order": 100,
    "root": "markdown",
    "status": "advanced",
    "pillar": "browser-page-platform",
    "archetype": "guide",
    "audience": [
      "application",
      "documentation",
      "security"
    ],
    "sourceRefs": [
      "src/live/src/views/adapters/MarkdownLiveViewAdapter.js",
      "src/live/src/views/adapters/DocsLiveViewAdapter.js",
      "src/view/markdown/index.js",
      "src/live/src/pages/LivePageRenderer.js"
    ],
    "keywords": [
      "markdown",
      "docs",
      "trust",
      "page modules",
      "caching"
    ],
    "publicationPhase": 3
  },
  {
    "key": "browser-runtime",
    "book": "browser-control-plane",
    "id": "live-group-browser-runtime",
    "label": "Browser Runtime Foundations",
    "icon": "tabler-browser-check",
    "description": "Boot, discover, identify, diagnose, and coordinate browser-side Live components.",
    "order": 110,
    "root": "browser",
    "status": "advanced",
    "pillar": "browser-page-platform",
    "archetype": "guide",
    "audience": [
      "frontend",
      "application"
    ],
    "sourceRefs": [
      "resources/assets/js/live.js",
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/runtime/LiveComponentScope.js",
      "resources/assets/js/live/diagnostics/LiveBrowserDiagnostics.js"
    ],
    "keywords": [
      "browser runtime",
      "boot",
      "discovery",
      "ownership"
    ],
    "publicationPhase": 3
  },
  {
    "key": "browser-advanced",
    "book": "browser-control-plane",
    "id": "live-group-browser-advanced",
    "label": "Advanced Browser Control Plane",
    "icon": "tabler-binary-tree-2",
    "description": "Patch keyed DOM, preserve input state, batch requests, stream collections, and coordinate offline work.",
    "order": 120,
    "root": "browser-advanced",
    "status": "advanced",
    "pillar": "browser-page-platform",
    "archetype": "guide",
    "audience": [
      "frontend",
      "application",
      "platform"
    ],
    "sourceRefs": [
      "resources/assets/js/live/patches/LivePatchPipeline.js",
      "resources/assets/js/live/patches/LiveMorphAdapter.js",
      "resources/assets/js/live/batching/LiveRequestBundler.js",
      "resources/assets/js/live/streams/LiveStreamController.js",
      "resources/assets/js/live/offline/LiveOfflineCoordinator.js"
    ],
    "keywords": [
      "dom patching",
      "batching",
      "streams",
      "optimistic",
      "offline"
    ],
    "publicationPhase": 3
  },
  {
    "key": "reactive-foundations",
    "book": "reactive-integration",
    "id": "live-group-reactive-foundations",
    "label": "Reactive Foundations",
    "icon": "tabler-activity",
    "description": "Use RawNode Reactive for local-only state, derived values, effects, and hybrid regions.",
    "order": 130,
    "root": "reactive",
    "status": "advanced",
    "pillar": "browser-page-platform",
    "archetype": "integration",
    "audience": [
      "frontend",
      "application"
    ],
    "sourceRefs": [
      "resources/assets/js/live/reactive/LiveReactiveAdapter.js",
      "resources/assets/js/reactive/libs/reactivity.js",
      "resources/assets/js/reactive/libs/directives.js"
    ],
    "keywords": [
      "reactive",
      "signals",
      "effects",
      "hybrid"
    ],
    "publicationPhase": 3
  },
  {
    "key": "reactive-patterns",
    "book": "reactive-integration",
    "id": "live-group-reactive-patterns",
    "label": "Reactive Application Patterns",
    "icon": "tabler-components",
    "description": "Apply stores, caches, optimistic presentation, animation, dragging, and offline local state correctly.",
    "order": 140,
    "root": "reactive-patterns",
    "status": "advanced",
    "pillar": "browser-page-platform",
    "archetype": "integration",
    "audience": [
      "frontend",
      "application"
    ],
    "sourceRefs": [
      "resources/assets/js/reactive/libs/cache-observer.js",
      "resources/assets/js/reactive/libs/dom.js",
      "resources/assets/js/reactive/libs/domx.js",
      "resources/assets/js/live/reactive/LiveReactiveAdapter.js"
    ],
    "keywords": [
      "stores",
      "cache",
      "dragging",
      "animation",
      "offline"
    ],
    "publicationPhase": 3
  },
  {
    "key": "full-page-live",
    "book": "full-page-sdspa",
    "id": "live-group-full-page-live",
    "label": "Full-Page Live",
    "icon": "tabler-layout-dashboard",
    "description": "Render complete Live pages through Router.live, LivePageRenderer, layouts, and progressive enhancement.",
    "order": 150,
    "root": "pages",
    "status": "advanced",
    "pillar": "browser-page-platform",
    "archetype": "guide",
    "audience": [
      "application",
      "frontend"
    ],
    "sourceRefs": [
      "src/live/src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/live/src/server/LiveRuntime.js"
    ],
    "keywords": [
      "full page",
      "router live",
      "ssr",
      "progressive enhancement"
    ],
    "publicationPhase": 3
  },
  {
    "key": "sdspa-integration",
    "book": "full-page-sdspa",
    "id": "live-group-sdspa-integration",
    "label": "SDSPA Integration",
    "icon": "tabler-app-window",
    "description": "Coordinate document-level HTTP navigation, assets, history, focus, and Live discovery through SDSPA.",
    "order": 160,
    "root": "sdspa",
    "status": "advanced",
    "pillar": "browser-page-platform",
    "archetype": "integration",
    "audience": [
      "frontend",
      "application",
      "platform"
    ],
    "sourceRefs": [
      "resources/assets/js/rawnode-sdspa.js",
      "src/foundation/providers/SdspaServiceProvider.js",
      "config/sdspa.js",
      "resources/assets/js/rawnode-live-page.js"
    ],
    "keywords": [
      "sdspa",
      "page modules",
      "assets",
      "history",
      "focus"
    ],
    "publicationPhase": 3
  },
  {
    "key": "protocol-foundations",
    "book": "protocol-delivery",
    "id": "live-group-protocol-foundations",
    "label": "Protocol Foundations",
    "icon": "tabler-route-2",
    "description": "Understand negotiation, versions, compatibility packets, actions, and acknowledgements.",
    "order": 170,
    "root": "protocol",
    "status": "advanced",
    "pillar": "realtime-distributed-runtime",
    "archetype": "reference",
    "audience": [
      "backend",
      "platform"
    ],
    "sourceRefs": [
      "src/live/src/protocol/LiveProtocol.js",
      "src/live/src/server/LiveProtocolRouter.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js"
    ],
    "keywords": [
      "protocol",
      "negotiation",
      "packets",
      "acknowledgements"
    ],
    "publicationPhase": 4
  },
  {
    "key": "delivery-runtime",
    "book": "protocol-delivery",
    "id": "live-group-delivery-runtime",
    "label": "Delivery, Scheduling & Recovery",
    "icon": "tabler-timeline-event",
    "description": "Track operation identity, idempotency, scheduling, cancellation, outcome uncertainty, and resume.",
    "order": 180,
    "root": "delivery",
    "status": "advanced",
    "pillar": "realtime-distributed-runtime",
    "archetype": "guide",
    "audience": [
      "backend",
      "platform",
      "operator"
    ],
    "sourceRefs": [
      "src/live/src/vnext/delivery/LiveOperationLedger.js",
      "src/live/src/vnext/delivery/LiveActionScheduler.js",
      "src/live/src/vnext/resume/LiveResumeRegistry.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "keywords": [
      "delivery states",
      "idempotency",
      "scheduler",
      "resume"
    ],
    "publicationPhase": 4
  },
  {
    "key": "state-realtime",
    "book": "state-realtime-cluster",
    "id": "live-group-state-realtime",
    "label": "State, Rooms & Realtime",
    "icon": "tabler-database-broadcast",
    "description": "Own component state across memory, Redis, persistence scopes, rooms, signals, broadcasts, and presence.",
    "order": 190,
    "root": "state",
    "status": "advanced",
    "pillar": "realtime-distributed-runtime",
    "archetype": "guide",
    "audience": [
      "backend",
      "platform",
      "operator"
    ],
    "sourceRefs": [
      "src/live/src/server/LiveStateStore.js",
      "src/live/src/server/LiveRoomPolicy.js",
      "src/live/src/server/LiveRuntime.js"
    ],
    "keywords": [
      "state",
      "redis",
      "rooms",
      "broadcasts",
      "presence"
    ],
    "publicationPhase": 4
  },
  {
    "key": "clustering",
    "book": "state-realtime-cluster",
    "id": "live-group-clustering",
    "label": "Clustering & Multi-Node Operation",
    "icon": "tabler-network",
    "description": "Distribute Live activity while documenting ordering, fencing, durability, degradation, and capacity honestly.",
    "order": 200,
    "root": "cluster",
    "status": "experimental",
    "pillar": "realtime-distributed-runtime",
    "archetype": "operations",
    "audience": [
      "platform",
      "operator",
      "enterprise"
    ],
    "sourceRefs": [
      "src/live/src/server/LiveCluster.js",
      "src/foundation/providers/WebSocketServiceProvider.js",
      "src/redis/client.js"
    ],
    "keywords": [
      "cluster",
      "multi-node",
      "fencing",
      "durability",
      "capacity"
    ],
    "publicationPhase": 4
  },
  {
    "key": "security-foundations",
    "book": "security-enterprise",
    "id": "live-group-security-foundations",
    "label": "Security Foundations",
    "icon": "tabler-shield-lock",
    "description": "Protect snapshots, component identity, actions, synchronization, rooms, props, and secrets.",
    "order": 210,
    "root": "security",
    "status": "stable",
    "pillar": "studio-operations-reference",
    "archetype": "guide",
    "audience": [
      "security",
      "application",
      "backend"
    ],
    "sourceRefs": [
      "src/live/src/security/checksum.js",
      "src/live/src/security/payload.js",
      "src/live/src/components/LiveProps.js",
      "src/live/src/components/ActionPolicy.js",
      "config/live.js"
    ],
    "keywords": [
      "security",
      "snapshots",
      "payload limits",
      "secrets"
    ],
    "publicationPhase": 5
  },
  {
    "key": "enterprise-integration",
    "book": "security-enterprise",
    "id": "live-group-enterprise-integration",
    "label": "Enterprise Integration",
    "icon": "tabler-building-bank",
    "description": "Integrate Auth, Access, Session, tenancy, rate limiting, CSP, uploads, audit, and failure policy.",
    "order": 220,
    "root": "enterprise",
    "status": "advanced",
    "pillar": "studio-operations-reference",
    "archetype": "integration",
    "audience": [
      "security",
      "enterprise",
      "platform"
    ],
    "sourceRefs": [
      "src/foundation/providers/LiveServiceProvider.js",
      "src/foundation/providers/ValidatorServiceProvider.js",
      "src/foundation/providers/EventServiceProvider.js",
      "config/auth.js"
    ],
    "keywords": [
      "auth",
      "access",
      "session",
      "tenancy",
      "csp"
    ],
    "publicationPhase": 5
  },
  {
    "key": "studio-authoring",
    "book": "live-studio",
    "id": "live-group-studio-authoring",
    "label": "Live Studio Authoring",
    "icon": "tabler-tools",
    "description": "Define, discover, validate, and compile Live components, forms, pages, layouts, and applications.",
    "order": 230,
    "root": "studio",
    "status": "operational",
    "pillar": "studio-operations-reference",
    "archetype": "operations",
    "audience": [
      "studio",
      "qa",
      "platform"
    ],
    "sourceRefs": [
      "src/live/src/studio/LiveStudioManager.js",
      "src/live/src/studio/registry/LiveDefinitionRegistry.js",
      "src/live/src/studio/validation/LiveComponentValidator.js",
      "src/live/src/studio/compiler/LiveComponentCompiler.js"
    ],
    "keywords": [
      "studio",
      "definitions",
      "discovery",
      "validation"
    ],
    "publicationPhase": 6
  },
  {
    "key": "studio-governance",
    "book": "live-studio",
    "id": "live-group-studio-governance",
    "label": "Live Studio Governance",
    "icon": "tabler-shield-check",
    "description": "Use linting, stories, previews, scenarios, snapshots, manifests, diagnostics, metrics, and CI policy.",
    "order": 240,
    "root": "studio-governance",
    "status": "operational",
    "pillar": "studio-operations-reference",
    "archetype": "operations",
    "audience": [
      "studio",
      "qa",
      "operator",
      "platform"
    ],
    "sourceRefs": [
      "src/live/src/studio/analysis/LiveOwnershipAnalyzer.js",
      "src/live/src/studio/testing/LiveScenarioRunner.js",
      "src/live/src/studio/manifest/LiveManifestManager.js",
      "src/live/src/studio/diagnostics/LiveDeliveryDiagnostics.js"
    ],
    "keywords": [
      "lint",
      "stories",
      "snapshots",
      "manifest",
      "ci"
    ],
    "publicationPhase": 6
  },
  {
    "key": "operations-foundations",
    "book": "production-operations",
    "id": "live-group-operations-foundations",
    "label": "Operations Foundations",
    "icon": "tabler-building-factory-2",
    "description": "Configure profiles, secrets, assets, health, metrics, logging, tracing, and internal routes.",
    "order": 250,
    "root": "operations",
    "status": "operational",
    "pillar": "studio-operations-reference",
    "archetype": "operations",
    "audience": [
      "operator",
      "platform",
      "security"
    ],
    "sourceRefs": [
      "config/live.js",
      "src/live/src/LiveServiceProvider.js",
      "src/live/src/server/LiveMetrics.js",
      "src/live/src/console/LiveDoctorCommand.js",
      "src/console/commands/LivePublishAssetsCommand.js"
    ],
    "keywords": [
      "operations",
      "configuration",
      "health",
      "metrics",
      "assets"
    ],
    "publicationPhase": 5
  },
  {
    "key": "reliability-deployment",
    "book": "production-operations",
    "id": "live-group-reliability-deployment",
    "label": "Reliability, Deployment & Certification",
    "icon": "tabler-lifebuoy",
    "description": "Drain, recover, diagnose, benchmark, soak, certify, deploy, and roll back RawNode Live safely.",
    "order": 260,
    "root": "reliability",
    "status": "operational",
    "pillar": "studio-operations-reference",
    "archetype": "operations",
    "audience": [
      "operator",
      "platform",
      "enterprise"
    ],
    "sourceRefs": [
      "src/live/src/server/LiveCluster.js",
      "src/live/src/server/LiveRuntime.js",
      "resources/assets/js/live/diagnostics/LiveBrowserDiagnostics.js"
    ],
    "keywords": [
      "shutdown",
      "failure",
      "incident",
      "performance",
      "rollback"
    ],
    "publicationPhase": 5
  },
  {
    "key": "essential-tutorials",
    "book": "tutorials-cookbook",
    "id": "live-group-essential-tutorials",
    "label": "Essential Tutorials",
    "icon": "tabler-school",
    "description": "Build Counter, Todo, Contact, Registration, and Search applications as one progressive learning path.",
    "order": 270,
    "root": "tutorials",
    "status": "stable",
    "pillar": "studio-operations-reference",
    "archetype": "tutorial",
    "audience": [
      "application",
      "beginner"
    ],
    "sourceRefs": [
      "examples/components/Counter.js",
      "tests/live/runtime.test.js"
    ],
    "keywords": [
      "counter",
      "todo",
      "contact",
      "registration",
      "search"
    ],
    "publicationPhase": 6
  },
  {
    "key": "enterprise-tutorials",
    "book": "tutorials-cookbook",
    "id": "live-group-enterprise-tutorials",
    "label": "Advanced & Enterprise Tutorials",
    "icon": "tabler-building-skyscraper",
    "description": "Build nested dashboards, streams, notifications, chat, hybrid applications, offline editors, and clusters.",
    "order": 280,
    "root": "tutorials-enterprise",
    "status": "advanced",
    "pillar": "studio-operations-reference",
    "archetype": "tutorial",
    "audience": [
      "application",
      "enterprise",
      "platform"
    ],
    "sourceRefs": [
      "src/live/src/components/LiveComponentTreeRegistry.js",
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "src/live/src/server/LiveCluster.js"
    ],
    "keywords": [
      "nested dashboard",
      "streams",
      "chat",
      "kanban",
      "cluster"
    ],
    "publicationPhase": 6
  },
  {
    "key": "reference",
    "book": "reference-internals",
    "id": "live-group-reference",
    "label": "Public Reference",
    "icon": "tabler-braces",
    "description": "Index exact server, browser, package, lifecycle, directive, view, prop, and action contracts.",
    "order": 290,
    "root": "reference",
    "status": "stable",
    "pillar": "studio-operations-reference",
    "archetype": "reference",
    "audience": [
      "application",
      "extension",
      "platform"
    ],
    "sourceRefs": [
      "src/live/src/index.js",
      "resources/assets/js/live/browser/index.js",
      "package.json",
      "types/live/index.d.ts"
    ],
    "keywords": [
      "api",
      "exports",
      "bindings",
      "lifecycle",
      "directives"
    ],
    "publicationPhase": 6
  },
  {
    "key": "internals",
    "book": "reference-internals",
    "id": "live-group-internals",
    "label": "Internals & Contributor Architecture",
    "icon": "tabler-code-dots",
    "description": "Document configuration, protocol, errors, metrics, compatibility, deprecations, and extension architecture.",
    "order": 300,
    "root": "internals",
    "status": "internal",
    "pillar": "studio-operations-reference",
    "archetype": "internal",
    "audience": [
      "contributor",
      "extension",
      "platform"
    ],
    "sourceRefs": [
      "src/live/src/server/LiveRuntime.js",
      "src/live/src/server/LiveProtocolRouter.js",
      "src/live/src/protocol/LiveProtocol.js",
      "resources/assets/js/live.js"
    ],
    "keywords": [
      "internals",
      "errors",
      "metrics",
      "compatibility",
      "extensions"
    ],
    "publicationPhase": 6
  }
]);

const PAGE_DEFINITIONS = [
  [
    1,
    "getting-started",
    "",
    "RawNode Live Overview",
    {
      "index": true,
      "featured": true,
      "badge": "Start",
      "badgeTone": "success",
      "label": "Overview",
      "coverage": [
        "RawNode Live overview",
        "platform positioning",
        "documentation map"
      ]
    }
  ],
  [
    2,
    "getting-started",
    "start/server-authoritative-model",
    "The Server-Authoritative Mental Model",
    {
      "label": "Server-Authoritative Model",
      "coverage": [
        "server-authoritative mental model",
        "state ownership",
        "trusted execution"
      ]
    }
  ],
  [
    3,
    "getting-started",
    "start/runtime-ownership",
    "Runtime Ownership",
    {
      "label": "Runtime Ownership",
      "coverage": [
        "Live ownership",
        "View ownership",
        "Reactive ownership",
        "SDSPA ownership",
        "RawSocketClient ownership"
      ]
    }
  ],
  [
    4,
    "getting-started",
    "start/requirements-service-providers",
    "Requirements and Service Providers",
    {
      "label": "Requirements & Providers",
      "coverage": [
        "runtime requirements",
        "LiveServiceProvider",
        "ViewServiceProvider",
        "WebSocket provider",
        "SDSPA provider"
      ]
    }
  ],
  [
    5,
    "getting-started",
    "start/installation-assets",
    "Installation and Browser Asset Publication",
    {
      "label": "Installation & Assets",
      "coverage": [
        "installation",
        "configuration",
        "live:publish-assets",
        "import maps"
      ]
    }
  ],
  [
    6,
    "first-application",
    "first-application",
    "Your First Counter",
    {
      "index": true,
      "featured": true,
      "badge": "Tutorial",
      "badgeTone": "success",
      "label": "Your First Counter",
      "coverage": [
        "Counter component",
        "first successful interaction"
      ]
    }
  ],
  [
    7,
    "first-application",
    "first-application/route",
    "Create a Live Route",
    {
      "label": "Create a Live Route",
      "coverage": [
        "Router.live",
        "route options",
        "room",
        "props"
      ]
    }
  ],
  [
    8,
    "first-application",
    "first-application/rnv-view",
    "Create an RNV View",
    {
      "label": "Create an RNV View",
      "coverage": [
        "RNV view",
        "Live directives",
        "component root"
      ]
    }
  ],
  [
    9,
    "first-application",
    "first-application/run-and-verify",
    "Run and Verify the Component",
    {
      "label": "Run & Verify",
      "coverage": [
        "node raw serve",
        "direct load",
        "browser verification",
        "diagnostics"
      ]
    }
  ],
  [
    10,
    "first-application",
    "first-application/interaction-flow-conventions",
    "What Happens When You Click",
    {
      "label": "Interaction Flow & Conventions",
      "coverage": [
        "click execution flow",
        "project conventions",
        "development diagnostics",
        "next steps"
      ]
    }
  ],
  [
    11,
    "component-foundations",
    "components",
    "LiveComponent",
    {
      "index": true,
      "featured": true,
      "label": "LiveComponent",
      "coverage": [
        "LiveComponent contract",
        "constructor",
        "app context"
      ]
    }
  ],
  [
    12,
    "component-foundations",
    "components/identity-keys",
    "Component Identity and Keys",
    {
      "label": "Identity & Keys",
      "coverage": [
        "component identity",
        "stable keys",
        "component IDs"
      ]
    }
  ],
  [
    13,
    "component-foundations",
    "components/state-boundaries",
    "Public State and Protected State",
    {
      "label": "State Boundaries",
      "coverage": [
        "initial state",
        "public state",
        "protected state",
        "browser-visible state"
      ]
    }
  ],
  [
    14,
    "component-foundations",
    "components/mount-boot",
    "Mounting and Boot",
    {
      "label": "Mounting & Boot",
      "coverage": [
        "mount",
        "boot",
        "initial props",
        "initialization"
      ]
    }
  ],
  [
    15,
    "component-foundations",
    "components/rendering",
    "Rendering Components",
    {
      "label": "Rendering",
      "coverage": [
        "renderInner",
        "RNV-backed rendering",
        "render context",
        "state authority"
      ]
    }
  ],
  [
    16,
    "lifecycle",
    "lifecycle",
    "Lifecycle Overview",
    {
      "index": true,
      "label": "Lifecycle Overview",
      "coverage": [
        "component lifecycle",
        "hook ordering"
      ]
    }
  ],
  [
    17,
    "lifecycle",
    "lifecycle/hydration-restoration",
    "Hydration and State Restoration",
    {
      "label": "Hydration & Restoration",
      "coverage": [
        "hydrate",
        "hydrated",
        "signed snapshot restoration"
      ]
    }
  ],
  [
    18,
    "lifecycle",
    "lifecycle/dehydration-snapshots",
    "Dehydration and Snapshots",
    {
      "label": "Dehydration & Snapshots",
      "coverage": [
        "dehydrate",
        "dehydrateHook",
        "snapshot projection"
      ]
    }
  ],
  [
    19,
    "lifecycle",
    "lifecycle/hooks",
    "Props and Render Lifecycle Hooks",
    {
      "label": "Lifecycle Hooks",
      "coverage": [
        "propsUpdating",
        "propsUpdated",
        "beforeRender",
        "rendering",
        "rendered"
      ]
    }
  ],
  [
    20,
    "lifecycle",
    "lifecycle/action-render-unmount-cleanup-errors-testing",
    "Action, Teardown, Error, and Test Lifecycle",
    {
      "label": "Action & Teardown Lifecycle",
      "coverage": [
        "beforeAction",
        "afterAction",
        "unmount",
        "onDispose",
        "dispose",
        "destroy",
        "exception behavior",
        "component isolation tests"
      ]
    }
  ],
  [
    21,
    "actions-binding",
    "actions",
    "Explicit Actions",
    {
      "index": true,
      "featured": true,
      "label": "Explicit Actions",
      "coverage": [
        "explicitActions",
        "network action allowlist"
      ]
    }
  ],
  [
    22,
    "actions-binding",
    "actions/definitions-validation",
    "Action Definitions and Parameter Validation",
    {
      "label": "Definitions & Validation",
      "coverage": [
        "action definitions",
        "parameter validation",
        "return values"
      ]
    }
  ],
  [
    23,
    "actions-binding",
    "actions/middleware-authorization",
    "Action Middleware and Authorization Boundaries",
    {
      "label": "Middleware & Authorization",
      "coverage": [
        "action middleware",
        "authorization",
        "policy bridge"
      ]
    }
  ],
  [
    24,
    "actions-binding",
    "actions/acknowledgements-loading",
    "Acknowledgements and Loading State",
    {
      "label": "Acknowledgements & Loading",
      "coverage": [
        "queued ack",
        "accepted ack",
        "loading ownership",
        "disabled controls"
      ]
    }
  ],
  [
    25,
    "actions-binding",
    "actions/cancellation-timeouts",
    "Cancellation, Timeouts, and Status",
    {
      "label": "Cancellation & Timeouts",
      "coverage": [
        "cancellation",
        "deadlines",
        "timeouts",
        "action status"
      ]
    }
  ],
  [
    26,
    "forms-data",
    "forms",
    "Browser Synchronization and Model Binding",
    {
      "index": true,
      "featured": true,
      "label": "Binding Overview",
      "coverage": [
        "browser-to-server synchronization",
        "model binding"
      ]
    }
  ],
  [
    27,
    "forms-data",
    "forms/synchronization-allowlists-model-binding",
    "Sync Allowlists and Bounded Model Updates",
    {
      "label": "Sync Allowlists",
      "coverage": [
        "syncAllow",
        "field limits",
        "nested model paths"
      ]
    }
  ],
  [
    28,
    "forms-data",
    "forms/live-form-rules-errors-dirty",
    "LiveForm Rules, Errors, Dirty, and Touched State",
    {
      "label": "LiveForm & Errors",
      "coverage": [
        "LiveForm",
        "rules",
        "error bags",
        "dirty state",
        "touched state"
      ]
    }
  ],
  [
    29,
    "forms-data",
    "forms/submission-validator-registration",
    "Form Submission, Validator, and Registration",
    {
      "label": "Submission & Registration",
      "coverage": [
        "form submission",
        "RawNode Validator",
        "registration tutorial"
      ]
    }
  ],
  [
    30,
    "forms-data",
    "forms/rawmongo-transactions-pagination-uploads-security",
    "RawMongo, Transactions, Collections, Files, and Form Security",
    {
      "label": "Data & Form Security",
      "coverage": [
        "RawMongo model binding",
        "transactions",
        "failure recovery",
        "pagination",
        "bounded collections",
        "files",
        "upload tasks",
        "production form security"
      ]
    }
  ],
  [
    31,
    "tree-foundations",
    "trees",
    "Nested Components",
    {
      "index": true,
      "featured": true,
      "label": "Nested Components",
      "coverage": [
        "root child grandchild trees",
        "nested rendering"
      ]
    }
  ],
  [
    32,
    "tree-foundations",
    "trees/parent-child-identity",
    "Parent and Child Identity",
    {
      "label": "Parent & Child Identity",
      "coverage": [
        "tree identity",
        "parent ID",
        "child ID"
      ]
    }
  ],
  [
    33,
    "tree-foundations",
    "trees/stable-keys",
    "Stable Child Keys",
    {
      "label": "Stable Keys",
      "coverage": [
        "stable repeated-child keys",
        "identity preservation"
      ]
    }
  ],
  [
    34,
    "tree-foundations",
    "trees/typed-props",
    "Typed Props",
    {
      "label": "Typed Props",
      "coverage": [
        "prop types",
        "prop definitions",
        "one-way props"
      ]
    }
  ],
  [
    35,
    "tree-foundations",
    "trees/defaults-coercion-validation",
    "Defaults, Coercion, and Prop Validation",
    {
      "label": "Defaults & Validation",
      "coverage": [
        "defaults",
        "coercion",
        "custom validation",
        "serialization"
      ]
    }
  ],
  [
    36,
    "tree-composition",
    "composition",
    "Sensitive and Immutable Props",
    {
      "index": true,
      "label": "Sensitive & Immutable Props",
      "coverage": [
        "sensitive props",
        "protected props",
        "immutable props"
      ]
    }
  ],
  [
    37,
    "tree-composition",
    "composition/parent-child-updates",
    "Parent-to-Child Prop Updates",
    {
      "label": "Parent-to-Child Updates",
      "coverage": [
        "prop reconciliation",
        "prop revision",
        "targeted replacement"
      ]
    }
  ],
  [
    38,
    "tree-composition",
    "composition/props-updated-local-state",
    "propsUpdated and Child-Local State Preservation",
    {
      "label": "propsUpdated & Local State",
      "coverage": [
        "propsUpdating",
        "propsUpdated",
        "child-local state preservation"
      ]
    }
  ],
  [
    39,
    "tree-composition",
    "composition/child-actions-replacement-disposal",
    "Child Actions, Replacement, Removal, and Disposal",
    {
      "label": "Child Actions & Disposal",
      "coverage": [
        "child actions",
        "parent rerenders",
        "child replacement",
        "child removal",
        "recursive disposal"
      ]
    }
  ],
  [
    40,
    "tree-composition",
    "composition/reordering-communication-events-slots-diagnostics",
    "Reordering, Communication, Events, Slots, and Tree Diagnostics",
    {
      "status": "experimental",
      "completion": "designed",
      "label": "Communication & Diagnostics",
      "coverage": [
        "repeated children",
        "tree reordering",
        "component communication",
        "component events",
        "slots status",
        "tree diagnostics"
      ]
    }
  ],
  [
    41,
    "view-foundations",
    "views",
    "Live Rendering Overview",
    {
      "index": true,
      "label": "Rendering Overview",
      "coverage": [
        "Live rendering pipeline",
        "View integration"
      ]
    }
  ],
  [
    42,
    "view-foundations",
    "views/rnv",
    "RNV Views",
    {
      "label": "RNV Views",
      "coverage": [
        "static view",
        "RNV directives",
        "render scope"
      ]
    }
  ],
  [
    43,
    "view-foundations",
    "views/render-inner-state-authority",
    "renderInner and State Authority",
    {
      "label": "renderInner & State Authority",
      "coverage": [
        "renderInner overrides",
        "state vs route props",
        "render authority"
      ]
    }
  ],
  [
    44,
    "view-foundations",
    "views/full-page-layouts",
    "Full-Page Layouts",
    {
      "label": "Full-Page Layouts",
      "coverage": [
        "Live layouts",
        "layout composition",
        "page target"
      ]
    }
  ],
  [
    45,
    "view-foundations",
    "views/descriptors",
    "Unified Live View Descriptors",
    {
      "label": "View Descriptors",
      "coverage": [
        "rnv format",
        "markdown format",
        "docs format",
        "descriptor options"
      ]
    }
  ],
  [
    46,
    "markdown-rendering",
    "markdown",
    "Markdown-Backed Live Views",
    {
      "index": true,
      "label": "Markdown Live Views",
      "coverage": [
        "Markdown adapter",
        "Live state projection",
        "rerendering"
      ]
    }
  ],
  [
    47,
    "markdown-rendering",
    "markdown/docs-views-trust",
    "Docs Views and Trust Profiles",
    {
      "label": "Docs Views & Trust",
      "coverage": [
        "docs adapter",
        "application trust",
        "tenant trust",
        "untrusted content"
      ]
    }
  ],
  [
    48,
    "markdown-rendering",
    "markdown/front-matter-view-components",
    "Front Matter and Embedded View Components",
    {
      "label": "Front Matter & View Components",
      "coverage": [
        "front matter ownership",
        "View components",
        "safe HTML"
      ]
    }
  ],
  [
    49,
    "markdown-rendering",
    "markdown/embedded-live-components-page-modules",
    "Embedded Live Components and Page Modules",
    {
      "label": "Embedded Live & Page Modules",
      "coverage": [
        "embedded keyed Live children",
        "page module identifiers",
        "SDSPA regions"
      ]
    }
  ],
  [
    50,
    "markdown-rendering",
    "markdown/caching-security-errors-performance-formats",
    "Caching, Security, Errors, Performance, and Format Selection",
    {
      "label": "Rendering Operations",
      "coverage": [
        "View caches",
        "rendering security",
        "error boundaries",
        "render performance",
        "choose RNV Markdown docs"
      ]
    }
  ],
  [
    51,
    "browser-runtime",
    "browser",
    "Browser Runtime Overview and Boot Sequence",
    {
      "index": true,
      "label": "Browser Runtime",
      "coverage": [
        "browser runtime",
        "boot sequence",
        "single boot guard"
      ]
    }
  ],
  [
    52,
    "browser-runtime",
    "browser/discovery-identity",
    "Component Discovery and Browser Identity",
    {
      "label": "Discovery & Identity",
      "coverage": [
        "component discovery",
        "data-rn-cid",
        "browser graph"
      ]
    }
  ],
  [
    53,
    "browser-runtime",
    "browser/directives-modifiers-loading",
    "Directives, Modifiers, and Loading State",
    {
      "label": "Directives & Loading",
      "coverage": [
        "rn-click",
        "rn-model",
        "rn-submit",
        "modifiers",
        "loading state"
      ]
    }
  ],
  [
    54,
    "browser-runtime",
    "browser/journal-delivery-diagnostics",
    "Operation Journal, Delivery State, and Diagnostics",
    {
      "label": "Journal & Diagnostics",
      "coverage": [
        "operation journal",
        "delivery state",
        "browser diagnostics"
      ]
    }
  ],
  [
    55,
    "browser-runtime",
    "browser/ownership-regions",
    "Live, Reactive, Client, and Hybrid Ownership Regions",
    {
      "label": "Ownership Regions",
      "coverage": [
        "live-owned regions",
        "reactive-owned regions",
        "client-owned regions",
        "hybrid regions"
      ]
    }
  ],
  [
    56,
    "browser-advanced",
    "browser-advanced",
    "Patch Pipeline and Keyed DOM Reconciliation",
    {
      "index": true,
      "label": "Patch Pipeline",
      "coverage": [
        "patch lifecycle",
        "keyed DOM",
        "nested boundary preservation"
      ]
    }
  ],
  [
    57,
    "browser-advanced",
    "browser-advanced/focus-selection-dirty-inputs",
    "Focus, Selection, and Dirty-Input Preservation",
    {
      "label": "Input Preservation",
      "coverage": [
        "focus preservation",
        "selection preservation",
        "IME",
        "dirty controls",
        "scroll"
      ]
    }
  ],
  [
    58,
    "browser-advanced",
    "browser-advanced/transitions-commands",
    "Transitions and Safe Browser Commands",
    {
      "label": "Transitions & Commands",
      "coverage": [
        "transition coordination",
        "named command registry",
        "CSP-safe commands"
      ]
    }
  ],
  [
    59,
    "browser-advanced",
    "browser-advanced/batching-streams",
    "Request Batching and Streaming Collections",
    {
      "label": "Batching & Streams",
      "coverage": [
        "request bundling",
        "latest-only",
        "stream operations",
        "keyed lists"
      ]
    }
  ],
  [
    60,
    "browser-advanced",
    "browser-advanced/optimistic-offline-tabs-uploads-memory",
    "Optimistic State, Offline, Multi-Tab, Uploads, and Memory",
    {
      "label": "Optimistic & Offline",
      "coverage": [
        "optimistic transactions",
        "offline policies",
        "tab leadership",
        "upload tasks",
        "browser memory",
        "extending control plane"
      ]
    }
  ],
  [
    61,
    "reactive-foundations",
    "reactive",
    "Why Live and Reactive Work Together",
    {
      "index": true,
      "label": "Live + Reactive",
      "coverage": [
        "server authority and local immediacy"
      ]
    }
  ],
  [
    62,
    "reactive-foundations",
    "reactive/server-vs-local-state",
    "Server State vs Local State",
    {
      "label": "State Ownership",
      "coverage": [
        "server state",
        "local state",
        "synchronized state",
        "derived state"
      ]
    }
  ],
  [
    63,
    "reactive-foundations",
    "reactive/signals-derived-state",
    "Local Signals and Derived State",
    {
      "label": "Signals & Derived State",
      "coverage": [
        "signals",
        "computed values",
        "local state"
      ]
    }
  ],
  [
    64,
    "reactive-foundations",
    "reactive/effects-regions",
    "Local Effects and Reactive-Owned Regions",
    {
      "label": "Effects & Regions",
      "coverage": [
        "effects",
        "cleanup",
        "reactive ownership"
      ]
    }
  ],
  [
    65,
    "reactive-foundations",
    "reactive/hybrid-components",
    "Hybrid Components",
    {
      "label": "Hybrid Components",
      "coverage": [
        "Live canonical props",
        "Reactive local state",
        "bridge"
      ]
    }
  ],
  [
    66,
    "reactive-patterns",
    "reactive-patterns",
    "Reactive Stores and Browser Cache",
    {
      "index": true,
      "label": "Stores & Cache",
      "coverage": [
        "Store",
        "Model projections",
        "createCache",
        "cache observer"
      ]
    }
  ],
  [
    67,
    "reactive-patterns",
    "reactive-patterns/optimistic-presentation",
    "Optimistic Local Presentation",
    {
      "label": "Optimistic Presentation",
      "coverage": [
        "optimistic UI",
        "canonical reconciliation"
      ]
    }
  ],
  [
    68,
    "reactive-patterns",
    "reactive-patterns/high-frequency-interaction",
    "High-Frequency Interaction",
    {
      "label": "High-Frequency Interaction",
      "coverage": [
        "pointer movement",
        "sliders",
        "local filtering",
        "latency-sensitive behavior"
      ]
    }
  ],
  [
    69,
    "reactive-patterns",
    "reactive-patterns/animation-dragging-offline",
    "Animation, Dragging, and Offline Local State",
    {
      "label": "Animation & Offline",
      "coverage": [
        "transitions",
        "dragging",
        "offline local state"
      ]
    }
  ],
  [
    70,
    "reactive-patterns",
    "reactive-patterns/lifecycle-router-transport-kanban",
    "Lifecycle Boundaries, Router and Transport Ownership, and Kanban Tutorial",
    {
      "label": "Ownership & Kanban",
      "coverage": [
        "cleanup",
        "avoid second router",
        "avoid second transport",
        "Kanban tutorial"
      ]
    }
  ],
  [
    71,
    "full-page-live",
    "pages",
    "Full-Page Live and Router.live",
    {
      "index": true,
      "label": "Full-Page Live",
      "coverage": [
        "full-page overview",
        "Router.live"
      ]
    }
  ],
  [
    72,
    "full-page-live",
    "pages/renderer-configuration",
    "LivePageRenderer and Page Configuration",
    {
      "label": "Renderer & Configuration",
      "coverage": [
        "LivePageRenderer",
        "page configuration",
        "pageData"
      ]
    }
  ],
  [
    73,
    "full-page-live",
    "pages/layouts-initial-rendering",
    "Layouts and Initial Server Rendering",
    {
      "label": "Layouts & Initial Rendering",
      "coverage": [
        "layouts",
        "complete first response",
        "semantic HTML"
      ]
    }
  ],
  [
    74,
    "full-page-live",
    "pages/progressive-enhancement-adapter",
    "Progressive Enhancement and the Live Page Adapter",
    {
      "label": "Progressive Enhancement",
      "coverage": [
        "rawnode-live-page",
        "boot configuration",
        "post-update lifecycle"
      ]
    }
  ],
  [
    75,
    "full-page-live",
    "pages/errors-redirects-deep-links",
    "Redirects, Errors, and Direct Deep Links",
    {
      "label": "Errors & Deep Links",
      "coverage": [
        "redirects",
        "HTTP errors",
        "deep-link verification"
      ]
    }
  ],
  [
    76,
    "sdspa-integration",
    "sdspa",
    "SDSPA Ownership, Targets, and Layout Targets",
    {
      "index": true,
      "label": "SDSPA Ownership",
      "coverage": [
        "SDSPA ownership",
        "page target",
        "layout target"
      ]
    }
  ],
  [
    77,
    "sdspa-integration",
    "sdspa/page-modules-assets-import-maps",
    "Page Modules, Assets, and Import Maps",
    {
      "label": "Modules & Assets",
      "coverage": [
        "page module lifecycle",
        "asset transactions",
        "import maps"
      ]
    }
  ],
  [
    78,
    "sdspa-integration",
    "sdspa/head-history",
    "Head Reconciliation and History",
    {
      "label": "Head & History",
      "coverage": [
        "title",
        "head metadata",
        "history state"
      ]
    }
  ],
  [
    79,
    "sdspa-integration",
    "sdspa/scroll-focus-accessibility",
    "Scroll, Focus, and Accessibility",
    {
      "label": "Scroll & Accessibility",
      "coverage": [
        "scroll restoration",
        "focus restoration",
        "announcements"
      ]
    }
  ],
  [
    80,
    "sdspa-integration",
    "sdspa/build-mismatch-navigation-tutorial",
    "Build Mismatch Recovery, Live After Navigation, and Full-Page Tutorial",
    {
      "label": "Navigation & Tutorial",
      "coverage": [
        "build mismatch",
        "Live discovery after navigation",
        "full-page SDSPA tutorial"
      ]
    }
  ],
  [
    81,
    "protocol-foundations",
    "protocol",
    "Protocol Architecture and Negotiation",
    {
      "index": true,
      "label": "Protocol Architecture",
      "coverage": [
        "protocol architecture",
        "capability negotiation"
      ]
    }
  ],
  [
    82,
    "protocol-foundations",
    "protocol/versions-tuple-compatibility",
    "Protocol Versions and Tuple Compatibility",
    {
      "label": "Versions & Compatibility",
      "coverage": [
        "protocol v3",
        "accepted versions",
        "tuple packets"
      ]
    }
  ],
  [
    83,
    "protocol-foundations",
    "protocol/packet-shapes-hello",
    "Packet Shapes and Hello Handshake",
    {
      "label": "Packets & Hello",
      "coverage": [
        "hello",
        "hello_ack",
        "packet normalization"
      ]
    }
  ],
  [
    84,
    "protocol-foundations",
    "protocol/live-actions",
    "Live Action Packets",
    {
      "label": "Live Actions",
      "coverage": [
        "live_action",
        "action payload",
        "component revision"
      ]
    }
  ],
  [
    85,
    "protocol-foundations",
    "protocol/acknowledgements",
    "Acknowledgements",
    {
      "label": "Acknowledgements",
      "coverage": [
        "queued",
        "accepted",
        "rejected acknowledgements"
      ]
    }
  ],
  [
    86,
    "delivery-runtime",
    "delivery",
    "Delivery States",
    {
      "index": true,
      "label": "Delivery States",
      "coverage": [
        "notAdmitted",
        "queued",
        "written",
        "possiblyExecuted",
        "serverRejected",
        "acknowledged",
        "outcomeUnknown"
      ]
    }
  ],
  [
    87,
    "delivery-runtime",
    "delivery/operation-identity-fingerprints",
    "Operation IDs and Fingerprints",
    {
      "label": "Operation Identity",
      "coverage": [
        "operation ID",
        "fingerprint",
        "duplicate identity"
      ]
    }
  ],
  [
    88,
    "delivery-runtime",
    "delivery/idempotency-ledger",
    "Idempotency and the Operation Ledger",
    {
      "label": "Idempotency Ledger",
      "coverage": [
        "idempotent results",
        "duplicate replay",
        "ledger bounds"
      ]
    }
  ],
  [
    89,
    "delivery-runtime",
    "delivery/scheduling-deadlines-cancellation",
    "Per-Component Scheduling, Deadlines, and Cancellation",
    {
      "label": "Scheduling & Cancellation",
      "coverage": [
        "scheduler keys",
        "bounded concurrency",
        "deadlines",
        "abort propagation"
      ]
    }
  ],
  [
    90,
    "delivery-runtime",
    "delivery/status-outcome-unknown-reconnect-resume-errors-testing",
    "Status Reconciliation, outcomeUnknown, Reconnect, Resume, Errors, and Testing",
    {
      "label": "Recovery & Testing",
      "coverage": [
        "status reconciliation",
        "outcomeUnknown",
        "reconnect",
        "resume tokens",
        "rehydration",
        "protocol errors",
        "protocol tests"
      ]
    }
  ],
  [
    91,
    "state-realtime",
    "state",
    "State Ownership and Memory State",
    {
      "index": true,
      "label": "State Ownership",
      "coverage": [
        "state ownership",
        "memory state"
      ]
    }
  ],
  [
    92,
    "state-realtime",
    "state/redis",
    "Redis State",
    {
      "label": "Redis State",
      "coverage": [
        "Redis state store",
        "serialization",
        "TTL"
      ]
    }
  ],
  [
    93,
    "state-realtime",
    "state/persistence-scopes-fields",
    "Persistence Scopes and Fields",
    {
      "label": "Persistence",
      "coverage": [
        "persistent fields",
        "room scope",
        "connection scope",
        "user scope",
        "tenant scope"
      ]
    }
  ],
  [
    94,
    "state-realtime",
    "state/connection-user-tenant",
    "Connection, User, and Tenant State",
    {
      "label": "Identity-Scoped State",
      "coverage": [
        "connection state",
        "user state",
        "tenant state"
      ]
    }
  ],
  [
    95,
    "state-realtime",
    "state/rooms-signals-broadcasts-presence",
    "Rooms, Signals, Broadcasts, and Presence",
    {
      "label": "Realtime Collaboration",
      "coverage": [
        "rooms",
        "signals",
        "broadcasts",
        "presence"
      ]
    }
  ],
  [
    96,
    "clustering",
    "cluster",
    "Redis Fanout and Cluster Architecture",
    {
      "index": true,
      "status": "experimental",
      "label": "Cluster Architecture",
      "coverage": [
        "Redis fanout",
        "LiveCluster",
        "node identity"
      ]
    }
  ],
  [
    97,
    "clustering",
    "cluster/multi-node-delivery",
    "Multi-Node Component Delivery",
    {
      "status": "experimental",
      "label": "Multi-Node Delivery",
      "coverage": [
        "cross-node component delivery",
        "routing",
        "deduplication"
      ]
    }
  ],
  [
    98,
    "clustering",
    "cluster/ordering-fencing",
    "Ordering and Fencing",
    {
      "status": "roadmap",
      "completion": "designed",
      "label": "Ordering & Fencing",
      "coverage": [
        "generation fencing",
        "ordering",
        "stale-node rejection"
      ]
    }
  ],
  [
    99,
    "clustering",
    "cluster/durable-status-degraded-redis",
    "Durable Transport Status and Degraded Redis Behavior",
    {
      "status": "experimental",
      "label": "Durability & Degradation",
      "coverage": [
        "durable status",
        "degraded Redis",
        "fallback boundaries"
      ]
    }
  ],
  [
    100,
    "clustering",
    "cluster/shutdown-capacity-validation",
    "Graceful Cluster Shutdown, Capacity Planning, and Multi-Node Validation",
    {
      "status": "operational",
      "label": "Cluster Operations",
      "coverage": [
        "cluster shutdown",
        "capacity planning",
        "multi-node validation"
      ]
    }
  ],
  [
    101,
    "security-foundations",
    "security",
    "Security Model and Signed Snapshots",
    {
      "index": true,
      "featured": true,
      "label": "Security Model",
      "coverage": [
        "security model",
        "signed snapshots"
      ]
    }
  ],
  [
    102,
    "security-foundations",
    "security/component-identity-actions-sync",
    "Component Identity, Explicit Actions, and Sync Allowlists",
    {
      "label": "Identity & Admission",
      "coverage": [
        "component identity",
        "explicit actions",
        "sync allowlists"
      ]
    }
  ],
  [
    103,
    "security-foundations",
    "security/payload-limits-prototype-protection",
    "Payload Limits and Prototype-Pollution Protection",
    {
      "label": "Payload Safety",
      "coverage": [
        "packet limits",
        "action limits",
        "depth limits",
        "unsafe keys"
      ]
    }
  ],
  [
    104,
    "security-foundations",
    "security/rooms-sensitive-props",
    "Room Validation and Sensitive Props",
    {
      "label": "Rooms & Sensitive Props",
      "coverage": [
        "room policy",
        "sensitive props",
        "protected props"
      ]
    }
  ],
  [
    105,
    "security-foundations",
    "security/secrets-key-rotation",
    "Secrets and Key Rotation",
    {
      "label": "Secrets & Rotation",
      "coverage": [
        "LIVE_SECRET",
        "purpose separation",
        "key rotation"
      ]
    }
  ],
  [
    106,
    "enterprise-integration",
    "enterprise",
    "Auth and Access Integration",
    {
      "index": true,
      "label": "Auth & Access",
      "coverage": [
        "authentication",
        "authorization",
        "gate policies"
      ]
    }
  ],
  [
    107,
    "enterprise-integration",
    "enterprise/session-csrf",
    "Session Integration and CSRF Boundaries",
    {
      "label": "Session & CSRF",
      "coverage": [
        "session guard",
        "HTTP cookies",
        "WebSocket boundaries",
        "CSRF"
      ]
    }
  ],
  [
    108,
    "enterprise-integration",
    "enterprise/tenant-isolation-rate-limits",
    "Tenant Isolation and Rate Limiting",
    {
      "label": "Tenancy & Rate Limits",
      "coverage": [
        "tenant scope",
        "rate limiting",
        "admission"
      ]
    }
  ],
  [
    109,
    "enterprise-integration",
    "enterprise/browser-commands-csp-uploads",
    "Browser Command Security, CSP, and Upload Security",
    {
      "label": "Browser & Upload Security",
      "coverage": [
        "named commands",
        "CSP",
        "upload grants",
        "file validation"
      ]
    }
  ],
  [
    110,
    "enterprise-integration",
    "enterprise/audit-failures-production-checklist",
    "Audit Events, Security Failures, and Production Checklist",
    {
      "label": "Audit & Checklist",
      "coverage": [
        "audit events",
        "failure modes",
        "production security checklist"
      ]
    }
  ],
  [
    111,
    "studio-authoring",
    "studio",
    "Live Studio Overview and Architecture",
    {
      "index": true,
      "label": "Studio Overview",
      "coverage": [
        "Live Studio overview",
        "architecture",
        "ownership"
      ]
    }
  ],
  [
    112,
    "studio-authoring",
    "studio/definitions",
    "Definitions and Application Contracts",
    {
      "label": "Definitions",
      "coverage": [
        "application definitions",
        "variable contracts"
      ]
    }
  ],
  [
    113,
    "studio-authoring",
    "studio/component-form-definitions",
    "Component and Form Definitions",
    {
      "label": "Component & Form Definitions",
      "coverage": [
        "component definitions",
        "form definitions"
      ]
    }
  ],
  [
    114,
    "studio-authoring",
    "studio/page-layout-definitions",
    "Page and Layout Definitions",
    {
      "label": "Page & Layout Definitions",
      "coverage": [
        "page definitions",
        "layout definitions"
      ]
    }
  ],
  [
    115,
    "studio-authoring",
    "studio/discovery-validation",
    "Discovery and Validation",
    {
      "label": "Discovery & Validation",
      "coverage": [
        "definition discovery",
        "registry",
        "validation"
      ]
    }
  ],
  [
    116,
    "studio-governance",
    "studio-governance",
    "Linting and Analyzers",
    {
      "index": true,
      "label": "Linting & Analyzers",
      "coverage": [
        "lint reports",
        "ownership analyzer",
        "tree analyzer",
        "action analyzer",
        "security scanner"
      ]
    }
  ],
  [
    117,
    "studio-governance",
    "studio-governance/stories-previews-scenarios",
    "Stories, Previews, and Scenarios",
    {
      "label": "Stories & Previews",
      "coverage": [
        "stories",
        "preview manager",
        "scenario runner"
      ]
    }
  ],
  [
    118,
    "studio-governance",
    "studio-governance/snapshots-manifests-fingerprints",
    "Snapshots, Manifests, and Fingerprints",
    {
      "label": "Snapshots & Manifests",
      "coverage": [
        "snapshot manager",
        "manifest manager",
        "fingerprints"
      ]
    }
  ],
  [
    119,
    "studio-governance",
    "studio-governance/optimization-diagnostics",
    "Optimization and Runtime Diagnostics",
    {
      "label": "Optimization & Diagnostics",
      "coverage": [
        "optimization",
        "cluster diagnostics",
        "delivery diagnostics",
        "scheduler diagnostics",
        "resume diagnostics",
        "state diagnostics"
      ]
    }
  ],
  [
    120,
    "studio-governance",
    "studio-governance/metrics-production-policy-ci",
    "Studio Metrics, Production Manifest Policy, and CI Integration",
    {
      "label": "Metrics & CI",
      "coverage": [
        "studio metrics",
        "manifest required",
        "verify on boot",
        "CI"
      ]
    }
  ],
  [
    121,
    "operations-foundations",
    "operations",
    "Production Checklist and Configuration Profiles",
    {
      "index": true,
      "featured": true,
      "label": "Checklist & Profiles",
      "coverage": [
        "production checklist",
        "compat enterprise production strict profiles"
      ]
    }
  ],
  [
    122,
    "operations-foundations",
    "operations/environment-secrets",
    "Environment Variables and Secret Requirements",
    {
      "label": "Environment & Secrets",
      "coverage": [
        "environment variables",
        "LIVE_SECRET",
        "key requirements"
      ]
    }
  ],
  [
    123,
    "operations-foundations",
    "operations/assets-manifest",
    "Asset Publication and Manifest Verification",
    {
      "label": "Assets & Manifest",
      "coverage": [
        "live:publish-assets",
        "asset manifest",
        "public module graph"
      ]
    }
  ],
  [
    124,
    "operations-foundations",
    "operations/health-metrics",
    "Health and Metrics",
    {
      "label": "Health & Metrics",
      "coverage": [
        "health shape",
        "metrics",
        "Prometheus output"
      ]
    }
  ],
  [
    125,
    "operations-foundations",
    "operations/logging-tracing-internal-routes",
    "Logging, Tracing, and Internal Routes",
    {
      "label": "Logging & Internal Routes",
      "coverage": [
        "logging",
        "tracing",
        "health routes",
        "metrics routes"
      ]
    }
  ],
  [
    126,
    "reliability-deployment",
    "reliability",
    "Graceful Shutdown, Drain, and Deployment",
    {
      "index": true,
      "label": "Shutdown & Drain",
      "coverage": [
        "graceful shutdown",
        "drain",
        "deployment lifecycle"
      ]
    }
  ],
  [
    127,
    "reliability-deployment",
    "reliability/redis-websocket-cluster-failures",
    "Redis, WebSocket, and Cluster Failure",
    {
      "label": "Infrastructure Failure",
      "coverage": [
        "Redis failure",
        "WebSocket failure",
        "cluster failure"
      ]
    }
  ],
  [
    128,
    "reliability-deployment",
    "reliability/incident-diagnosis",
    "Incident Diagnosis",
    {
      "label": "Incident Diagnosis",
      "coverage": [
        "doctor command",
        "diagnostics",
        "incident runbook"
      ]
    }
  ],
  [
    129,
    "reliability-deployment",
    "reliability/performance-memory-browser-certification",
    "Performance Budgets, Memory Soak, and Browser Certification",
    {
      "label": "Performance & Certification",
      "coverage": [
        "performance budgets",
        "event-loop delay",
        "memory soak",
        "browser matrix"
      ]
    }
  ],
  [
    130,
    "reliability-deployment",
    "reliability/rolling-deployment-rollback",
    "Rolling Deployment and Rollback",
    {
      "label": "Deployment & Rollback",
      "coverage": [
        "rolling deployment",
        "build identity",
        "rollback"
      ]
    }
  ],
  [
    131,
    "essential-tutorials",
    "tutorials",
    "Counter Tutorial",
    {
      "index": true,
      "featured": true,
      "label": "Counter",
      "coverage": [
        "Counter end-to-end"
      ]
    }
  ],
  [
    132,
    "essential-tutorials",
    "tutorials/todo-list",
    "Todo List Tutorial",
    {
      "label": "Todo List",
      "coverage": [
        "data binding",
        "list actions",
        "state"
      ]
    }
  ],
  [
    133,
    "essential-tutorials",
    "tutorials/contact-form",
    "Contact Form Tutorial",
    {
      "label": "Contact Form",
      "coverage": [
        "form binding",
        "validation",
        "errors"
      ]
    }
  ],
  [
    134,
    "essential-tutorials",
    "tutorials/registration",
    "Registration Tutorial",
    {
      "label": "Registration",
      "coverage": [
        "Validator",
        "Hash",
        "RawMongo",
        "rate limits"
      ]
    }
  ],
  [
    135,
    "essential-tutorials",
    "tutorials/search",
    "Search Tutorial",
    {
      "label": "Search",
      "coverage": [
        "bounded search",
        "loading",
        "cancellation"
      ]
    }
  ],
  [
    136,
    "enterprise-tutorials",
    "tutorials-enterprise",
    "Nested Component Dashboard",
    {
      "index": true,
      "label": "Nested Dashboard",
      "coverage": [
        "nested tree",
        "typed props",
        "child state"
      ]
    }
  ],
  [
    137,
    "enterprise-tutorials",
    "tutorials-enterprise/streamed-feed-notifications",
    "Streamed Activity Feed and Realtime Notifications",
    {
      "label": "Streams & Notifications",
      "coverage": [
        "stream operations",
        "broadcasts",
        "notifications"
      ]
    }
  ],
  [
    138,
    "enterprise-tutorials",
    "tutorials-enterprise/room-chat",
    "Room-Based Chat",
    {
      "label": "Room Chat",
      "coverage": [
        "rooms",
        "presence",
        "broadcasts"
      ]
    }
  ],
  [
    139,
    "enterprise-tutorials",
    "tutorials-enterprise/hybrid-kanban-offline-editor",
    "Hybrid Reactive Kanban and Offline Draft Editor",
    {
      "label": "Kanban & Offline Editor",
      "coverage": [
        "Reactive drag interaction",
        "optimistic updates",
        "offline queue"
      ]
    }
  ],
  [
    140,
    "enterprise-tutorials",
    "tutorials-enterprise/full-page-multitenant-clustered-application",
    "Full-Page, Multi-Tenant, Clustered Realtime Application",
    {
      "label": "Enterprise Application",
      "coverage": [
        "full-page SDSPA",
        "Auth",
        "Access",
        "tenancy",
        "Redis",
        "cluster",
        "metrics"
      ]
    }
  ],
  [
    141,
    "reference",
    "reference",
    "Server API Reference",
    {
      "index": true,
      "label": "Server API",
      "coverage": [
        "server exports",
        "classes",
        "helpers"
      ]
    }
  ],
  [
    142,
    "reference",
    "reference/browser-api",
    "Browser API Reference",
    {
      "label": "Browser API",
      "coverage": [
        "RawNode.Live",
        "RawNode.Browser",
        "public browser methods"
      ]
    }
  ],
  [
    143,
    "reference",
    "reference/package-exports-services-helpers",
    "Package Exports, Service Bindings, and Application Helpers",
    {
      "label": "Exports & Bindings",
      "coverage": [
        "package exports",
        "container bindings",
        "app helpers"
      ]
    }
  ],
  [
    144,
    "reference",
    "reference/lifecycle-directives-modifiers",
    "Lifecycle, Directives, and Modifiers Reference",
    {
      "label": "Lifecycle & Directives",
      "coverage": [
        "lifecycle hooks",
        "rn directives",
        "modifiers"
      ]
    }
  ],
  [
    145,
    "reference",
    "reference/views-props-actions",
    "Views, Typed Props, and Action Definitions Reference",
    {
      "label": "Views, Props & Actions",
      "coverage": [
        "view descriptors",
        "prop builder",
        "action builder"
      ]
    }
  ],
  [
    146,
    "internals",
    "internals",
    "Configuration and Environment Reference",
    {
      "index": true,
      "status": "internal",
      "label": "Configuration & Environment",
      "coverage": [
        "config/live.js",
        "environment variables"
      ]
    }
  ],
  [
    147,
    "internals",
    "internals/protocol-delivery",
    "Protocol Packets and Delivery-State Reference",
    {
      "status": "internal",
      "label": "Protocol & Delivery",
      "coverage": [
        "protocol packets",
        "delivery states"
      ]
    }
  ],
  [
    148,
    "internals",
    "internals/events-errors",
    "Events and Error-Code Reference",
    {
      "status": "internal",
      "label": "Events & Errors",
      "coverage": [
        "server events",
        "browser events",
        "error codes"
      ]
    }
  ],
  [
    149,
    "internals",
    "internals/metrics-health-commands-globals-types",
    "Metrics, Health, Commands, Browser Globals, and Types",
    {
      "status": "internal",
      "label": "Operations Reference",
      "coverage": [
        "metrics",
        "health",
        "console commands",
        "browser globals",
        "type declarations"
      ]
    }
  ],
  [
    150,
    "internals",
    "internals/compatibility-deprecations-architecture-extensions",
    "Compatibility, Deprecations, Internal Architecture, and Extension Contracts",
    {
      "status": "internal",
      "label": "Architecture & Extensions",
      "coverage": [
        "compatibility surfaces",
        "deprecations",
        "internal architecture",
        "extension contracts"
      ]
    }
  ]
];


const GROUPS_BY_KEY = new Map(LIVE_DOCS_GROUPS.map((group) => [group.key, group]));
const BOOKS_BY_KEY = new Map(LIVE_DOCS_BOOKS.map((book) => [book.key, book]));
const ALLOWED_STATUSES = new Set(LIVE_DOCS_STATUSES);
const ALLOWED_CONTENT_STATUSES = new Set(LIVE_DOCS_CONTENT_STATUSES);
const ALLOWED_COMPLETION = new Set([
  'designed',
  'implemented',
  'automated',
  'executed',
  'production-proven',
]);
const ALLOWED_ARCHETYPES = new Set([
  'concept',
  'guide',
  'how-to',
  'tutorial',
  'reference',
  'operations',
  'integration',
  'internal',
]);
const ALLOWED_PILLARS = new Set([
  'build-applications',
  'browser-page-platform',
  'realtime-distributed-runtime',
  'studio-operations-reference',
]);
const ROOT_SEGMENTS = new Set(LIVE_DOCS_GROUPS.map((group) => group.root));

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
      view: 'docs.live.index',
      source: 'resources/views/docs/live/index.md',
      docPath: 'live',
    };
  }

  const parts = pathParts(normalized);
  const dotPath = parts.join('.');
  const filePath = indexPage ? `${normalized}/index.md` : `${normalized}.md`;
  const viewPath = indexPage ? `${dotPath}.index` : dotPath;
  const routeName = indexPage ? `${dotPath}.index` : dotPath;

  return {
    slug: normalized,
    method: camelCase(indexPage ? `${normalized}/index` : normalized),
    routeName,
    view: `docs.live.${viewPath}`,
    source: `resources/views/docs/live/${filePath}`,
    docPath: `live/${normalized}`,
  };
}

function keywordList(title, group, options = {}) {
  const titleWords = clean(title)
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .filter((word) => word.length > 2);

  return [...new Set([
    'rawnode live',
    'rawnode-live',
    group.label,
    ...(group.keywords || []),
    ...titleWords,
    ...(options.keywords || []),
    ...(options.coverage || []),
  ].map(clean).filter(Boolean))];
}

function descriptionFor(title, group, archetype) {
  const subject = clean(title).replace(/[.]$/g, '');
  if (archetype === 'tutorial') {
    return `${subject} end to end through supported, production-aware RawNode Live contracts.`;
  }
  if (archetype === 'operations') {
    return `Operate ${subject} with deterministic diagnostics, bounded behavior, and release-safe controls.`;
  }
  if (archetype === 'reference') {
    return `Reference the public contracts, signatures, configuration, and compatibility behavior for ${subject}.`;
  }
  if (archetype === 'internal') {
    return `Study ${subject} as implementation architecture rather than an ordinary application contract.`;
  }
  if (archetype === 'integration') {
    return `Integrate ${subject} while preserving RawNode runtime ownership boundaries.`;
  }
  return `Learn ${subject} within ${group.label}, including lifecycle, security, failure, and production behavior.`;
}

function createBasePage(definition) {
  const [chapter, groupKey, path, title, supplied = {}] = definition;
  const group = GROUPS_BY_KEY.get(groupKey);
  if (!group) throw new Error(`Unknown RawNode Live documentation group '${groupKey}'.`);
  const book = BOOKS_BY_KEY.get(group.book);
  if (!book) throw new Error(`Unknown RawNode Live documentation book '${group.book}'.`);

  const identity = canonicalIdentity(path, supplied.index === true);
  const status = supplied.status || group.status;
  const archetype = supplied.archetype || group.archetype;
  const audience = Array.isArray(supplied.audience) ? supplied.audience : group.audience;
  const coverage = [...new Set((supplied.coverage || []).map(clean).filter(Boolean))];

  return {
    chapter,
    id: path ? `live-${path.replaceAll('/', '-')}` : 'live-index',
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
    coverage,
    status,
    contentStatus: supplied.contentStatus || 'planned',
    completion: clean(supplied.completion || (status === 'roadmap' ? 'designed' : 'implemented')),
    evidence: [...new Set((supplied.evidence || []).map(clean).filter(Boolean))],
    since: clean(supplied.since || '1.0.0'),
    audience: [...new Set((audience || []).map(clean).filter(Boolean))],
    prerequisites: [],
    related: [],
    sourceRefs: [...new Set([...(group.sourceRefs || []), ...(supplied.sourceRefs || [])])],
    testRefs: [...new Set(supplied.testRefs || [])],
    publicationPhase: Number(supplied.publicationPhase || group.publicationPhase) || 1,
    pillar: supplied.pillar || group.pillar,
    archetype,
    featured: supplied.featured === true,
    index: supplied.index === true,
  };
}

const BASE_PAGES = PAGE_DEFINITIONS.map(createBasePage);

export const LIVE_DOCS_PAGES = deepFreeze(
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
for (const page of LIVE_DOCS_PAGES) {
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

export function liveDocsPage(value) {
  const key = clean(value).replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!key || key === 'live') return LIVE_DOCS_PAGES[0];
  return PAGE_LOOKUP.get(key) || PAGE_LOOKUP.get(`live/${key}`) || null;
}

export function liveDocsPagesByGroup(groupKey) {
  const key = clean(groupKey).toLowerCase();
  return LIVE_DOCS_PAGES.filter((page) => page.group === key);
}

export function liveDocsPagesByBook(bookKey) {
  const key = clean(bookKey).toLowerCase();
  return LIVE_DOCS_PAGES.filter((page) => page.book === key);
}

export function validateLiveDocsCatalog() {
  const errors = [];
  const bookKeys = new Set();
  const bookIds = new Set();
  const groupKeys = new Set();
  const groupIds = new Set();
  const ids = new Set();
  const paths = new Set();
  const methods = new Set();
  const routes = new Set();
  const views = new Set();
  const sources = new Set();
  const aliases = new Set();
  const chapters = new Set();

  if (LIVE_DOCS_BOOKS.length !== 15) {
    errors.push(`Expected 15 RawNode Live documentation books, received ${LIVE_DOCS_BOOKS.length}.`);
  }
  if (LIVE_DOCS_GROUPS.length !== 30) {
    errors.push(`Expected 30 RawNode Live documentation groups, received ${LIVE_DOCS_GROUPS.length}.`);
  }
  if (LIVE_DOCS_PAGES.length !== LIVE_DOCS_EXPECTED_PAGE_COUNT) {
    errors.push(`Expected ${LIVE_DOCS_EXPECTED_PAGE_COUNT} Live pages, received ${LIVE_DOCS_PAGES.length}.`);
  }

  for (const [index, book] of LIVE_DOCS_BOOKS.entries()) {
    const location = `LIVE_DOCS_BOOKS[${index}]`;
    const key = clean(book.key);
    const id = clean(book.id);
    if (!key) errors.push(`${location} requires key.`);
    if (!id) errors.push(`${location} requires id.`);
    if (!clean(book.label)) errors.push(`${location} requires label.`);
    if (!clean(book.description)) errors.push(`${location} requires description.`);
    if (bookKeys.has(key)) errors.push(`${location} duplicates key '${key}'.`);
    if (bookIds.has(id)) errors.push(`${location} duplicates id '${id}'.`);
    bookKeys.add(key);
    bookIds.add(id);
  }

  for (const [index, group] of LIVE_DOCS_GROUPS.entries()) {
    const location = `LIVE_DOCS_GROUPS[${index}]`;
    const key = clean(group.key);
    const id = clean(group.id);
    if (!key) errors.push(`${location} requires key.`);
    if (!id) errors.push(`${location} requires id.`);
    if (!BOOKS_BY_KEY.has(group.book)) errors.push(`${location} references unknown book '${group.book}'.`);
    if (!clean(group.root)) errors.push(`${location} requires root.`);
    if (!clean(group.label)) errors.push(`${location} requires label.`);
    if (!clean(group.description)) errors.push(`${location} requires description.`);
    if (!ALLOWED_STATUSES.has(group.status)) errors.push(`${location} has invalid status '${group.status}'.`);
    if (!ALLOWED_ARCHETYPES.has(group.archetype)) errors.push(`${location} has invalid archetype '${group.archetype}'.`);
    if (!ALLOWED_PILLARS.has(group.pillar)) errors.push(`${location} has invalid pillar '${group.pillar}'.`);
    if (!Array.isArray(group.audience) || group.audience.length === 0) errors.push(`${location} audience must be non-empty.`);
    if (!Array.isArray(group.sourceRefs) || group.sourceRefs.length === 0) errors.push(`${location} sourceRefs must be non-empty.`);
    if (groupKeys.has(key)) errors.push(`${location} duplicates key '${key}'.`);
    if (groupIds.has(id)) errors.push(`${location} duplicates id '${id}'.`);
    groupKeys.add(key);
    groupIds.add(id);
  }

  for (const [index, page] of LIVE_DOCS_PAGES.entries()) {
    const location = `LIVE_DOCS_PAGES[${index}]`;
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

    const group = GROUPS_BY_KEY.get(page.group) || null;
    if (!group) errors.push(`${location} references unknown group '${page.group}'.`);
    if (!BOOKS_BY_KEY.has(page.book)) errors.push(`${location} references unknown book '${page.book}'.`);
    if (group && page.book !== group.book) {
      errors.push(`${location} book '${page.book}' does not match group book '${group.book}'.`);
    }
    if (!ALLOWED_STATUSES.has(page.status)) errors.push(`${location} has invalid status '${page.status}'.`);
    if (!ALLOWED_CONTENT_STATUSES.has(page.contentStatus)) errors.push(`${location} has invalid contentStatus '${page.contentStatus}'.`);
    if (!ALLOWED_COMPLETION.has(page.completion)) errors.push(`${location} has invalid completion '${page.completion}'.`);
    if (!ALLOWED_ARCHETYPES.has(page.archetype)) errors.push(`${location} has invalid archetype '${page.archetype}'.`);
    if (!ALLOWED_PILLARS.has(page.pillar)) errors.push(`${location} has invalid pillar '${page.pillar}'.`);
    if (!Array.isArray(page.audience) || page.audience.length === 0) errors.push(`${location} audience must be a non-empty array.`);
    if (!Array.isArray(page.sourceRefs) || page.sourceRefs.length === 0) errors.push(`${location} sourceRefs must be a non-empty array.`);
    if (!Array.isArray(page.testRefs)) errors.push(`${location} testRefs must be an array.`);
    if (!Array.isArray(page.coverage) || page.coverage.length === 0) errors.push(`${location} coverage must be non-empty.`);
    if (!Number.isInteger(page.publicationPhase) || page.publicationPhase < 0 || page.publicationPhase > 7) {
      errors.push(`${location} publicationPhase must be an integer from 0 through 7.`);
    }
    for (const sourceRef of page.sourceRefs || []) {
      const normalized = clean(sourceRef);
      if (!normalized || normalized.includes('..') || normalized.includes('\\')) {
        errors.push(`${location} contains unsafe sourceRef '${sourceRef}'.`);
      }
    }

    if (page.chapter === 1) {
      if (page.path !== '') errors.push(`${location} landing path must be empty.`);
      if (page.view !== 'docs.live.index') errors.push(`${location} landing view must be docs.live.index.`);
      if (page.source !== 'resources/views/docs/live/index.md') errors.push(`${location} landing source is invalid.`);
      if (page.docPath !== 'live') errors.push(`${location} landing docPath must be live.`);
    } else {
      const root = pathParts(page.path)[0];
      if (!ROOT_SEGMENTS.has(root)) errors.push(`${location} uses unknown root segment '${root}'.`);
      const expectedIdentity = canonicalIdentity(page.path, page.index === true);
      for (const key of ['slug', 'method', 'routeName', 'view', 'source', 'docPath']) {
        if (page[key] !== expectedIdentity[key]) errors.push(`${location} ${key} is not canonical.`);
      }
    }

    for (const alias of page.aliases || []) {
      const key = clean(alias).toLowerCase();
      if (!key) errors.push(`${location} contains an empty alias.`);
      if (aliases.has(key)) errors.push(`${location} duplicates alias '${alias}'.`);
      if (PAGE_LOOKUP.get(key) && PAGE_LOOKUP.get(key) !== page) {
        errors.push(`${location} alias '${alias}' collides with another page identity.`);
      }
      aliases.add(key);
    }
  }

  for (let chapter = 1; chapter <= LIVE_DOCS_EXPECTED_PAGE_COUNT; chapter += 1) {
    if (!chapters.has(chapter)) errors.push(`Missing canonical RawNode Live chapter ${chapter}.`);
  }

  for (const group of LIVE_DOCS_GROUPS) {
    if (liveDocsPagesByGroup(group.key).length === 0) errors.push(`Documentation group '${group.key}' has no pages.`);
  }
  for (const book of LIVE_DOCS_BOOKS) {
    if (liveDocsPagesByBook(book.key).length === 0) errors.push(`Documentation book '${book.key}' has no pages.`);
  }

  if (errors.length > 0) {
    const error = new Error(`Invalid RawNode Live documentation catalogue:\n- ${errors.join('\n- ')}`);
    error.code = 'LIVE_DOCS_CATALOG_INVALID';
    error.details = errors;
    throw error;
  }

  return true;
}

validateLiveDocsCatalog();

export default LIVE_DOCS_PAGES;
