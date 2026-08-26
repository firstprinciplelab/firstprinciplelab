'use strict';

// app/Docs/Live/catalog.js
// Canonical RawNode Live documentation catalog. This file deliberately lives
// outside config/ so the complete catalog is never recursively compiled into
// the application configuration snapshot.

function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export const LIVE_DOCS_SCHEMA_VERSION = 3;
export const LIVE_DOCS_SOURCE_REVISION = '2026-08-13';
export const LIVE_DOCS_BLUEPRINT_REVISION = '3.0.0';
export const LIVE_DOCS_BOOKS = deepFreeze([
  {
    "key": "start",
    "id": "live-book-start",
    "label": "Start Here",
    "icon": "tabler-rocket",
    "description": "Produce a correct first Live result immediately.",
    "order": 10
  },
  {
    "key": "tutorial",
    "id": "live-book-tutorial",
    "label": "Progressive Live Application Tutorial",
    "icon": "tabler-school",
    "description": "Build one application continuously from Counter to production deployment.",
    "order": 20
  },
  {
    "key": "concepts",
    "id": "live-book-concepts",
    "label": "Core Concepts and Runtime Ownership",
    "icon": "tabler-brain",
    "description": "Understand authority, identity, execution, delivery, and explicit non-guarantees.",
    "order": 30
  },
  {
    "key": "components",
    "id": "live-book-components",
    "label": "Components, State, and Lifecycle",
    "icon": "tabler-components",
    "description": "Define, hydrate, render, isolate, and dispose Live components safely.",
    "order": 40
  },
  {
    "key": "props-actions",
    "id": "live-book-props-actions",
    "label": "Typed Props, Actions, Forms, and Application Data",
    "icon": "tabler-forms",
    "description": "Use typed props, explicit actions, forms, validation, and persistence boundaries.",
    "order": 50
  },
  {
    "key": "trees",
    "id": "live-book-trees",
    "label": "Component Trees and Composition",
    "icon": "tabler-hierarchy-3",
    "description": "Compose signed parent/child trees with stable identity and bounded reconciliation.",
    "order": 60
  },
  {
    "key": "views",
    "id": "live-book-views",
    "label": "Views and Rendering",
    "icon": "tabler-template",
    "description": "Render Live through RNV, Markdown, docs, descriptors, and View-owned structure.",
    "order": 70
  },
  {
    "key": "browser",
    "id": "live-book-browser",
    "label": "Browser Control Plane",
    "icon": "tabler-browser-check",
    "description": "Coordinate discovery, ownership, patches, commands, offline work, tabs, and cleanup.",
    "order": 80
  },
  {
    "key": "reactive",
    "id": "live-book-reactive",
    "label": "RawNode Reactive and Hybrid UI",
    "icon": "tabler-activity",
    "description": "Combine server authority with local high-frequency reactivity without owner conflicts.",
    "order": 90
  },
  {
    "key": "full-page",
    "id": "live-book-full-page",
    "label": "Full-Page Live and SDSPA",
    "icon": "tabler-app-window",
    "description": "Build complete Live pages while keeping SDSPA the broad navigation authority.",
    "order": 100
  },
  {
    "key": "protocol",
    "id": "live-book-protocol",
    "label": "Protocol, Delivery, Scheduling, and Recovery",
    "icon": "tabler-route",
    "description": "Document protocol v3, eleven delivery states, scheduling, resume, and recovery.",
    "order": 110
  },
  {
    "key": "state-cluster",
    "id": "live-book-state-cluster",
    "label": "State, Rooms, Redis, and Clustering",
    "icon": "tabler-network",
    "description": "Use memory and Redis state, rooms, presence, and best-effort cluster fanout honestly.",
    "order": 120
  },
  {
    "key": "security-integrations",
    "id": "live-book-security-integrations",
    "label": "Security and Framework Integration",
    "icon": "tabler-shield-lock",
    "description": "Protect Live and define exact ownership across the RawNode ecosystem.",
    "order": 130
  },
  {
    "key": "studio",
    "id": "live-book-studio",
    "label": "Live Studio and Developer Tooling",
    "icon": "tabler-tools",
    "description": "Govern definitions, manifests, stories, snapshots, diagnostics, and commands.",
    "order": 140
  },
  {
    "key": "production",
    "id": "live-book-production",
    "label": "Production Operations",
    "icon": "tabler-building-factory-2",
    "description": "Configure, observe, drain, recover, test, and release Live in production.",
    "order": 150
  },
  {
    "key": "cookbook-applications",
    "id": "live-book-cookbook-applications",
    "label": "Cookbook and Complete Applications",
    "icon": "tabler-chef-hat",
    "description": "Solve focused tasks and study four complete Live applications.",
    "order": 160
  },
  {
    "key": "internals-reference",
    "id": "live-book-internals-reference",
    "label": "Internal Architecture and Generated Reference",
    "icon": "tabler-braces",
    "description": "Explain implementation internals and expose exact source-derived reference.",
    "order": 170
  }
]);
export const LIVE_DOCS_GROUPS = deepFreeze([
  {
    "key": "start-first-success",
    "id": "live-group-start-first-success",
    "book": "start",
    "label": "First Success",
    "icon": "tabler-bolt",
    "description": "First Success documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "start-orientation",
    "id": "live-group-start-orientation",
    "book": "start",
    "label": "Orientation",
    "icon": "tabler-map",
    "description": "Orientation documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "tutorial-foundation",
    "id": "live-group-tutorial-foundation",
    "book": "tutorial",
    "label": "Foundation",
    "icon": "tabler-school",
    "description": "Foundation documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "tutorial-capabilities",
    "id": "live-group-tutorial-capabilities",
    "book": "tutorial",
    "label": "Capabilities",
    "icon": "tabler-components",
    "description": "Capabilities documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "tutorial-release",
    "id": "live-group-tutorial-release",
    "book": "tutorial",
    "label": "Testing and Release",
    "icon": "tabler-rocket",
    "description": "Testing and Release documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "concepts-authority",
    "id": "live-group-concepts-authority",
    "book": "concepts",
    "label": "Authority and Ownership",
    "icon": "tabler-shield-check",
    "description": "Authority and Ownership documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "concepts-correctness",
    "id": "live-group-concepts-correctness",
    "book": "concepts",
    "label": "Identity and Correctness",
    "icon": "tabler-fingerprint",
    "description": "Identity and Correctness documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "concepts-selection",
    "id": "live-group-concepts-selection",
    "book": "concepts",
    "label": "Choosing the Right Runtime",
    "icon": "tabler-route",
    "description": "Choosing the Right Runtime documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "components-definition",
    "id": "live-group-components-definition",
    "book": "components",
    "label": "Definition and Identity",
    "icon": "tabler-components",
    "description": "Definition and Identity documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "components-lifecycle",
    "id": "live-group-components-lifecycle",
    "book": "components",
    "label": "Lifecycle and Rendering",
    "icon": "tabler-refresh",
    "description": "Lifecycle and Rendering documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "components-safety",
    "id": "live-group-components-safety",
    "book": "components",
    "label": "Isolation and Cleanup",
    "icon": "tabler-shield-check",
    "description": "Isolation and Cleanup documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "props-contracts",
    "id": "live-group-props-contracts",
    "book": "props-actions",
    "label": "Typed Props",
    "icon": "tabler-adjustments",
    "description": "Typed Props documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "actions-execution",
    "id": "live-group-actions-execution",
    "book": "props-actions",
    "label": "Actions and Scheduling",
    "icon": "tabler-player-play",
    "description": "Actions and Scheduling documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "forms-data",
    "id": "live-group-forms-data",
    "book": "props-actions",
    "label": "Forms and Application Data",
    "icon": "tabler-forms",
    "description": "Forms and Application Data documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "trees-identity",
    "id": "live-group-trees-identity",
    "book": "trees",
    "label": "Tree Identity",
    "icon": "tabler-hierarchy-3",
    "description": "Tree Identity documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "trees-reconciliation",
    "id": "live-group-trees-reconciliation",
    "book": "trees",
    "label": "Reconciliation and Actions",
    "icon": "tabler-arrows-exchange",
    "description": "Reconciliation and Actions documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "trees-safety",
    "id": "live-group-trees-safety",
    "book": "trees",
    "label": "Disposal and Limits",
    "icon": "tabler-shield-check",
    "description": "Disposal and Limits documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "views-formats",
    "id": "live-group-views-formats",
    "book": "views",
    "label": "Formats and Rendering",
    "icon": "tabler-template",
    "description": "Formats and Rendering documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "views-trust",
    "id": "live-group-views-trust",
    "book": "views",
    "label": "Trust and Composition",
    "icon": "tabler-shield-lock",
    "description": "Trust and Composition documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "views-runtime",
    "id": "live-group-views-runtime",
    "book": "views",
    "label": "Modules, Caches, and Diagnostics",
    "icon": "tabler-dashboard",
    "description": "Modules, Caches, and Diagnostics documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "browser-runtime",
    "id": "live-group-browser-runtime",
    "book": "browser",
    "label": "Runtime and Ownership",
    "icon": "tabler-browser",
    "description": "Runtime and Ownership documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "browser-patches",
    "id": "live-group-browser-patches",
    "book": "browser",
    "label": "DOM and Patch Pipeline",
    "icon": "tabler-git-merge",
    "description": "DOM and Patch Pipeline documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "browser-operations",
    "id": "live-group-browser-operations",
    "book": "browser",
    "label": "Commands and Operations",
    "icon": "tabler-terminal-2",
    "description": "Commands and Operations documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "browser-resilience",
    "id": "live-group-browser-resilience",
    "book": "browser",
    "label": "Resilience and Cleanup",
    "icon": "tabler-shield-check",
    "description": "Resilience and Cleanup documentation for RawNode Live.",
    "order": 40
  },
  {
    "key": "reactive-ownership",
    "id": "live-group-reactive-ownership",
    "book": "reactive",
    "label": "Ownership",
    "icon": "tabler-fingerprint",
    "description": "Ownership documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "reactive-patterns",
    "id": "live-group-reactive-patterns",
    "book": "reactive",
    "label": "Hybrid Patterns",
    "icon": "tabler-activity",
    "description": "Hybrid Patterns documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "reactive-tutorial",
    "id": "live-group-reactive-tutorial",
    "book": "reactive",
    "label": "Tutorial",
    "icon": "tabler-layout-kanban",
    "description": "Tutorial documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "page-routing",
    "id": "live-group-page-routing",
    "book": "full-page",
    "label": "Routing and Rendering",
    "icon": "tabler-route",
    "description": "Routing and Rendering documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "page-sdspa",
    "id": "live-group-page-sdspa",
    "book": "full-page",
    "label": "SDSPA Integration",
    "icon": "tabler-app-window",
    "description": "SDSPA Integration documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "page-validation",
    "id": "live-group-page-validation",
    "book": "full-page",
    "label": "Errors and Validation",
    "icon": "tabler-checkup-list",
    "description": "Errors and Validation documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "protocol-contract",
    "id": "live-group-protocol-contract",
    "book": "protocol",
    "label": "Protocol Contract",
    "icon": "tabler-code",
    "description": "Protocol Contract documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "delivery-correctness",
    "id": "live-group-delivery-correctness",
    "book": "protocol",
    "label": "Delivery Correctness",
    "icon": "tabler-shield-check",
    "description": "Delivery Correctness documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "protocol-recovery",
    "id": "live-group-protocol-recovery",
    "book": "protocol",
    "label": "Scheduling and Recovery",
    "icon": "tabler-refresh",
    "description": "Scheduling and Recovery documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "state-stores",
    "id": "live-group-state-stores",
    "book": "state-cluster",
    "label": "State Stores",
    "icon": "tabler-database",
    "description": "State Stores documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "rooms-presence",
    "id": "live-group-rooms-presence",
    "book": "state-cluster",
    "label": "Rooms and Presence",
    "icon": "tabler-users-group",
    "description": "Rooms and Presence documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "cluster-fanout",
    "id": "live-group-cluster-fanout",
    "book": "state-cluster",
    "label": "Cluster Fanout",
    "icon": "tabler-network",
    "description": "Cluster Fanout documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "cluster-roadmap",
    "id": "live-group-cluster-roadmap",
    "book": "state-cluster",
    "label": "Distributed Roadmap",
    "icon": "tabler-road",
    "description": "Distributed Roadmap documentation for RawNode Live.",
    "order": 40
  },
  {
    "key": "live-security",
    "id": "live-group-live-security",
    "book": "security-integrations",
    "label": "Live Security",
    "icon": "tabler-shield-lock",
    "description": "Live Security documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "provider-integration",
    "id": "live-group-provider-integration",
    "book": "security-integrations",
    "label": "Provider and Transport Integration",
    "icon": "tabler-plug-connected",
    "description": "Provider and Transport Integration documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "ecosystem-integration",
    "id": "live-group-ecosystem-integration",
    "book": "security-integrations",
    "label": "Data and Operations Integration",
    "icon": "tabler-box-multiple",
    "description": "Data and Operations Integration documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "studio-model",
    "id": "live-group-studio-model",
    "book": "studio",
    "label": "Studio Model",
    "icon": "tabler-tools",
    "description": "Studio Model documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "studio-authoring",
    "id": "live-group-studio-authoring",
    "book": "studio",
    "label": "Authoring and Testing",
    "icon": "tabler-test-pipe",
    "description": "Authoring and Testing documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "studio-operations",
    "id": "live-group-studio-operations",
    "book": "studio",
    "label": "Diagnostics and CI",
    "icon": "tabler-dashboard",
    "description": "Diagnostics and CI documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "production-configuration",
    "id": "live-group-production-configuration",
    "book": "production",
    "label": "Configuration and Boot",
    "icon": "tabler-settings-code",
    "description": "Configuration and Boot documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "production-observability",
    "id": "live-group-production-observability",
    "book": "production",
    "label": "Health and Capacity",
    "icon": "tabler-chart-histogram",
    "description": "Health and Capacity documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "production-runbooks",
    "id": "live-group-production-runbooks",
    "book": "production",
    "label": "Failure Runbooks",
    "icon": "tabler-lifebuoy",
    "description": "Failure Runbooks documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "production-release",
    "id": "live-group-production-release",
    "book": "production",
    "label": "Certification and Release",
    "icon": "tabler-rocket",
    "description": "Certification and Release documentation for RawNode Live.",
    "order": 40
  },
  {
    "key": "cookbook-core",
    "id": "live-group-cookbook-core",
    "book": "cookbook-applications",
    "label": "Core Recipes",
    "icon": "tabler-chef-hat",
    "description": "Core Recipes documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "cookbook-platform",
    "id": "live-group-cookbook-platform",
    "book": "cookbook-applications",
    "label": "Platform Recipes",
    "icon": "tabler-apps",
    "description": "Platform Recipes documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "applications",
    "id": "live-group-applications",
    "book": "cookbook-applications",
    "label": "Complete Applications",
    "icon": "tabler-layout-dashboard",
    "description": "Complete Applications documentation for RawNode Live.",
    "order": 30
  },
  {
    "key": "internals-runtime",
    "id": "live-group-internals-runtime",
    "book": "internals-reference",
    "label": "Runtime Internals",
    "icon": "tabler-hierarchy-3",
    "description": "Runtime Internals documentation for RawNode Live.",
    "order": 10
  },
  {
    "key": "internals-platform",
    "id": "live-group-internals-platform",
    "book": "internals-reference",
    "label": "Platform Internals",
    "icon": "tabler-code",
    "description": "Platform Internals documentation for RawNode Live.",
    "order": 20
  },
  {
    "key": "generated-reference",
    "id": "live-group-generated-reference",
    "book": "internals-reference",
    "label": "Generated Reference",
    "icon": "tabler-braces",
    "description": "Generated Reference documentation for RawNode Live.",
    "order": 30
  }
]);
export const LIVE_DOCS_PAGES = deepFreeze([
  {
    "chapter": 1,
    "id": "live-index",
    "slug": "index",
    "path": "",
    "method": "index",
    "routeName": "index",
    "view": "docs.live.index",
    "source": "resources/views/docs/live/index.md",
    "docPath": "live",
    "title": "RawNode Live",
    "label": "RawNode Live",
    "book": "start",
    "group": "start-first-success",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-rocket",
    "description": "RawNode Live for RawNode Live.",
    "keywords": [
      "start",
      "start first success",
      "rawnode live"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 2,
    "id": "live-quick-start",
    "slug": "quick-start",
    "path": "quick-start",
    "method": "quickStart",
    "routeName": "quick-start",
    "view": "docs.live.quick-start",
    "source": "resources/views/docs/live/quick-start.md",
    "docPath": "live/quick-start",
    "title": "60-Second Quick Start",
    "label": "60-Second Quick Start",
    "book": "start",
    "group": "start-first-success",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-rocket",
    "description": "60-Second Quick Start for RawNode Live.",
    "keywords": [
      "start",
      "start first success",
      "60-second quick start"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 3,
    "id": "live-installation",
    "slug": "installation",
    "path": "installation",
    "method": "installation",
    "routeName": "installation",
    "view": "docs.live.installation",
    "source": "resources/views/docs/live/installation.md",
    "docPath": "live/installation",
    "title": "Requirements and Installation",
    "label": "Requirements and Installation",
    "book": "start",
    "group": "start-first-success",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-rocket",
    "description": "Requirements and Installation for RawNode Live.",
    "keywords": [
      "start",
      "start first success",
      "requirements and installation"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 4,
    "id": "live-setup",
    "slug": "setup",
    "path": "setup",
    "method": "setup",
    "routeName": "setup",
    "view": "docs.live.setup",
    "source": "resources/views/docs/live/setup.md",
    "docPath": "live/setup",
    "title": "Provider, Browser Asset, and Import-Map Setup",
    "label": "Provider, Browser Asset, and Import-Map Setup",
    "book": "start",
    "group": "start-first-success",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-rocket",
    "description": "Provider, Browser Asset, and Import-Map Setup for RawNode Live.",
    "keywords": [
      "start",
      "start first success",
      "provider, browser asset, and import-map setup"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 5,
    "id": "live-first-counter",
    "slug": "first-counter",
    "path": "first-counter",
    "method": "firstCounter",
    "routeName": "first-counter",
    "view": "docs.live.first-counter",
    "source": "resources/views/docs/live/first-counter.md",
    "docPath": "live/first-counter",
    "title": "Your First Counter",
    "label": "Your First Counter",
    "book": "start",
    "group": "start-first-success",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-rocket",
    "description": "Your First Counter for RawNode Live.",
    "keywords": [
      "start",
      "start first success",
      "your first counter"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 6,
    "id": "live-first-route-view",
    "slug": "first-route-view",
    "path": "first-route-view",
    "method": "firstRouteView",
    "routeName": "first-route-view",
    "view": "docs.live.first-route-view",
    "source": "resources/views/docs/live/first-route-view.md",
    "docPath": "live/first-route-view",
    "title": "Your First Live Route and View",
    "label": "Your First Live Route and View",
    "book": "start",
    "group": "start-first-success",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-rocket",
    "description": "Your First Live Route and View for RawNode Live.",
    "keywords": [
      "start",
      "start first success",
      "your first live route and view"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 7,
    "id": "live-run-and-verify",
    "slug": "run-and-verify",
    "path": "run-and-verify",
    "method": "runAndVerify",
    "routeName": "run-and-verify",
    "view": "docs.live.run-and-verify",
    "source": "resources/views/docs/live/run-and-verify.md",
    "docPath": "live/run-and-verify",
    "title": "Run and Verify",
    "label": "Run and Verify",
    "book": "start",
    "group": "start-orientation",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-rocket",
    "description": "Run and Verify for RawNode Live.",
    "keywords": [
      "start",
      "start orientation",
      "run and verify"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 8,
    "id": "live-next-steps",
    "slug": "next-steps",
    "path": "next-steps",
    "method": "nextSteps",
    "routeName": "next-steps",
    "view": "docs.live.next-steps",
    "source": "resources/views/docs/live/next-steps.md",
    "docPath": "live/next-steps",
    "title": "Project Conventions and Next Learning Paths",
    "label": "Project Conventions and Next Learning Paths",
    "book": "start",
    "group": "start-orientation",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-rocket",
    "description": "Project Conventions and Next Learning Paths for RawNode Live.",
    "keywords": [
      "start",
      "start orientation",
      "project conventions and next learning paths"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 9,
    "id": "live-learn",
    "slug": "learn",
    "path": "learn",
    "method": "learn",
    "routeName": "learn",
    "view": "docs.live.learn",
    "source": "resources/views/docs/live/learn.md",
    "docPath": "live/learn",
    "title": "Tutorial Overview and Final Architecture",
    "label": "Tutorial Overview and Final Architecture",
    "book": "tutorial",
    "group": "tutorial-foundation",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-school",
    "description": "Tutorial Overview and Final Architecture for RawNode Live.",
    "keywords": [
      "tutorial",
      "tutorial foundation",
      "tutorial overview and final architecture"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/LiveProps.js",
      "src/components/LiveForm.js",
      "src/components/LiveComponentTreeRegistry.js",
      "src/pages/LivePageRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 10,
    "id": "live-learn-project-structure",
    "slug": "learn/project-structure",
    "path": "learn/project-structure",
    "method": "learnProjectStructure",
    "routeName": "learn.project-structure",
    "view": "docs.live.learn.project-structure",
    "source": "resources/views/docs/live/learn/project-structure.md",
    "docPath": "live/learn/project-structure",
    "title": "Project Structure",
    "label": "Project Structure",
    "book": "tutorial",
    "group": "tutorial-foundation",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-school",
    "description": "Project Structure for RawNode Live.",
    "keywords": [
      "tutorial",
      "tutorial foundation",
      "project structure"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/LiveProps.js",
      "src/components/LiveForm.js",
      "src/components/LiveComponentTreeRegistry.js",
      "src/pages/LivePageRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 11,
    "id": "live-learn-initial-rendering",
    "slug": "learn/initial-rendering",
    "path": "learn/initial-rendering",
    "method": "learnInitialRendering",
    "routeName": "learn.initial-rendering",
    "view": "docs.live.learn.initial-rendering",
    "source": "resources/views/docs/live/learn/initial-rendering.md",
    "docPath": "live/learn/initial-rendering",
    "title": "Counter and Initial Rendering",
    "label": "Counter and Initial Rendering",
    "book": "tutorial",
    "group": "tutorial-foundation",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-school",
    "description": "Counter and Initial Rendering for RawNode Live.",
    "keywords": [
      "tutorial",
      "tutorial foundation",
      "counter and initial rendering"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/LiveProps.js",
      "src/components/LiveForm.js",
      "src/components/LiveComponentTreeRegistry.js",
      "src/pages/LivePageRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 12,
    "id": "live-learn-typed-props-actions",
    "slug": "learn/typed-props-actions",
    "path": "learn/typed-props-actions",
    "method": "learnTypedPropsActions",
    "routeName": "learn.typed-props-actions",
    "view": "docs.live.learn.typed-props-actions",
    "source": "resources/views/docs/live/learn/typed-props-actions.md",
    "docPath": "live/learn/typed-props-actions",
    "title": "Typed Props and Explicit Actions",
    "label": "Typed Props and Explicit Actions",
    "book": "tutorial",
    "group": "tutorial-capabilities",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-school",
    "description": "Typed Props and Explicit Actions for RawNode Live.",
    "keywords": [
      "tutorial",
      "tutorial capabilities",
      "typed props and explicit actions"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/LiveProps.js",
      "src/components/LiveForm.js",
      "src/components/LiveComponentTreeRegistry.js",
      "src/pages/LivePageRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 13,
    "id": "live-learn-forms-validation",
    "slug": "learn/forms-validation",
    "path": "learn/forms-validation",
    "method": "learnFormsValidation",
    "routeName": "learn.forms-validation",
    "view": "docs.live.learn.forms-validation",
    "source": "resources/views/docs/live/learn/forms-validation.md",
    "docPath": "live/learn/forms-validation",
    "title": "Form State and Validation",
    "label": "Form State and Validation",
    "book": "tutorial",
    "group": "tutorial-capabilities",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-school",
    "description": "Form State and Validation for RawNode Live.",
    "keywords": [
      "tutorial",
      "tutorial capabilities",
      "form state and validation"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/LiveProps.js",
      "src/components/LiveForm.js",
      "src/components/LiveComponentTreeRegistry.js",
      "src/pages/LivePageRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 14,
    "id": "live-learn-component-trees",
    "slug": "learn/component-trees",
    "path": "learn/component-trees",
    "method": "learnComponentTrees",
    "routeName": "learn.component-trees",
    "view": "docs.live.learn.component-trees",
    "source": "resources/views/docs/live/learn/component-trees.md",
    "docPath": "live/learn/component-trees",
    "title": "Nested Component Trees",
    "label": "Nested Component Trees",
    "book": "tutorial",
    "group": "tutorial-capabilities",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-school",
    "description": "Nested Component Trees for RawNode Live.",
    "keywords": [
      "tutorial",
      "tutorial capabilities",
      "nested component trees"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/LiveProps.js",
      "src/components/LiveForm.js",
      "src/components/LiveComponentTreeRegistry.js",
      "src/pages/LivePageRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 15,
    "id": "live-learn-persistent-state",
    "slug": "learn/persistent-state",
    "path": "learn/persistent-state",
    "method": "learnPersistentState",
    "routeName": "learn.persistent-state",
    "view": "docs.live.learn.persistent-state",
    "source": "resources/views/docs/live/learn/persistent-state.md",
    "docPath": "live/learn/persistent-state",
    "title": "Persistent State",
    "label": "Persistent State",
    "book": "tutorial",
    "group": "tutorial-capabilities",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-school",
    "description": "Persistent State for RawNode Live.",
    "keywords": [
      "tutorial",
      "tutorial capabilities",
      "persistent state"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/LiveProps.js",
      "src/components/LiveForm.js",
      "src/components/LiveComponentTreeRegistry.js",
      "src/pages/LivePageRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 16,
    "id": "live-learn-rooms-broadcasts",
    "slug": "learn/rooms-broadcasts",
    "path": "learn/rooms-broadcasts",
    "method": "learnRoomsBroadcasts",
    "routeName": "learn.rooms-broadcasts",
    "view": "docs.live.learn.rooms-broadcasts",
    "source": "resources/views/docs/live/learn/rooms-broadcasts.md",
    "docPath": "live/learn/rooms-broadcasts",
    "title": "Rooms and Broadcasts",
    "label": "Rooms and Broadcasts",
    "book": "tutorial",
    "group": "tutorial-capabilities",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-school",
    "description": "Rooms and Broadcasts for RawNode Live.",
    "keywords": [
      "tutorial",
      "tutorial capabilities",
      "rooms and broadcasts"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/LiveProps.js",
      "src/components/LiveForm.js",
      "src/components/LiveComponentTreeRegistry.js",
      "src/pages/LivePageRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 17,
    "id": "live-learn-hybrid-full-page-sdspa",
    "slug": "learn/hybrid-full-page-sdspa",
    "path": "learn/hybrid-full-page-sdspa",
    "method": "learnHybridFullPageSdspa",
    "routeName": "learn.hybrid-full-page-sdspa",
    "view": "docs.live.learn.hybrid-full-page-sdspa",
    "source": "resources/views/docs/live/learn/hybrid-full-page-sdspa.md",
    "docPath": "live/learn/hybrid-full-page-sdspa",
    "title": "Hybrid Reactive, Full-Page Live, and SDSPA",
    "label": "Hybrid Reactive, Full-Page Live, and SDSPA",
    "book": "tutorial",
    "group": "tutorial-capabilities",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-school",
    "description": "Hybrid Reactive, Full-Page Live, and SDSPA for RawNode Live.",
    "keywords": [
      "tutorial",
      "tutorial capabilities",
      "hybrid reactive, full-page live, and sdspa"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/LiveProps.js",
      "src/components/LiveForm.js",
      "src/components/LiveComponentTreeRegistry.js",
      "src/pages/LivePageRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 18,
    "id": "live-learn-testing-deployment",
    "slug": "learn/testing-deployment",
    "path": "learn/testing-deployment",
    "method": "learnTestingDeployment",
    "routeName": "learn.testing-deployment",
    "view": "docs.live.learn.testing-deployment",
    "source": "resources/views/docs/live/learn/testing-deployment.md",
    "docPath": "live/learn/testing-deployment",
    "title": "Testing, Diagnostics, and Production Deployment",
    "label": "Testing, Diagnostics, and Production Deployment",
    "book": "tutorial",
    "group": "tutorial-release",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-school",
    "description": "Testing, Diagnostics, and Production Deployment for RawNode Live.",
    "keywords": [
      "tutorial",
      "tutorial release",
      "testing, diagnostics, and production deployment"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/LiveProps.js",
      "src/components/LiveForm.js",
      "src/components/LiveComponentTreeRegistry.js",
      "src/pages/LivePageRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 19,
    "id": "live-concepts",
    "slug": "concepts",
    "path": "concepts",
    "method": "concepts",
    "routeName": "concepts",
    "view": "docs.live.concepts",
    "source": "resources/views/docs/live/concepts.md",
    "docPath": "live/concepts",
    "title": "RawNode Live Architecture",
    "label": "RawNode Live Architecture",
    "book": "concepts",
    "group": "concepts-authority",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-brain",
    "description": "RawNode Live Architecture for RawNode Live.",
    "keywords": [
      "concepts",
      "concepts authority",
      "rawnode live architecture"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveRuntime.js",
      "src/protocol/LiveProtocol.js",
      "src/components/LiveComponent.js",
      "src/vnext/delivery/LiveOperationLedger.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 20,
    "id": "live-concepts-server-authoritative-model",
    "slug": "concepts/server-authoritative-model",
    "path": "concepts/server-authoritative-model",
    "method": "conceptsServerAuthoritativeModel",
    "routeName": "concepts.server-authoritative-model",
    "view": "docs.live.concepts.server-authoritative-model",
    "source": "resources/views/docs/live/concepts/server-authoritative-model.md",
    "docPath": "live/concepts/server-authoritative-model",
    "title": "The Server-Authoritative Model",
    "label": "The Server-Authoritative Model",
    "book": "concepts",
    "group": "concepts-authority",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-brain",
    "description": "The Server-Authoritative Model for RawNode Live.",
    "keywords": [
      "concepts",
      "concepts authority",
      "the server-authoritative model"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveRuntime.js",
      "src/protocol/LiveProtocol.js",
      "src/components/LiveComponent.js",
      "src/vnext/delivery/LiveOperationLedger.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 21,
    "id": "live-concepts-runtime-ownership",
    "slug": "concepts/runtime-ownership",
    "path": "concepts/runtime-ownership",
    "method": "conceptsRuntimeOwnership",
    "routeName": "concepts.runtime-ownership",
    "view": "docs.live.concepts.runtime-ownership",
    "source": "resources/views/docs/live/concepts/runtime-ownership.md",
    "docPath": "live/concepts/runtime-ownership",
    "title": "Runtime Ownership",
    "label": "Runtime Ownership",
    "book": "concepts",
    "group": "concepts-authority",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-brain",
    "description": "Runtime Ownership for RawNode Live.",
    "keywords": [
      "concepts",
      "concepts authority",
      "runtime ownership"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveRuntime.js",
      "src/protocol/LiveProtocol.js",
      "src/components/LiveComponent.js",
      "src/vnext/delivery/LiveOperationLedger.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 22,
    "id": "live-concepts-identity",
    "slug": "concepts/identity",
    "path": "concepts/identity",
    "method": "conceptsIdentity",
    "routeName": "concepts.identity",
    "view": "docs.live.concepts.identity",
    "source": "resources/views/docs/live/concepts/identity.md",
    "docPath": "live/concepts/identity",
    "title": "Component, Connection, User, and Tenant Identity",
    "label": "Component, Connection, User, and Tenant Identity",
    "book": "concepts",
    "group": "concepts-correctness",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-brain",
    "description": "Component, Connection, User, and Tenant Identity for RawNode Live.",
    "keywords": [
      "concepts",
      "concepts correctness",
      "component, connection, user, and tenant identity"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveRuntime.js",
      "src/protocol/LiveProtocol.js",
      "src/components/LiveComponent.js",
      "src/vnext/delivery/LiveOperationLedger.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 23,
    "id": "live-concepts-state-revisions-snapshots",
    "slug": "concepts/state-revisions-snapshots",
    "path": "concepts/state-revisions-snapshots",
    "method": "conceptsStateRevisionsSnapshots",
    "routeName": "concepts.state-revisions-snapshots",
    "view": "docs.live.concepts.state-revisions-snapshots",
    "source": "resources/views/docs/live/concepts/state-revisions-snapshots.md",
    "docPath": "live/concepts/state-revisions-snapshots",
    "title": "State, Revisions, and Signed Snapshots",
    "label": "State, Revisions, and Signed Snapshots",
    "book": "concepts",
    "group": "concepts-correctness",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-brain",
    "description": "State, Revisions, and Signed Snapshots for RawNode Live.",
    "keywords": [
      "concepts",
      "concepts correctness",
      "state, revisions, and signed snapshots"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveRuntime.js",
      "src/protocol/LiveProtocol.js",
      "src/components/LiveComponent.js",
      "src/vnext/delivery/LiveOperationLedger.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 24,
    "id": "live-concepts-initial-rendering",
    "slug": "concepts/initial-rendering",
    "path": "concepts/initial-rendering",
    "method": "conceptsInitialRendering",
    "routeName": "concepts.initial-rendering",
    "view": "docs.live.concepts.initial-rendering",
    "source": "resources/views/docs/live/concepts/initial-rendering.md",
    "docPath": "live/concepts/initial-rendering",
    "title": "Initial HTTP Rendering and Progressive Enhancement",
    "label": "Initial HTTP Rendering and Progressive Enhancement",
    "book": "concepts",
    "group": "concepts-correctness",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-brain",
    "description": "Initial HTTP Rendering and Progressive Enhancement for RawNode Live.",
    "keywords": [
      "concepts",
      "concepts correctness",
      "initial http rendering and progressive enhancement"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveRuntime.js",
      "src/protocol/LiveProtocol.js",
      "src/components/LiveComponent.js",
      "src/vnext/delivery/LiveOperationLedger.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 25,
    "id": "live-concepts-execution-delivery",
    "slug": "concepts/execution-delivery",
    "path": "concepts/execution-delivery",
    "method": "conceptsExecutionDelivery",
    "routeName": "concepts.execution-delivery",
    "view": "docs.live.concepts.execution-delivery",
    "source": "resources/views/docs/live/concepts/execution-delivery.md",
    "docPath": "live/concepts/execution-delivery",
    "title": "Execution, Delivery, and Canonical Results",
    "label": "Execution, Delivery, and Canonical Results",
    "book": "concepts",
    "group": "concepts-correctness",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-brain",
    "description": "Execution, Delivery, and Canonical Results for RawNode Live.",
    "keywords": [
      "concepts",
      "concepts correctness",
      "execution, delivery, and canonical results"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveRuntime.js",
      "src/protocol/LiveProtocol.js",
      "src/components/LiveComponent.js",
      "src/vnext/delivery/LiveOperationLedger.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 26,
    "id": "live-concepts-guarantees",
    "slug": "concepts/guarantees",
    "path": "concepts/guarantees",
    "method": "conceptsGuarantees",
    "routeName": "concepts.guarantees",
    "view": "docs.live.concepts.guarantees",
    "source": "resources/views/docs/live/concepts/guarantees.md",
    "docPath": "live/concepts/guarantees",
    "title": "Choosing Live, Reactive, View, and SDSPA — Guarantees and Non-Guarantees",
    "label": "Choosing Live, Reactive, View, and SDSPA — Guarantees and Non-Guarantees",
    "book": "concepts",
    "group": "concepts-selection",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-brain",
    "description": "Choosing Live, Reactive, View, and SDSPA — Guarantees and Non-Guarantees for RawNode Live.",
    "keywords": [
      "concepts",
      "concepts selection",
      "choosing live, reactive, view, and sdspa — guarantees and non-guarantees"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-runtime",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveRuntime.js",
      "src/protocol/LiveProtocol.js",
      "src/components/LiveComponent.js",
      "src/vnext/delivery/LiveOperationLedger.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 27,
    "id": "live-components",
    "slug": "components",
    "path": "components",
    "method": "components",
    "routeName": "components",
    "view": "docs.live.components",
    "source": "resources/views/docs/live/components.md",
    "docPath": "live/components",
    "title": "LiveComponent",
    "label": "LiveComponent",
    "book": "components",
    "group": "components-definition",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-components",
    "description": "LiveComponent for RawNode Live.",
    "keywords": [
      "components",
      "components definition",
      "livecomponent"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-components",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/ComponentRegistry.js",
      "src/components/LiveComponentTreeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 28,
    "id": "live-components-registration-discovery",
    "slug": "components/registration-discovery",
    "path": "components/registration-discovery",
    "method": "componentsRegistrationDiscovery",
    "routeName": "components.registration-discovery",
    "view": "docs.live.components.registration-discovery",
    "source": "resources/views/docs/live/components/registration-discovery.md",
    "docPath": "live/components/registration-discovery",
    "title": "Registration, Discovery, Naming, and Aliases",
    "label": "Registration, Discovery, Naming, and Aliases",
    "book": "components",
    "group": "components-definition",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-components",
    "description": "Registration, Discovery, Naming, and Aliases for RawNode Live.",
    "keywords": [
      "components",
      "components definition",
      "registration, discovery, naming, and aliases"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-components",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/ComponentRegistry.js",
      "src/components/LiveComponentTreeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 29,
    "id": "live-components-identity-keys",
    "slug": "components/identity-keys",
    "path": "components/identity-keys",
    "method": "componentsIdentityKeys",
    "routeName": "components.identity-keys",
    "view": "docs.live.components.identity-keys",
    "source": "resources/views/docs/live/components/identity-keys.md",
    "docPath": "live/components/identity-keys",
    "title": "Component Identity and Stable Keys",
    "label": "Component Identity and Stable Keys",
    "book": "components",
    "group": "components-definition",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-components",
    "description": "Component Identity and Stable Keys for RawNode Live.",
    "keywords": [
      "components",
      "components definition",
      "component identity and stable keys"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-components",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/ComponentRegistry.js",
      "src/components/LiveComponentTreeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 30,
    "id": "live-components-state-instance-data",
    "slug": "components/state-instance-data",
    "path": "components/state-instance-data",
    "method": "componentsStateInstanceData",
    "routeName": "components.state-instance-data",
    "view": "docs.live.components.state-instance-data",
    "source": "resources/views/docs/live/components/state-instance-data.md",
    "docPath": "live/components/state-instance-data",
    "title": "Serializable State and Server-Only Instance Data",
    "label": "Serializable State and Server-Only Instance Data",
    "book": "components",
    "group": "components-definition",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-components",
    "description": "Serializable State and Server-Only Instance Data for RawNode Live.",
    "keywords": [
      "components",
      "components definition",
      "serializable state and server-only instance data"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-components",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/ComponentRegistry.js",
      "src/components/LiveComponentTreeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 31,
    "id": "live-components-mount-boot",
    "slug": "components/mount-boot",
    "path": "components/mount-boot",
    "method": "componentsMountBoot",
    "routeName": "components.mount-boot",
    "view": "docs.live.components.mount-boot",
    "source": "resources/views/docs/live/components/mount-boot.md",
    "docPath": "live/components/mount-boot",
    "title": "Mounting and Boot",
    "label": "Mounting and Boot",
    "book": "components",
    "group": "components-lifecycle",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-components",
    "description": "Mounting and Boot for RawNode Live.",
    "keywords": [
      "components",
      "components lifecycle",
      "mounting and boot"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-components",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/ComponentRegistry.js",
      "src/components/LiveComponentTreeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 32,
    "id": "live-components-hydration-restoration",
    "slug": "components/hydration-restoration",
    "path": "components/hydration-restoration",
    "method": "componentsHydrationRestoration",
    "routeName": "components.hydration-restoration",
    "view": "docs.live.components.hydration-restoration",
    "source": "resources/views/docs/live/components/hydration-restoration.md",
    "docPath": "live/components/hydration-restoration",
    "title": "Hydration and Restoration",
    "label": "Hydration and Restoration",
    "book": "components",
    "group": "components-lifecycle",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-components",
    "description": "Hydration and Restoration for RawNode Live.",
    "keywords": [
      "components",
      "components lifecycle",
      "hydration and restoration"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-components",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/ComponentRegistry.js",
      "src/components/LiveComponentTreeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 33,
    "id": "live-components-sync-models",
    "slug": "components/sync-models",
    "path": "components/sync-models",
    "method": "componentsSyncModels",
    "routeName": "components.sync-models",
    "view": "docs.live.components.sync-models",
    "source": "resources/views/docs/live/components/sync-models.md",
    "docPath": "live/components/sync-models",
    "title": "Sync Allowlists and Model Synchronization",
    "label": "Sync Allowlists and Model Synchronization",
    "book": "components",
    "group": "components-lifecycle",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-components",
    "description": "Sync Allowlists and Model Synchronization for RawNode Live.",
    "keywords": [
      "components",
      "components lifecycle",
      "sync allowlists and model synchronization"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-components",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/ComponentRegistry.js",
      "src/components/LiveComponentTreeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 34,
    "id": "live-components-rendering-hooks",
    "slug": "components/rendering-hooks",
    "path": "components/rendering-hooks",
    "method": "componentsRenderingHooks",
    "routeName": "components.rendering-hooks",
    "view": "docs.live.components.rendering-hooks",
    "source": "resources/views/docs/live/components/rendering-hooks.md",
    "docPath": "live/components/rendering-hooks",
    "title": "Rendering, renderInner(), and Rendering Hooks",
    "label": "Rendering, renderInner(), and Rendering Hooks",
    "book": "components",
    "group": "components-lifecycle",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-components",
    "description": "Rendering, renderInner(), and Rendering Hooks for RawNode Live.",
    "keywords": [
      "components",
      "components lifecycle",
      "rendering, renderinner(), and rendering hooks"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-components",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/ComponentRegistry.js",
      "src/components/LiveComponentTreeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 35,
    "id": "live-components-lifecycle-errors",
    "slug": "components/lifecycle-errors",
    "path": "components/lifecycle-errors",
    "method": "componentsLifecycleErrors",
    "routeName": "components.lifecycle-errors",
    "view": "docs.live.components.lifecycle-errors",
    "source": "resources/views/docs/live/components/lifecycle-errors.md",
    "docPath": "live/components/lifecycle-errors",
    "title": "Lifecycle Ordering, Errors, and Exceptions",
    "label": "Lifecycle Ordering, Errors, and Exceptions",
    "book": "components",
    "group": "components-safety",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-components",
    "description": "Lifecycle Ordering, Errors, and Exceptions for RawNode Live.",
    "keywords": [
      "components",
      "components safety",
      "lifecycle ordering, errors, and exceptions"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-components",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/ComponentRegistry.js",
      "src/components/LiveComponentTreeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 36,
    "id": "live-components-disposal-testing",
    "slug": "components/disposal-testing",
    "path": "components/disposal-testing",
    "method": "componentsDisposalTesting",
    "routeName": "components.disposal-testing",
    "view": "docs.live.components.disposal-testing",
    "source": "resources/views/docs/live/components/disposal-testing.md",
    "docPath": "live/components/disposal-testing",
    "title": "Unmount, Dispose, Resource Ownership, and Isolation Tests",
    "label": "Unmount, Dispose, Resource Ownership, and Isolation Tests",
    "book": "components",
    "group": "components-safety",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-components",
    "description": "Unmount, Dispose, Resource Ownership, and Isolation Tests for RawNode Live.",
    "keywords": [
      "components",
      "components safety",
      "unmount, dispose, resource ownership, and isolation tests"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-components",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponent.js",
      "src/components/ComponentRegistry.js",
      "src/components/LiveComponentTreeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 37,
    "id": "live-props-actions",
    "slug": "props-actions",
    "path": "props-actions",
    "method": "propsActions",
    "routeName": "props-actions",
    "view": "docs.live.props-actions",
    "source": "resources/views/docs/live/props-actions.md",
    "docPath": "live/props-actions",
    "title": "Typed Props, Actions, Forms, and Application Data",
    "label": "Typed Props, Actions, Forms, and Application Data",
    "book": "props-actions",
    "group": "props-contracts",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "Typed Props, Actions, Forms, and Application Data for RawNode Live.",
    "keywords": [
      "props actions",
      "props contracts",
      "typed props, actions, forms, and application data"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 38,
    "id": "live-props-actions-typed-props",
    "slug": "props-actions/typed-props",
    "path": "props-actions/typed-props",
    "method": "propsActionsTypedProps",
    "routeName": "props-actions.typed-props",
    "view": "docs.live.props-actions.typed-props",
    "source": "resources/views/docs/live/props-actions/typed-props.md",
    "docPath": "live/props-actions/typed-props",
    "title": "Types, Defaults, Coercion, Aliases, and Nullability",
    "label": "Types, Defaults, Coercion, Aliases, and Nullability",
    "book": "props-actions",
    "group": "props-contracts",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "Types, Defaults, Coercion, Aliases, and Nullability for RawNode Live.",
    "keywords": [
      "props actions",
      "props contracts",
      "types, defaults, coercion, aliases, and nullability"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 39,
    "id": "live-props-actions-prop-classification",
    "slug": "props-actions/prop-classification",
    "path": "props-actions/prop-classification",
    "method": "propsActionsPropClassification",
    "routeName": "props-actions.prop-classification",
    "view": "docs.live.props-actions.prop-classification",
    "source": "resources/views/docs/live/props-actions/prop-classification.md",
    "docPath": "live/props-actions/prop-classification",
    "title": "Sensitive, Exposed, Immutable, and Modelable Props",
    "label": "Sensitive, Exposed, Immutable, and Modelable Props",
    "book": "props-actions",
    "group": "props-contracts",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "Sensitive, Exposed, Immutable, and Modelable Props for RawNode Live.",
    "keywords": [
      "props actions",
      "props contracts",
      "sensitive, exposed, immutable, and modelable props"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 40,
    "id": "live-props-actions-limits-reconciliation",
    "slug": "props-actions/limits-reconciliation",
    "path": "props-actions/limits-reconciliation",
    "method": "propsActionsLimitsReconciliation",
    "routeName": "props-actions.limits-reconciliation",
    "view": "docs.live.props-actions.limits-reconciliation",
    "source": "resources/views/docs/live/props-actions/limits-reconciliation.md",
    "docPath": "live/props-actions/limits-reconciliation",
    "title": "Prop Limits, Unknown-Prop Policies, and Reconciliation",
    "label": "Prop Limits, Unknown-Prop Policies, and Reconciliation",
    "book": "props-actions",
    "group": "props-contracts",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "Prop Limits, Unknown-Prop Policies, and Reconciliation for RawNode Live.",
    "keywords": [
      "props actions",
      "props contracts",
      "prop limits, unknown-prop policies, and reconciliation"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 41,
    "id": "live-props-actions-prop-hooks",
    "slug": "props-actions/prop-hooks",
    "path": "props-actions/prop-hooks",
    "method": "propsActionsPropHooks",
    "routeName": "props-actions.prop-hooks",
    "view": "docs.live.props-actions.prop-hooks",
    "source": "resources/views/docs/live/props-actions/prop-hooks.md",
    "docPath": "live/props-actions/prop-hooks",
    "title": "propsUpdating() and propsUpdated()",
    "label": "propsUpdating() and propsUpdated()",
    "book": "props-actions",
    "group": "props-contracts",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "propsUpdating() and propsUpdated() for RawNode Live.",
    "keywords": [
      "props actions",
      "props contracts",
      "propsupdating() and propsupdated()"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 42,
    "id": "live-props-actions-explicit-actions",
    "slug": "props-actions/explicit-actions",
    "path": "props-actions/explicit-actions",
    "method": "propsActionsExplicitActions",
    "routeName": "props-actions.explicit-actions",
    "view": "docs.live.props-actions.explicit-actions",
    "source": "resources/views/docs/live/props-actions/explicit-actions.md",
    "docPath": "live/props-actions/explicit-actions",
    "title": "Explicit Actions",
    "label": "Explicit Actions",
    "book": "props-actions",
    "group": "actions-execution",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "Explicit Actions for RawNode Live.",
    "keywords": [
      "props actions",
      "actions execution",
      "explicit actions"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 43,
    "id": "live-props-actions-action-definitions",
    "slug": "props-actions/action-definitions",
    "path": "props-actions/action-definitions",
    "method": "propsActionsActionDefinitions",
    "routeName": "props-actions.action-definitions",
    "view": "docs.live.props-actions.action-definitions",
    "source": "resources/views/docs/live/props-actions/action-definitions.md",
    "docPath": "live/props-actions/action-definitions",
    "title": "LiveActionDefinition",
    "label": "LiveActionDefinition",
    "book": "props-actions",
    "group": "actions-execution",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "LiveActionDefinition for RawNode Live.",
    "keywords": [
      "props actions",
      "actions execution",
      "liveactiondefinition"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 44,
    "id": "live-props-actions-middleware-security",
    "slug": "props-actions/middleware-security",
    "path": "props-actions/middleware-security",
    "method": "propsActionsMiddlewareSecurity",
    "routeName": "props-actions.middleware-security",
    "view": "docs.live.props-actions.middleware-security",
    "source": "resources/views/docs/live/props-actions/middleware-security.md",
    "docPath": "live/props-actions/middleware-security",
    "title": "Middleware, Validation, Auth, Ability, and Rate Metadata",
    "label": "Middleware, Validation, Auth, Ability, and Rate Metadata",
    "book": "props-actions",
    "group": "actions-execution",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "Middleware, Validation, Auth, Ability, and Rate Metadata for RawNode Live.",
    "keywords": [
      "props actions",
      "actions execution",
      "middleware, validation, auth, ability, and rate metadata"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 45,
    "id": "live-props-actions-scheduling",
    "slug": "props-actions/scheduling",
    "path": "props-actions/scheduling",
    "method": "propsActionsScheduling",
    "routeName": "props-actions.scheduling",
    "view": "docs.live.props-actions.scheduling",
    "source": "resources/views/docs/live/props-actions/scheduling.md",
    "docPath": "live/props-actions/scheduling",
    "title": "Scheduler Ordering, Deadlines, and Cancellation",
    "label": "Scheduler Ordering, Deadlines, and Cancellation",
    "book": "props-actions",
    "group": "actions-execution",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "Scheduler Ordering, Deadlines, and Cancellation for RawNode Live.",
    "keywords": [
      "props actions",
      "actions execution",
      "scheduler ordering, deadlines, and cancellation"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 46,
    "id": "live-props-actions-loading-ack-ui",
    "slug": "props-actions/loading-ack-ui",
    "path": "props-actions/loading-ack-ui",
    "method": "propsActionsLoadingAckUi",
    "routeName": "props-actions.loading-ack-ui",
    "view": "docs.live.props-actions.loading-ack-ui",
    "source": "resources/views/docs/live/props-actions/loading-ack-ui.md",
    "docPath": "live/props-actions/loading-ack-ui",
    "title": "Loading and Acknowledgement UI",
    "label": "Loading and Acknowledgement UI",
    "book": "props-actions",
    "group": "actions-execution",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "Loading and Acknowledgement UI for RawNode Live.",
    "keywords": [
      "props actions",
      "actions execution",
      "loading and acknowledgement ui"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 47,
    "id": "live-props-actions-forms-validation",
    "slug": "props-actions/forms-validation",
    "path": "props-actions/forms-validation",
    "method": "propsActionsFormsValidation",
    "routeName": "props-actions.forms-validation",
    "view": "docs.live.props-actions.forms-validation",
    "source": "resources/views/docs/live/props-actions/forms-validation.md",
    "docPath": "live/props-actions/forms-validation",
    "title": "LiveForm, Built-In Rules, Error Bags, and Validator Integration",
    "label": "LiveForm, Built-In Rules, Error Bags, and Validator Integration",
    "book": "props-actions",
    "group": "forms-data",
    "order": 110,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "LiveForm, Built-In Rules, Error Bags, and Validator Integration for RawNode Live.",
    "keywords": [
      "props actions",
      "forms data",
      "liveform, built-in rules, error bags, and validator integration"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 48,
    "id": "live-props-actions-rawmongo-persistence",
    "slug": "props-actions/rawmongo-persistence",
    "path": "props-actions/rawmongo-persistence",
    "method": "propsActionsRawmongoPersistence",
    "routeName": "props-actions.rawmongo-persistence",
    "view": "docs.live.props-actions.rawmongo-persistence",
    "source": "resources/views/docs/live/props-actions/rawmongo-persistence.md",
    "docPath": "live/props-actions/rawmongo-persistence",
    "title": "Safe Model Synchronization and RawMongo Persistence Boundaries",
    "label": "Safe Model Synchronization and RawMongo Persistence Boundaries",
    "book": "props-actions",
    "group": "forms-data",
    "order": 120,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "Safe Model Synchronization and RawMongo Persistence Boundaries for RawNode Live.",
    "keywords": [
      "props actions",
      "forms data",
      "safe model synchronization and rawmongo persistence boundaries"
    ],
    "aliases": [],
    "pageType": "integration",
    "owner": "live-actions",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveProps.js",
      "src/components/ActionPolicy.js",
      "src/components/LiveForm.js",
      "src/vnext/delivery/LiveActionScheduler.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 49,
    "id": "live-trees",
    "slug": "trees",
    "path": "trees",
    "method": "trees",
    "routeName": "trees",
    "view": "docs.live.trees",
    "source": "resources/views/docs/live/trees.md",
    "docPath": "live/trees",
    "title": "Component Tree Architecture",
    "label": "Component Tree Architecture",
    "book": "trees",
    "group": "trees-identity",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-hierarchy-3",
    "description": "Component Tree Architecture for RawNode Live.",
    "keywords": [
      "trees",
      "trees identity",
      "component tree architecture"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-trees",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponentTreeRegistry.js",
      "src/components/LiveComponent.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 50,
    "id": "live-trees-identity-keys",
    "slug": "trees/identity-keys",
    "path": "trees/identity-keys",
    "method": "treesIdentityKeys",
    "routeName": "trees.identity-keys",
    "view": "docs.live.trees.identity-keys",
    "source": "resources/views/docs/live/trees/identity-keys.md",
    "docPath": "live/trees/identity-keys",
    "title": "Parent, Child, and Stable-Key Identity",
    "label": "Parent, Child, and Stable-Key Identity",
    "book": "trees",
    "group": "trees-identity",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-hierarchy-3",
    "description": "Parent, Child, and Stable-Key Identity for RawNode Live.",
    "keywords": [
      "trees",
      "trees identity",
      "parent, child, and stable-key identity"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-trees",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponentTreeRegistry.js",
      "src/components/LiveComponent.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 51,
    "id": "live-trees-typed-child-props",
    "slug": "trees/typed-child-props",
    "path": "trees/typed-child-props",
    "method": "treesTypedChildProps",
    "routeName": "trees.typed-child-props",
    "view": "docs.live.trees.typed-child-props",
    "source": "resources/views/docs/live/trees/typed-child-props.md",
    "docPath": "live/trees/typed-child-props",
    "title": "Typed Child Props",
    "label": "Typed Child Props",
    "book": "trees",
    "group": "trees-identity",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-hierarchy-3",
    "description": "Typed Child Props for RawNode Live.",
    "keywords": [
      "trees",
      "trees identity",
      "typed child props"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-trees",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponentTreeRegistry.js",
      "src/components/LiveComponent.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 52,
    "id": "live-trees-reconciliation",
    "slug": "trees/reconciliation",
    "path": "trees/reconciliation",
    "method": "treesReconciliation",
    "routeName": "trees.reconciliation",
    "view": "docs.live.trees.reconciliation",
    "source": "resources/views/docs/live/trees/reconciliation.md",
    "docPath": "live/trees/reconciliation",
    "title": "Parent-to-Child Reconciliation and Local-State Preservation",
    "label": "Parent-to-Child Reconciliation and Local-State Preservation",
    "book": "trees",
    "group": "trees-reconciliation",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-hierarchy-3",
    "description": "Parent-to-Child Reconciliation and Local-State Preservation for RawNode Live.",
    "keywords": [
      "trees",
      "trees reconciliation",
      "parent-to-child reconciliation and local-state preservation"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-trees",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponentTreeRegistry.js",
      "src/components/LiveComponent.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 53,
    "id": "live-trees-child-actions-patches",
    "slug": "trees/child-actions-patches",
    "path": "trees/child-actions-patches",
    "method": "treesChildActionsPatches",
    "routeName": "trees.child-actions-patches",
    "view": "docs.live.trees.child-actions-patches",
    "source": "resources/views/docs/live/trees/child-actions-patches.md",
    "docPath": "live/trees/child-actions-patches",
    "title": "Child Actions and Targeted Child Patches",
    "label": "Child Actions and Targeted Child Patches",
    "book": "trees",
    "group": "trees-reconciliation",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-hierarchy-3",
    "description": "Child Actions and Targeted Child Patches for RawNode Live.",
    "keywords": [
      "trees",
      "trees reconciliation",
      "child actions and targeted child patches"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-trees",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponentTreeRegistry.js",
      "src/components/LiveComponent.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 54,
    "id": "live-trees-reorder-replace-remove",
    "slug": "trees/reorder-replace-remove",
    "path": "trees/reorder-replace-remove",
    "method": "treesReorderReplaceRemove",
    "routeName": "trees.reorder-replace-remove",
    "view": "docs.live.trees.reorder-replace-remove",
    "source": "resources/views/docs/live/trees/reorder-replace-remove.md",
    "docPath": "live/trees/reorder-replace-remove",
    "title": "Reordering, Replacement, and Removal",
    "label": "Reordering, Replacement, and Removal",
    "book": "trees",
    "group": "trees-reconciliation",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-hierarchy-3",
    "description": "Reordering, Replacement, and Removal for RawNode Live.",
    "keywords": [
      "trees",
      "trees reconciliation",
      "reordering, replacement, and removal"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-trees",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponentTreeRegistry.js",
      "src/components/LiveComponent.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 55,
    "id": "live-trees-disposal-boundaries",
    "slug": "trees/disposal-boundaries",
    "path": "trees/disposal-boundaries",
    "method": "treesDisposalBoundaries",
    "routeName": "trees.disposal-boundaries",
    "view": "docs.live.trees.disposal-boundaries",
    "source": "resources/views/docs/live/trees/disposal-boundaries.md",
    "docPath": "live/trees/disposal-boundaries",
    "title": "Recursive Disposal and Communication Boundaries",
    "label": "Recursive Disposal and Communication Boundaries",
    "book": "trees",
    "group": "trees-safety",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-hierarchy-3",
    "description": "Recursive Disposal and Communication Boundaries for RawNode Live.",
    "keywords": [
      "trees",
      "trees safety",
      "recursive disposal and communication boundaries"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-trees",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponentTreeRegistry.js",
      "src/components/LiveComponent.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 56,
    "id": "live-trees-limits-testing",
    "slug": "trees/limits-testing",
    "path": "trees/limits-testing",
    "method": "treesLimitsTesting",
    "routeName": "trees.limits-testing",
    "view": "docs.live.trees.limits-testing",
    "source": "resources/views/docs/live/trees/limits-testing.md",
    "docPath": "live/trees/limits-testing",
    "title": "Tree Limits, Diagnostics, and Testing",
    "label": "Tree Limits, Diagnostics, and Testing",
    "book": "trees",
    "group": "trees-safety",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-hierarchy-3",
    "description": "Tree Limits, Diagnostics, and Testing for RawNode Live.",
    "keywords": [
      "trees",
      "trees safety",
      "tree limits, diagnostics, and testing"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-trees",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/components/LiveComponentTreeRegistry.js",
      "src/components/LiveComponent.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 57,
    "id": "live-views",
    "slug": "views",
    "path": "views",
    "method": "views",
    "routeName": "views",
    "view": "docs.live.views",
    "source": "resources/views/docs/live/views.md",
    "docPath": "live/views",
    "title": "Live View Architecture",
    "label": "Live View Architecture",
    "book": "views",
    "group": "views-formats",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-template",
    "description": "Live View Architecture for RawNode Live.",
    "keywords": [
      "views",
      "views formats",
      "live view architecture"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-views",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/views/LiveViewDescriptor.js",
      "src/views/LiveViewFormatRegistry.js",
      "src/views/LiveViewRenderer.js",
      "src/views/adapters/RnvLiveViewAdapter.js",
      "src/views/adapters/MarkdownLiveViewAdapter.js",
      "src/views/adapters/DocsLiveViewAdapter.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 58,
    "id": "live-views-rnv",
    "slug": "views/rnv",
    "path": "views/rnv",
    "method": "viewsRnv",
    "routeName": "views.rnv",
    "view": "docs.live.views.rnv",
    "source": "resources/views/docs/live/views/rnv.md",
    "docPath": "live/views/rnv",
    "title": "RNV-Backed Components",
    "label": "RNV-Backed Components",
    "book": "views",
    "group": "views-formats",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-template",
    "description": "RNV-Backed Components for RawNode Live.",
    "keywords": [
      "views",
      "views formats",
      "rnv-backed components"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-views",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/views/LiveViewDescriptor.js",
      "src/views/LiveViewFormatRegistry.js",
      "src/views/LiveViewRenderer.js",
      "src/views/adapters/RnvLiveViewAdapter.js",
      "src/views/adapters/MarkdownLiveViewAdapter.js",
      "src/views/adapters/DocsLiveViewAdapter.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 59,
    "id": "live-views-render-inner",
    "slug": "views/render-inner",
    "path": "views/render-inner",
    "method": "viewsRenderInner",
    "routeName": "views.render-inner",
    "view": "docs.live.views.render-inner",
    "source": "resources/views/docs/live/views/render-inner.md",
    "docPath": "live/views/render-inner",
    "title": "Direct renderInner() Rendering",
    "label": "Direct renderInner() Rendering",
    "book": "views",
    "group": "views-formats",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-template",
    "description": "Direct renderInner() Rendering for RawNode Live.",
    "keywords": [
      "views",
      "views formats",
      "direct renderinner() rendering"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-views",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/views/LiveViewDescriptor.js",
      "src/views/LiveViewFormatRegistry.js",
      "src/views/LiveViewRenderer.js",
      "src/views/adapters/RnvLiveViewAdapter.js",
      "src/views/adapters/MarkdownLiveViewAdapter.js",
      "src/views/adapters/DocsLiveViewAdapter.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 60,
    "id": "live-views-descriptors-formats",
    "slug": "views/descriptors-formats",
    "path": "views/descriptors-formats",
    "method": "viewsDescriptorsFormats",
    "routeName": "views.descriptors-formats",
    "view": "docs.live.views.descriptors-formats",
    "source": "resources/views/docs/live/views/descriptors-formats.md",
    "docPath": "live/views/descriptors-formats",
    "title": "View Descriptors and the Format Registry",
    "label": "View Descriptors and the Format Registry",
    "book": "views",
    "group": "views-formats",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-template",
    "description": "View Descriptors and the Format Registry for RawNode Live.",
    "keywords": [
      "views",
      "views formats",
      "view descriptors and the format registry"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-views",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/views/LiveViewDescriptor.js",
      "src/views/LiveViewFormatRegistry.js",
      "src/views/LiveViewRenderer.js",
      "src/views/adapters/RnvLiveViewAdapter.js",
      "src/views/adapters/MarkdownLiveViewAdapter.js",
      "src/views/adapters/DocsLiveViewAdapter.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 61,
    "id": "live-views-markdown-docs",
    "slug": "views/markdown-docs",
    "path": "views/markdown-docs",
    "method": "viewsMarkdownDocs",
    "routeName": "views.markdown-docs",
    "view": "docs.live.views.markdown-docs",
    "source": "resources/views/docs/live/views/markdown-docs.md",
    "docPath": "live/views/markdown-docs",
    "title": "Markdown-Backed and Docs-Format Live Views",
    "label": "Markdown-Backed and Docs-Format Live Views",
    "book": "views",
    "group": "views-formats",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-template",
    "description": "Markdown-Backed and Docs-Format Live Views for RawNode Live.",
    "keywords": [
      "views",
      "views formats",
      "markdown-backed and docs-format live views"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-views",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/views/LiveViewDescriptor.js",
      "src/views/LiveViewFormatRegistry.js",
      "src/views/LiveViewRenderer.js",
      "src/views/adapters/RnvLiveViewAdapter.js",
      "src/views/adapters/MarkdownLiveViewAdapter.js",
      "src/views/adapters/DocsLiveViewAdapter.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 62,
    "id": "live-views-trust-front-matter",
    "slug": "views/trust-front-matter",
    "path": "views/trust-front-matter",
    "method": "viewsTrustFrontMatter",
    "routeName": "views.trust-front-matter",
    "view": "docs.live.views.trust-front-matter",
    "source": "resources/views/docs/live/views/trust-front-matter.md",
    "docPath": "live/views/trust-front-matter",
    "title": "Trust Profiles, Front Matter, and Embedded Components",
    "label": "Trust Profiles, Front Matter, and Embedded Components",
    "book": "views",
    "group": "views-trust",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-template",
    "description": "Trust Profiles, Front Matter, and Embedded Components for RawNode Live.",
    "keywords": [
      "views",
      "views trust",
      "trust profiles, front matter, and embedded components"
    ],
    "aliases": [],
    "pageType": "security",
    "owner": "live-views",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/views/LiveViewDescriptor.js",
      "src/views/LiveViewFormatRegistry.js",
      "src/views/LiveViewRenderer.js",
      "src/views/adapters/RnvLiveViewAdapter.js",
      "src/views/adapters/MarkdownLiveViewAdapter.js",
      "src/views/adapters/DocsLiveViewAdapter.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 63,
    "id": "live-views-state-authority",
    "slug": "views/state-authority",
    "path": "views/state-authority",
    "method": "viewsStateAuthority",
    "routeName": "views.state-authority",
    "view": "docs.live.views.state-authority",
    "source": "resources/views/docs/live/views/state-authority.md",
    "docPath": "live/views/state-authority",
    "title": "View Data and State Authority",
    "label": "View Data and State Authority",
    "book": "views",
    "group": "views-trust",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-template",
    "description": "View Data and State Authority for RawNode Live.",
    "keywords": [
      "views",
      "views trust",
      "view data and state authority"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-views",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/views/LiveViewDescriptor.js",
      "src/views/LiveViewFormatRegistry.js",
      "src/views/LiveViewRenderer.js",
      "src/views/adapters/RnvLiveViewAdapter.js",
      "src/views/adapters/MarkdownLiveViewAdapter.js",
      "src/views/adapters/DocsLiveViewAdapter.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 64,
    "id": "live-views-page-modules-caching",
    "slug": "views/page-modules-caching",
    "path": "views/page-modules-caching",
    "method": "viewsPageModulesCaching",
    "routeName": "views.page-modules-caching",
    "view": "docs.live.views.page-modules-caching",
    "source": "resources/views/docs/live/views/page-modules-caching.md",
    "docPath": "live/views/page-modules-caching",
    "title": "Page Modules, Import Maps, Caches, Errors, and Diagnostics",
    "label": "Page Modules, Import Maps, Caches, Errors, and Diagnostics",
    "book": "views",
    "group": "views-runtime",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-template",
    "description": "Page Modules, Import Maps, Caches, Errors, and Diagnostics for RawNode Live.",
    "keywords": [
      "views",
      "views runtime",
      "page modules, import maps, caches, errors, and diagnostics"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-views",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/views/LiveViewDescriptor.js",
      "src/views/LiveViewFormatRegistry.js",
      "src/views/LiveViewRenderer.js",
      "src/views/adapters/RnvLiveViewAdapter.js",
      "src/views/adapters/MarkdownLiveViewAdapter.js",
      "src/views/adapters/DocsLiveViewAdapter.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 65,
    "id": "live-browser",
    "slug": "browser",
    "path": "browser",
    "method": "browser",
    "routeName": "browser",
    "view": "docs.live.browser",
    "source": "resources/views/docs/live/browser.md",
    "docPath": "live/browser",
    "title": "Browser Control Plane Overview",
    "label": "Browser Control Plane Overview",
    "book": "browser",
    "group": "browser-runtime",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Browser Control Plane Overview for RawNode Live.",
    "keywords": [
      "browser",
      "browser runtime",
      "browser control plane overview"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 66,
    "id": "live-browser-boot-public-api",
    "slug": "browser/boot-public-api",
    "path": "browser/boot-public-api",
    "method": "browserBootPublicApi",
    "routeName": "browser.boot-public-api",
    "view": "docs.live.browser.boot-public-api",
    "source": "resources/views/docs/live/browser/boot-public-api.md",
    "docPath": "live/browser/boot-public-api",
    "title": "Boot Sequence and Public API",
    "label": "Boot Sequence and Public API",
    "book": "browser",
    "group": "browser-runtime",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Boot Sequence and Public API for RawNode Live.",
    "keywords": [
      "browser",
      "browser runtime",
      "boot sequence and public api"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 67,
    "id": "live-browser-discovery-scopes",
    "slug": "browser/discovery-scopes",
    "path": "browser/discovery-scopes",
    "method": "browserDiscoveryScopes",
    "routeName": "browser.discovery-scopes",
    "view": "docs.live.browser.discovery-scopes",
    "source": "resources/views/docs/live/browser/discovery-scopes.md",
    "docPath": "live/browser/discovery-scopes",
    "title": "Component Discovery and Scopes",
    "label": "Component Discovery and Scopes",
    "book": "browser",
    "group": "browser-runtime",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Component Discovery and Scopes for RawNode Live.",
    "keywords": [
      "browser",
      "browser runtime",
      "component discovery and scopes"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 68,
    "id": "live-browser-lifecycle-capabilities",
    "slug": "browser/lifecycle-capabilities",
    "path": "browser/lifecycle-capabilities",
    "method": "browserLifecycleCapabilities",
    "routeName": "browser.lifecycle-capabilities",
    "view": "docs.live.browser.lifecycle-capabilities",
    "source": "resources/views/docs/live/browser/lifecycle-capabilities.md",
    "docPath": "live/browser/lifecycle-capabilities",
    "title": "Lifecycle Bus and Capability Registry",
    "label": "Lifecycle Bus and Capability Registry",
    "book": "browser",
    "group": "browser-runtime",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Lifecycle Bus and Capability Registry for RawNode Live.",
    "keywords": [
      "browser",
      "browser runtime",
      "lifecycle bus and capability registry"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 69,
    "id": "live-browser-ownership-graph",
    "slug": "browser/ownership-graph",
    "path": "browser/ownership-graph",
    "method": "browserOwnershipGraph",
    "routeName": "browser.ownership-graph",
    "view": "docs.live.browser.ownership-graph",
    "source": "resources/views/docs/live/browser/ownership-graph.md",
    "docPath": "live/browser/ownership-graph",
    "title": "Ownership Registry and Component Graph",
    "label": "Ownership Registry and Component Graph",
    "book": "browser",
    "group": "browser-runtime",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Ownership Registry and Component Graph for RawNode Live.",
    "keywords": [
      "browser",
      "browser runtime",
      "ownership registry and component graph"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 70,
    "id": "live-browser-dom-state-patches",
    "slug": "browser/dom-state-patches",
    "path": "browser/dom-state-patches",
    "method": "browserDomStatePatches",
    "routeName": "browser.dom-state-patches",
    "view": "docs.live.browser.dom-state-patches",
    "source": "resources/views/docs/live/browser/dom-state-patches.md",
    "docPath": "live/browser/dom-state-patches",
    "title": "DOM State Preservation and Patch Sequencing",
    "label": "DOM State Preservation and Patch Sequencing",
    "book": "browser",
    "group": "browser-patches",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "DOM State Preservation and Patch Sequencing for RawNode Live.",
    "keywords": [
      "browser",
      "browser patches",
      "dom state preservation and patch sequencing"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 71,
    "id": "live-browser-morph-transitions",
    "slug": "browser/morph-transitions",
    "path": "browser/morph-transitions",
    "method": "browserMorphTransitions",
    "routeName": "browser.morph-transitions",
    "view": "docs.live.browser.morph-transitions",
    "source": "resources/views/docs/live/browser/morph-transitions.md",
    "docPath": "live/browser/morph-transitions",
    "title": "Morph Adapter, Conditional Keyed Reconciliation, and Transitions",
    "label": "Morph Adapter, Conditional Keyed Reconciliation, and Transitions",
    "book": "browser",
    "group": "browser-patches",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Morph Adapter, Conditional Keyed Reconciliation, and Transitions for RawNode Live.",
    "keywords": [
      "browser",
      "browser patches",
      "morph adapter, conditional keyed reconciliation, and transitions"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 72,
    "id": "live-browser-commands-loading",
    "slug": "browser/commands-loading",
    "path": "browser/commands-loading",
    "method": "browserCommandsLoading",
    "routeName": "browser.commands-loading",
    "view": "docs.live.browser.commands-loading",
    "source": "resources/views/docs/live/browser/commands-loading.md",
    "docPath": "live/browser/commands-loading",
    "title": "Safe Browser Commands and Loading State",
    "label": "Safe Browser Commands and Loading State",
    "book": "browser",
    "group": "browser-operations",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Safe Browser Commands and Loading State for RawNode Live.",
    "keywords": [
      "browser",
      "browser operations",
      "safe browser commands and loading state"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 73,
    "id": "live-browser-batching-streams",
    "slug": "browser/batching-streams",
    "path": "browser/batching-streams",
    "method": "browserBatchingStreams",
    "routeName": "browser.batching-streams",
    "view": "docs.live.browser.batching-streams",
    "source": "resources/views/docs/live/browser/batching-streams.md",
    "docPath": "live/browser/batching-streams",
    "title": "Request Bundling and Stream Patch Consumption",
    "label": "Request Bundling and Stream Patch Consumption",
    "book": "browser",
    "group": "browser-operations",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Request Bundling and Stream Patch Consumption for RawNode Live.",
    "keywords": [
      "browser",
      "browser operations",
      "request bundling and stream patch consumption"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 74,
    "id": "live-browser-optimistic-offline",
    "slug": "browser/optimistic-offline",
    "path": "browser/optimistic-offline",
    "method": "browserOptimisticOffline",
    "routeName": "browser.optimistic-offline",
    "view": "docs.live.browser.optimistic-offline",
    "source": "resources/views/docs/live/browser/optimistic-offline.md",
    "docPath": "live/browser/optimistic-offline",
    "title": "Optimistic UI Transactions and Bounded Offline Replay",
    "label": "Optimistic UI Transactions and Bounded Offline Replay",
    "book": "browser",
    "group": "browser-resilience",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Optimistic UI Transactions and Bounded Offline Replay for RawNode Live.",
    "keywords": [
      "browser",
      "browser resilience",
      "optimistic ui transactions and bounded offline replay"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 75,
    "id": "live-browser-multi-tab-uploads",
    "slug": "browser/multi-tab-uploads",
    "path": "browser/multi-tab-uploads",
    "method": "browserMultiTabUploads",
    "routeName": "browser.multi-tab-uploads",
    "view": "docs.live.browser.multi-tab-uploads",
    "source": "resources/views/docs/live/browser/multi-tab-uploads.md",
    "docPath": "live/browser/multi-tab-uploads",
    "title": "Multi-Tab Leadership, Operation Claims, and Upload Task Contracts",
    "label": "Multi-Tab Leadership, Operation Claims, and Upload Task Contracts",
    "book": "browser",
    "group": "browser-resilience",
    "order": 110,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Multi-Tab Leadership, Operation Claims, and Upload Task Contracts for RawNode Live.",
    "keywords": [
      "browser",
      "browser resilience",
      "multi-tab leadership, operation claims, and upload task contracts"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 76,
    "id": "live-browser-diagnostics-cleanup",
    "slug": "browser/diagnostics-cleanup",
    "path": "browser/diagnostics-cleanup",
    "method": "browserDiagnosticsCleanup",
    "routeName": "browser.diagnostics-cleanup",
    "view": "docs.live.browser.diagnostics-cleanup",
    "source": "resources/views/docs/live/browser/diagnostics-cleanup.md",
    "docPath": "live/browser/diagnostics-cleanup",
    "title": "Browser Diagnostics, Resource Cleanup, and Memory Safety",
    "label": "Browser Diagnostics, Resource Cleanup, and Memory Safety",
    "book": "browser",
    "group": "browser-resilience",
    "order": 120,
    "tocDepth": 4,
    "icon": "tabler-browser-check",
    "description": "Browser Diagnostics, Resource Cleanup, and Memory Safety for RawNode Live.",
    "keywords": [
      "browser",
      "browser resilience",
      "browser diagnostics, resource cleanup, and memory safety"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-browser-control-plane",
    "surface": "browser-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local",
      "multi-tab-coordinated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js",
      "resources/assets/js/live/ownership/LiveOwnershipRegistry.js",
      "resources/assets/js/live/ownership/LiveComponentGraph.js",
      "resources/assets/js/live/patches/LivePatchPipeline.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 77,
    "id": "live-reactive",
    "slug": "reactive",
    "path": "reactive",
    "method": "reactive",
    "routeName": "reactive",
    "view": "docs.live.reactive",
    "source": "resources/views/docs/live/reactive.md",
    "docPath": "live/reactive",
    "title": "Live and Reactive Ownership",
    "label": "Live and Reactive Ownership",
    "book": "reactive",
    "group": "reactive-ownership",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-activity",
    "description": "Live and Reactive Ownership for RawNode Live.",
    "keywords": [
      "reactive",
      "reactive ownership",
      "live and reactive ownership"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-reactive-integration",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/reactive/LiveReactiveAdapter.js",
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 78,
    "id": "live-reactive-server-vs-local",
    "slug": "reactive/server-vs-local",
    "path": "reactive/server-vs-local",
    "method": "reactiveServerVsLocal",
    "routeName": "reactive.server-vs-local",
    "view": "docs.live.reactive.server-vs-local",
    "source": "resources/views/docs/live/reactive/server-vs-local.md",
    "docPath": "live/reactive/server-vs-local",
    "title": "Server State vs Local State",
    "label": "Server State vs Local State",
    "book": "reactive",
    "group": "reactive-ownership",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-activity",
    "description": "Server State vs Local State for RawNode Live.",
    "keywords": [
      "reactive",
      "reactive ownership",
      "server state vs local state"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-reactive-integration",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/reactive/LiveReactiveAdapter.js",
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 79,
    "id": "live-reactive-signals-effects",
    "slug": "reactive/signals-effects",
    "path": "reactive/signals-effects",
    "method": "reactiveSignalsEffects",
    "routeName": "reactive.signals-effects",
    "view": "docs.live.reactive.signals-effects",
    "source": "resources/views/docs/live/reactive/signals-effects.md",
    "docPath": "live/reactive/signals-effects",
    "title": "Signals, Computed State, and Effects",
    "label": "Signals, Computed State, and Effects",
    "book": "reactive",
    "group": "reactive-patterns",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-activity",
    "description": "Signals, Computed State, and Effects for RawNode Live.",
    "keywords": [
      "reactive",
      "reactive patterns",
      "signals, computed state, and effects"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-reactive-integration",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/reactive/LiveReactiveAdapter.js",
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 80,
    "id": "live-reactive-owned-hybrid-regions",
    "slug": "reactive/owned-hybrid-regions",
    "path": "reactive/owned-hybrid-regions",
    "method": "reactiveOwnedHybridRegions",
    "routeName": "reactive.owned-hybrid-regions",
    "view": "docs.live.reactive.owned-hybrid-regions",
    "source": "resources/views/docs/live/reactive/owned-hybrid-regions.md",
    "docPath": "live/reactive/owned-hybrid-regions",
    "title": "Reactive-Owned and Hybrid Regions",
    "label": "Reactive-Owned and Hybrid Regions",
    "book": "reactive",
    "group": "reactive-patterns",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-activity",
    "description": "Reactive-Owned and Hybrid Regions for RawNode Live.",
    "keywords": [
      "reactive",
      "reactive patterns",
      "reactive-owned and hybrid regions"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-reactive-integration",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/reactive/LiveReactiveAdapter.js",
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 81,
    "id": "live-reactive-high-frequency",
    "slug": "reactive/high-frequency",
    "path": "reactive/high-frequency",
    "method": "reactiveHighFrequency",
    "routeName": "reactive.high-frequency",
    "view": "docs.live.reactive.high-frequency",
    "source": "resources/views/docs/live/reactive/high-frequency.md",
    "docPath": "live/reactive/high-frequency",
    "title": "High-Frequency Local Interaction",
    "label": "High-Frequency Local Interaction",
    "book": "reactive",
    "group": "reactive-patterns",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-activity",
    "description": "High-Frequency Local Interaction for RawNode Live.",
    "keywords": [
      "reactive",
      "reactive patterns",
      "high-frequency local interaction"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-reactive-integration",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/reactive/LiveReactiveAdapter.js",
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 82,
    "id": "live-reactive-optimistic-animation",
    "slug": "reactive/optimistic-animation",
    "path": "reactive/optimistic-animation",
    "method": "reactiveOptimisticAnimation",
    "routeName": "reactive.optimistic-animation",
    "view": "docs.live.reactive.optimistic-animation",
    "source": "resources/views/docs/live/reactive/optimistic-animation.md",
    "docPath": "live/reactive/optimistic-animation",
    "title": "Optimistic Presentation, Animation, Dragging, and Local Offline State",
    "label": "Optimistic Presentation, Animation, Dragging, and Local Offline State",
    "book": "reactive",
    "group": "reactive-patterns",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-activity",
    "description": "Optimistic Presentation, Animation, Dragging, and Local Offline State for RawNode Live.",
    "keywords": [
      "reactive",
      "reactive patterns",
      "optimistic presentation, animation, dragging, and local offline state"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-reactive-integration",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/reactive/LiveReactiveAdapter.js",
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 83,
    "id": "live-reactive-lifecycle-cleanup",
    "slug": "reactive/lifecycle-cleanup",
    "path": "reactive/lifecycle-cleanup",
    "method": "reactiveLifecycleCleanup",
    "routeName": "reactive.lifecycle-cleanup",
    "view": "docs.live.reactive.lifecycle-cleanup",
    "source": "resources/views/docs/live/reactive/lifecycle-cleanup.md",
    "docPath": "live/reactive/lifecycle-cleanup",
    "title": "Hybrid Lifecycle and Cleanup",
    "label": "Hybrid Lifecycle and Cleanup",
    "book": "reactive",
    "group": "reactive-patterns",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-activity",
    "description": "Hybrid Lifecycle and Cleanup for RawNode Live.",
    "keywords": [
      "reactive",
      "reactive patterns",
      "hybrid lifecycle and cleanup"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-reactive-integration",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/reactive/LiveReactiveAdapter.js",
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 84,
    "id": "live-reactive-hybrid-kanban",
    "slug": "reactive/hybrid-kanban",
    "path": "reactive/hybrid-kanban",
    "method": "reactiveHybridKanban",
    "routeName": "reactive.hybrid-kanban",
    "view": "docs.live.reactive.hybrid-kanban",
    "source": "resources/views/docs/live/reactive/hybrid-kanban.md",
    "docPath": "live/reactive/hybrid-kanban",
    "title": "Hybrid Kanban Tutorial",
    "label": "Hybrid Kanban Tutorial",
    "book": "reactive",
    "group": "reactive-tutorial",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-activity",
    "description": "Hybrid Kanban Tutorial for RawNode Live.",
    "keywords": [
      "reactive",
      "reactive tutorial",
      "hybrid kanban tutorial"
    ],
    "aliases": [],
    "pageType": "tutorial",
    "owner": "live-reactive-integration",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "browser-local"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "resources/assets/js/live/reactive/LiveReactiveAdapter.js",
      "resources/assets/js/live/browser/LiveBrowserControlPlane.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 85,
    "id": "live-full-page",
    "slug": "full-page",
    "path": "full-page",
    "method": "fullPage",
    "routeName": "full-page",
    "view": "docs.live.full-page",
    "source": "resources/views/docs/live/full-page.md",
    "docPath": "live/full-page",
    "title": "Full-Page Live Overview",
    "label": "Full-Page Live Overview",
    "book": "full-page",
    "group": "page-routing",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-app-window",
    "description": "Full-Page Live Overview for RawNode Live.",
    "keywords": [
      "full page",
      "page routing",
      "full-page live overview"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-pages",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/spa/SpaRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 86,
    "id": "live-full-page-route-matrix",
    "slug": "full-page/route-matrix",
    "path": "full-page/route-matrix",
    "method": "fullPageRouteMatrix",
    "routeName": "full-page.route-matrix",
    "view": "docs.live.full-page.route-matrix",
    "source": "resources/views/docs/live/full-page/route-matrix.md",
    "docPath": "live/full-page/route-matrix",
    "title": "Route Matrix: live, livePage, liveSpa, and liveSdspa",
    "label": "Route Matrix: live, livePage, liveSpa, and liveSdspa",
    "book": "full-page",
    "group": "page-routing",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-app-window",
    "description": "Route Matrix: live, livePage, liveSpa, and liveSdspa for RawNode Live.",
    "keywords": [
      "full page",
      "page routing",
      "route matrix: live, livepage, livespa, and livesdspa"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-pages",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/spa/SpaRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 87,
    "id": "live-full-page-renderer-config",
    "slug": "full-page/renderer-config",
    "path": "full-page/renderer-config",
    "method": "fullPageRendererConfig",
    "routeName": "full-page.renderer-config",
    "view": "docs.live.full-page.renderer-config",
    "source": "resources/views/docs/live/full-page/renderer-config.md",
    "docPath": "live/full-page/renderer-config",
    "title": "LivePageRenderer and Live Page Configuration",
    "label": "LivePageRenderer and Live Page Configuration",
    "book": "full-page",
    "group": "page-routing",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-app-window",
    "description": "LivePageRenderer and Live Page Configuration for RawNode Live.",
    "keywords": [
      "full page",
      "page routing",
      "livepagerenderer and live page configuration"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-pages",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/spa/SpaRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 88,
    "id": "live-full-page-layouts-initial-render",
    "slug": "full-page/layouts-initial-render",
    "path": "full-page/layouts-initial-render",
    "method": "fullPageLayoutsInitialRender",
    "routeName": "full-page.layouts-initial-render",
    "view": "docs.live.full-page.layouts-initial-render",
    "source": "resources/views/docs/live/full-page/layouts-initial-render.md",
    "docPath": "live/full-page/layouts-initial-render",
    "title": "Layouts and Complete Initial Server Rendering",
    "label": "Layouts and Complete Initial Server Rendering",
    "book": "full-page",
    "group": "page-routing",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-app-window",
    "description": "Layouts and Complete Initial Server Rendering for RawNode Live.",
    "keywords": [
      "full page",
      "page routing",
      "layouts and complete initial server rendering"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-pages",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/spa/SpaRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 89,
    "id": "live-full-page-progressive-enhancement",
    "slug": "full-page/progressive-enhancement",
    "path": "full-page/progressive-enhancement",
    "method": "fullPageProgressiveEnhancement",
    "routeName": "full-page.progressive-enhancement",
    "view": "docs.live.full-page.progressive-enhancement",
    "source": "resources/views/docs/live/full-page/progressive-enhancement.md",
    "docPath": "live/full-page/progressive-enhancement",
    "title": "Progressive Enhancement and rawnode-live-page.js",
    "label": "Progressive Enhancement and rawnode-live-page.js",
    "book": "full-page",
    "group": "page-routing",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-app-window",
    "description": "Progressive Enhancement and rawnode-live-page.js for RawNode Live.",
    "keywords": [
      "full page",
      "page routing",
      "progressive enhancement and rawnode-live-page.js"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-pages",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/spa/SpaRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 90,
    "id": "live-full-page-sdspa-ownership-targets",
    "slug": "full-page/sdspa-ownership-targets",
    "path": "full-page/sdspa-ownership-targets",
    "method": "fullPageSdspaOwnershipTargets",
    "routeName": "full-page.sdspa-ownership-targets",
    "view": "docs.live.full-page.sdspa-ownership-targets",
    "source": "resources/views/docs/live/full-page/sdspa-ownership-targets.md",
    "docPath": "live/full-page/sdspa-ownership-targets",
    "title": "SDSPA Ownership, Page Targets, and Layout Targets",
    "label": "SDSPA Ownership, Page Targets, and Layout Targets",
    "book": "full-page",
    "group": "page-sdspa",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-app-window",
    "description": "SDSPA Ownership, Page Targets, and Layout Targets for RawNode Live.",
    "keywords": [
      "full page",
      "page sdspa",
      "sdspa ownership, page targets, and layout targets"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-pages",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/spa/SpaRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 91,
    "id": "live-full-page-assets-page-modules",
    "slug": "full-page/assets-page-modules",
    "path": "full-page/assets-page-modules",
    "method": "fullPageAssetsPageModules",
    "routeName": "full-page.assets-page-modules",
    "view": "docs.live.full-page.assets-page-modules",
    "source": "resources/views/docs/live/full-page/assets-page-modules.md",
    "docPath": "live/full-page/assets-page-modules",
    "title": "Assets, Import Maps, and Page Modules",
    "label": "Assets, Import Maps, and Page Modules",
    "book": "full-page",
    "group": "page-sdspa",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-app-window",
    "description": "Assets, Import Maps, and Page Modules for RawNode Live.",
    "keywords": [
      "full page",
      "page sdspa",
      "assets, import maps, and page modules"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-pages",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/spa/SpaRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 92,
    "id": "live-full-page-head-history-scroll-focus",
    "slug": "full-page/head-history-scroll-focus",
    "path": "full-page/head-history-scroll-focus",
    "method": "fullPageHeadHistoryScrollFocus",
    "routeName": "full-page.head-history-scroll-focus",
    "view": "docs.live.full-page.head-history-scroll-focus",
    "source": "resources/views/docs/live/full-page/head-history-scroll-focus.md",
    "docPath": "live/full-page/head-history-scroll-focus",
    "title": "Head, History, Scroll, Focus, and Announcements",
    "label": "Head, History, Scroll, Focus, and Announcements",
    "book": "full-page",
    "group": "page-sdspa",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-app-window",
    "description": "Head, History, Scroll, Focus, and Announcements for RawNode Live.",
    "keywords": [
      "full page",
      "page sdspa",
      "head, history, scroll, focus, and announcements"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-pages",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/spa/SpaRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 93,
    "id": "live-full-page-live-actions-navigation",
    "slug": "full-page/live-actions-navigation",
    "path": "full-page/live-actions-navigation",
    "method": "fullPageLiveActionsNavigation",
    "routeName": "full-page.live-actions-navigation",
    "view": "docs.live.full-page.live-actions-navigation",
    "source": "resources/views/docs/live/full-page/live-actions-navigation.md",
    "docPath": "live/full-page/live-actions-navigation",
    "title": "Live Actions After SDSPA Navigation and Document Navigation Boundaries",
    "label": "Live Actions After SDSPA Navigation and Document Navigation Boundaries",
    "book": "full-page",
    "group": "page-sdspa",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-app-window",
    "description": "Live Actions After SDSPA Navigation and Document Navigation Boundaries for RawNode Live.",
    "keywords": [
      "full page",
      "page sdspa",
      "live actions after sdspa navigation and document navigation boundaries"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-pages",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/spa/SpaRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 94,
    "id": "live-full-page-errors-deep-links-validation",
    "slug": "full-page/errors-deep-links-validation",
    "path": "full-page/errors-deep-links-validation",
    "method": "fullPageErrorsDeepLinksValidation",
    "routeName": "full-page.errors-deep-links-validation",
    "view": "docs.live.full-page.errors-deep-links-validation",
    "source": "resources/views/docs/live/full-page/errors-deep-links-validation.md",
    "docPath": "live/full-page/errors-deep-links-validation",
    "title": "Redirects, Errors, Deep Links, Build Mismatch, and Validation",
    "label": "Redirects, Errors, Deep Links, Build Mismatch, and Validation",
    "book": "full-page",
    "group": "page-validation",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-app-window",
    "description": "Redirects, Errors, Deep Links, Build Mismatch, and Validation for RawNode Live.",
    "keywords": [
      "full page",
      "page validation",
      "redirects, errors, deep links, build mismatch, and validation"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-pages",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/pages/LivePageRenderer.js",
      "resources/assets/js/rawnode-live-page.js",
      "src/spa/SpaRenderer.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 95,
    "id": "live-protocol",
    "slug": "protocol",
    "path": "protocol",
    "method": "protocol",
    "routeName": "protocol",
    "view": "docs.live.protocol",
    "source": "resources/views/docs/live/protocol.md",
    "docPath": "live/protocol",
    "title": "Protocol Architecture",
    "label": "Protocol Architecture",
    "book": "protocol",
    "group": "protocol-contract",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "Protocol Architecture for RawNode Live.",
    "keywords": [
      "protocol",
      "protocol contract",
      "protocol architecture"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 96,
    "id": "live-protocol-version-negotiation",
    "slug": "protocol/version-negotiation",
    "path": "protocol/version-negotiation",
    "method": "protocolVersionNegotiation",
    "routeName": "protocol.version-negotiation",
    "view": "docs.live.protocol.version-negotiation",
    "source": "resources/views/docs/live/protocol/version-negotiation.md",
    "docPath": "live/protocol/version-negotiation",
    "title": "Protocol v3, Supported Versions, and Capability Negotiation",
    "label": "Protocol v3, Supported Versions, and Capability Negotiation",
    "book": "protocol",
    "group": "protocol-contract",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "Protocol v3, Supported Versions, and Capability Negotiation for RawNode Live.",
    "keywords": [
      "protocol",
      "protocol contract",
      "protocol v3, supported versions, and capability negotiation"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 97,
    "id": "live-protocol-packets-envelopes",
    "slug": "protocol/packets-envelopes",
    "path": "protocol/packets-envelopes",
    "method": "protocolPacketsEnvelopes",
    "routeName": "protocol.packets-envelopes",
    "view": "docs.live.protocol.packets-envelopes",
    "source": "resources/views/docs/live/protocol/packets-envelopes.md",
    "docPath": "live/protocol/packets-envelopes",
    "title": "Packet Types, Envelopes, and Tuple Compatibility",
    "label": "Packet Types, Envelopes, and Tuple Compatibility",
    "book": "protocol",
    "group": "protocol-contract",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "Packet Types, Envelopes, and Tuple Compatibility for RawNode Live.",
    "keywords": [
      "protocol",
      "protocol contract",
      "packet types, envelopes, and tuple compatibility"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 98,
    "id": "live-protocol-operation-identity",
    "slug": "protocol/operation-identity",
    "path": "protocol/operation-identity",
    "method": "protocolOperationIdentity",
    "routeName": "protocol.operation-identity",
    "view": "docs.live.protocol.operation-identity",
    "source": "resources/views/docs/live/protocol/operation-identity.md",
    "docPath": "live/protocol/operation-identity",
    "title": "Operation IDs and Fingerprints",
    "label": "Operation IDs and Fingerprints",
    "book": "protocol",
    "group": "delivery-correctness",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "Operation IDs and Fingerprints for RawNode Live.",
    "keywords": [
      "protocol",
      "delivery correctness",
      "operation ids and fingerprints"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 99,
    "id": "live-protocol-delivery-states",
    "slug": "protocol/delivery-states",
    "path": "protocol/delivery-states",
    "method": "protocolDeliveryStates",
    "routeName": "protocol.delivery-states",
    "view": "docs.live.protocol.delivery-states",
    "source": "resources/views/docs/live/protocol/delivery-states.md",
    "docPath": "live/protocol/delivery-states",
    "title": "The Eleven Delivery States",
    "label": "The Eleven Delivery States",
    "book": "protocol",
    "group": "delivery-correctness",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "The Eleven Delivery States for RawNode Live.",
    "keywords": [
      "protocol",
      "delivery correctness",
      "the eleven delivery states"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 100,
    "id": "live-protocol-at-least-once",
    "slug": "protocol/at-least-once",
    "path": "protocol/at-least-once",
    "method": "protocolAtLeastOnce",
    "routeName": "protocol.at-least-once",
    "view": "docs.live.protocol.at-least-once",
    "source": "resources/views/docs/live/protocol/at-least-once.md",
    "docPath": "live/protocol/at-least-once",
    "title": "At-Least-Once Delivery and the Exactly-Once Non-Guarantee",
    "label": "At-Least-Once Delivery and the Exactly-Once Non-Guarantee",
    "book": "protocol",
    "group": "delivery-correctness",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "At-Least-Once Delivery and the Exactly-Once Non-Guarantee for RawNode Live.",
    "keywords": [
      "protocol",
      "delivery correctness",
      "at-least-once delivery and the exactly-once non-guarantee"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 101,
    "id": "live-protocol-operation-ledger",
    "slug": "protocol/operation-ledger",
    "path": "protocol/operation-ledger",
    "method": "protocolOperationLedger",
    "routeName": "protocol.operation-ledger",
    "view": "docs.live.protocol.operation-ledger",
    "source": "resources/views/docs/live/protocol/operation-ledger.md",
    "docPath": "live/protocol/operation-ledger",
    "title": "The Operation Ledger and Canonical Result Replay",
    "label": "The Operation Ledger and Canonical Result Replay",
    "book": "protocol",
    "group": "delivery-correctness",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "The Operation Ledger and Canonical Result Replay for RawNode Live.",
    "keywords": [
      "protocol",
      "delivery correctness",
      "the operation ledger and canonical result replay"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 102,
    "id": "live-protocol-scheduling-queues",
    "slug": "protocol/scheduling-queues",
    "path": "protocol/scheduling-queues",
    "method": "protocolSchedulingQueues",
    "routeName": "protocol.scheduling-queues",
    "view": "docs.live.protocol.scheduling-queues",
    "source": "resources/views/docs/live/protocol/scheduling-queues.md",
    "docPath": "live/protocol/scheduling-queues",
    "title": "Per-Component Scheduling and Queue Limits",
    "label": "Per-Component Scheduling and Queue Limits",
    "book": "protocol",
    "group": "protocol-recovery",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "Per-Component Scheduling and Queue Limits for RawNode Live.",
    "keywords": [
      "protocol",
      "protocol recovery",
      "per-component scheduling and queue limits"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 103,
    "id": "live-protocol-deadlines-cancellation",
    "slug": "protocol/deadlines-cancellation",
    "path": "protocol/deadlines-cancellation",
    "method": "protocolDeadlinesCancellation",
    "routeName": "protocol.deadlines-cancellation",
    "view": "docs.live.protocol.deadlines-cancellation",
    "source": "resources/views/docs/live/protocol/deadlines-cancellation.md",
    "docPath": "live/protocol/deadlines-cancellation",
    "title": "Deadlines and Cancellation",
    "label": "Deadlines and Cancellation",
    "book": "protocol",
    "group": "protocol-recovery",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "Deadlines and Cancellation for RawNode Live.",
    "keywords": [
      "protocol",
      "protocol recovery",
      "deadlines and cancellation"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 104,
    "id": "live-protocol-status-outcome-unknown",
    "slug": "protocol/status-outcome-unknown",
    "path": "protocol/status-outcome-unknown",
    "method": "protocolStatusOutcomeUnknown",
    "routeName": "protocol.status-outcome-unknown",
    "view": "docs.live.protocol.status-outcome-unknown",
    "source": "resources/views/docs/live/protocol/status-outcome-unknown.md",
    "docPath": "live/protocol/status-outcome-unknown",
    "title": "Status Reconciliation and outcomeUnknown",
    "label": "Status Reconciliation and outcomeUnknown",
    "book": "protocol",
    "group": "protocol-recovery",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "Status Reconciliation and outcomeUnknown for RawNode Live.",
    "keywords": [
      "protocol",
      "protocol recovery",
      "status reconciliation and outcomeunknown"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 105,
    "id": "live-protocol-reconnect-resume",
    "slug": "protocol/reconnect-resume",
    "path": "protocol/reconnect-resume",
    "method": "protocolReconnectResume",
    "routeName": "protocol.reconnect-resume",
    "view": "docs.live.protocol.reconnect-resume",
    "source": "resources/views/docs/live/protocol/reconnect-resume.md",
    "docPath": "live/protocol/reconnect-resume",
    "title": "Reconnect Behavior and Same-Process Resume Tokens",
    "label": "Reconnect Behavior and Same-Process Resume Tokens",
    "book": "protocol",
    "group": "protocol-recovery",
    "order": 110,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "Reconnect Behavior and Same-Process Resume Tokens for RawNode Live.",
    "keywords": [
      "protocol",
      "protocol recovery",
      "reconnect behavior and same-process resume tokens"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 106,
    "id": "live-protocol-rehydration-errors-testing",
    "slug": "protocol/rehydration-errors-testing",
    "path": "protocol/rehydration-errors-testing",
    "method": "protocolRehydrationErrorsTesting",
    "routeName": "protocol.rehydration-errors-testing",
    "view": "docs.live.protocol.rehydration-errors-testing",
    "source": "resources/views/docs/live/protocol/rehydration-errors-testing.md",
    "docPath": "live/protocol/rehydration-errors-testing",
    "title": "Rehydration After Resume Miss, Errors, and Compatibility Testing",
    "label": "Rehydration After Resume Miss, Errors, and Compatibility Testing",
    "book": "protocol",
    "group": "protocol-recovery",
    "order": 120,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "Rehydration After Resume Miss, Errors, and Compatibility Testing for RawNode Live.",
    "keywords": [
      "protocol",
      "protocol recovery",
      "rehydration after resume miss, errors, and compatibility testing"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-protocol",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-connection",
      "same-process-reconnect"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/protocol/LiveProtocol.js",
      "src/server/LiveProtocolRouter.js",
      "src/vnext/delivery/LiveOperationLedger.js",
      "src/vnext/delivery/LiveActionScheduler.js",
      "resources/assets/js/live/protocol/LiveProtocolClient.js",
      "resources/assets/js/live/delivery/LiveOperationJournal.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 107,
    "id": "live-state-cluster",
    "slug": "state-cluster",
    "path": "state-cluster",
    "method": "stateCluster",
    "routeName": "state-cluster",
    "view": "docs.live.state-cluster",
    "source": "resources/views/docs/live/state-cluster.md",
    "docPath": "live/state-cluster",
    "title": "State, Rooms, Redis, and Clustering",
    "label": "State, Rooms, Redis, and Clustering",
    "book": "state-cluster",
    "group": "state-stores",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-network",
    "description": "State, Rooms, Redis, and Clustering for RawNode Live.",
    "keywords": [
      "state cluster",
      "state stores",
      "state, rooms, redis, and clustering"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-state-cluster",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process",
      "multi-node-best-effort"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveStateStore.js",
      "src/server/LiveRoomPolicy.js",
      "src/server/LiveCluster.js",
      "src/vnext/resume/LiveResumeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 108,
    "id": "live-state-cluster-store-contract-memory",
    "slug": "state-cluster/store-contract-memory",
    "path": "state-cluster/store-contract-memory",
    "method": "stateClusterStoreContractMemory",
    "routeName": "state-cluster.store-contract-memory",
    "view": "docs.live.state-cluster.store-contract-memory",
    "source": "resources/views/docs/live/state-cluster/store-contract-memory.md",
    "docPath": "live/state-cluster/store-contract-memory",
    "title": "State Ownership, Store Contract, and Memory State",
    "label": "State Ownership, Store Contract, and Memory State",
    "book": "state-cluster",
    "group": "state-stores",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-network",
    "description": "State Ownership, Store Contract, and Memory State for RawNode Live.",
    "keywords": [
      "state cluster",
      "state stores",
      "state ownership, store contract, and memory state"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-state-cluster",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process",
      "multi-node-best-effort"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveStateStore.js",
      "src/server/LiveRoomPolicy.js",
      "src/server/LiveCluster.js",
      "src/vnext/resume/LiveResumeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 109,
    "id": "live-state-cluster-redis-state",
    "slug": "state-cluster/redis-state",
    "path": "state-cluster/redis-state",
    "method": "stateClusterRedisState",
    "routeName": "state-cluster.redis-state",
    "view": "docs.live.state-cluster.redis-state",
    "source": "resources/views/docs/live/state-cluster/redis-state.md",
    "docPath": "live/state-cluster/redis-state",
    "title": "Redis State Store",
    "label": "Redis State Store",
    "book": "state-cluster",
    "group": "state-stores",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-network",
    "description": "Redis State Store for RawNode Live.",
    "keywords": [
      "state cluster",
      "state stores",
      "redis state store"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-state-cluster",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process",
      "multi-node-best-effort"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveStateStore.js",
      "src/server/LiveRoomPolicy.js",
      "src/server/LiveCluster.js",
      "src/vnext/resume/LiveResumeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 110,
    "id": "live-state-cluster-revisions-locks",
    "slug": "state-cluster/revisions-locks",
    "path": "state-cluster/revisions-locks",
    "method": "stateClusterRevisionsLocks",
    "routeName": "state-cluster.revisions-locks",
    "view": "docs.live.state-cluster.revisions-locks",
    "source": "resources/views/docs/live/state-cluster/revisions-locks.md",
    "docPath": "live/state-cluster/revisions-locks",
    "title": "Revisions, Compare-and-Swap, Locks, and Conflicts",
    "label": "Revisions, Compare-and-Swap, Locks, and Conflicts",
    "book": "state-cluster",
    "group": "state-stores",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-network",
    "description": "Revisions, Compare-and-Swap, Locks, and Conflicts for RawNode Live.",
    "keywords": [
      "state cluster",
      "state stores",
      "revisions, compare-and-swap, locks, and conflicts"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-state-cluster",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process",
      "multi-node-best-effort"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveStateStore.js",
      "src/server/LiveRoomPolicy.js",
      "src/server/LiveCluster.js",
      "src/vnext/resume/LiveResumeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 111,
    "id": "live-state-cluster-history-keys-scopes",
    "slug": "state-cluster/history-keys-scopes",
    "path": "state-cluster/history-keys-scopes",
    "method": "stateClusterHistoryKeysScopes",
    "routeName": "state-cluster.history-keys-scopes",
    "view": "docs.live.state-cluster.history-keys-scopes",
    "source": "resources/views/docs/live/state-cluster/history-keys-scopes.md",
    "docPath": "live/state-cluster/history-keys-scopes",
    "title": "Current History Support, Persistence Keys, and Scopes",
    "label": "Current History Support, Persistence Keys, and Scopes",
    "book": "state-cluster",
    "group": "state-stores",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-network",
    "description": "Current History Support, Persistence Keys, and Scopes for RawNode Live.",
    "keywords": [
      "state cluster",
      "state stores",
      "current history support, persistence keys, and scopes"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-state-cluster",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process",
      "multi-node-best-effort"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveStateStore.js",
      "src/server/LiveRoomPolicy.js",
      "src/server/LiveCluster.js",
      "src/vnext/resume/LiveResumeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 112,
    "id": "live-state-cluster-rooms-authorization",
    "slug": "state-cluster/rooms-authorization",
    "path": "state-cluster/rooms-authorization",
    "method": "stateClusterRoomsAuthorization",
    "routeName": "state-cluster.rooms-authorization",
    "view": "docs.live.state-cluster.rooms-authorization",
    "source": "resources/views/docs/live/state-cluster/rooms-authorization.md",
    "docPath": "live/state-cluster/rooms-authorization",
    "title": "Room Patterns and Authorization",
    "label": "Room Patterns and Authorization",
    "book": "state-cluster",
    "group": "rooms-presence",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-network",
    "description": "Room Patterns and Authorization for RawNode Live.",
    "keywords": [
      "state cluster",
      "rooms presence",
      "room patterns and authorization"
    ],
    "aliases": [],
    "pageType": "security",
    "owner": "live-state-cluster",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process",
      "multi-node-best-effort"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveStateStore.js",
      "src/server/LiveRoomPolicy.js",
      "src/server/LiveCluster.js",
      "src/vnext/resume/LiveResumeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 113,
    "id": "live-state-cluster-presence-broadcasts",
    "slug": "state-cluster/presence-broadcasts",
    "path": "state-cluster/presence-broadcasts",
    "method": "stateClusterPresenceBroadcasts",
    "routeName": "state-cluster.presence-broadcasts",
    "view": "docs.live.state-cluster.presence-broadcasts",
    "source": "resources/views/docs/live/state-cluster/presence-broadcasts.md",
    "docPath": "live/state-cluster/presence-broadcasts",
    "title": "Process-Local Presence, Signals, and Broadcasts",
    "label": "Process-Local Presence, Signals, and Broadcasts",
    "book": "state-cluster",
    "group": "rooms-presence",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-network",
    "description": "Process-Local Presence, Signals, and Broadcasts for RawNode Live.",
    "keywords": [
      "state cluster",
      "rooms presence",
      "process-local presence, signals, and broadcasts"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-state-cluster",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process",
      "multi-node-best-effort"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveStateStore.js",
      "src/server/LiveRoomPolicy.js",
      "src/server/LiveCluster.js",
      "src/vnext/resume/LiveResumeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 114,
    "id": "live-state-cluster-pubsub-dedup",
    "slug": "state-cluster/pubsub-dedup",
    "path": "state-cluster/pubsub-dedup",
    "method": "stateClusterPubsubDedup",
    "routeName": "state-cluster.pubsub-dedup",
    "view": "docs.live.state-cluster.pubsub-dedup",
    "source": "resources/views/docs/live/state-cluster/pubsub-dedup.md",
    "docPath": "live/state-cluster/pubsub-dedup",
    "title": "Redis Pub/Sub Fanout and Best-Effort Deduplication",
    "label": "Redis Pub/Sub Fanout and Best-Effort Deduplication",
    "book": "state-cluster",
    "group": "cluster-fanout",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-network",
    "description": "Redis Pub/Sub Fanout and Best-Effort Deduplication for RawNode Live.",
    "keywords": [
      "state cluster",
      "cluster fanout",
      "redis pub/sub fanout and best-effort deduplication"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-state-cluster",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process",
      "multi-node-best-effort"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveStateStore.js",
      "src/server/LiveRoomPolicy.js",
      "src/server/LiveCluster.js",
      "src/vnext/resume/LiveResumeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 115,
    "id": "live-state-cluster-degraded-capacity-shutdown",
    "slug": "state-cluster/degraded-capacity-shutdown",
    "path": "state-cluster/degraded-capacity-shutdown",
    "method": "stateClusterDegradedCapacityShutdown",
    "routeName": "state-cluster.degraded-capacity-shutdown",
    "view": "docs.live.state-cluster.degraded-capacity-shutdown",
    "source": "resources/views/docs/live/state-cluster/degraded-capacity-shutdown.md",
    "docPath": "live/state-cluster/degraded-capacity-shutdown",
    "title": "Degraded Redis Behavior, Capacity, Shutdown, and Multi-Process Validation",
    "label": "Degraded Redis Behavior, Capacity, Shutdown, and Multi-Process Validation",
    "book": "state-cluster",
    "group": "cluster-fanout",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-network",
    "description": "Degraded Redis Behavior, Capacity, Shutdown, and Multi-Process Validation for RawNode Live.",
    "keywords": [
      "state cluster",
      "cluster fanout",
      "degraded redis behavior, capacity, shutdown, and multi-process validation"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-state-cluster",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process",
      "multi-node-best-effort"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveStateStore.js",
      "src/server/LiveRoomPolicy.js",
      "src/server/LiveCluster.js",
      "src/vnext/resume/LiveResumeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 116,
    "id": "live-state-cluster-roadmap",
    "slug": "state-cluster/roadmap",
    "path": "state-cluster/roadmap",
    "method": "stateClusterRoadmap",
    "routeName": "state-cluster.roadmap",
    "view": "docs.live.state-cluster.roadmap",
    "source": "resources/views/docs/live/state-cluster/roadmap.md",
    "docPath": "live/state-cluster/roadmap",
    "title": "Roadmap: Distributed Presence, Durable Delivery, Ordering, Fencing, and Cluster-Wide Resume",
    "label": "Roadmap: Distributed Presence, Durable Delivery, Ordering, Fencing, and Cluster-Wide Resume",
    "book": "state-cluster",
    "group": "cluster-roadmap",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-network",
    "description": "Roadmap: Distributed Presence, Durable Delivery, Ordering, Fencing, and Cluster-Wide Resume for RawNode Live.",
    "keywords": [
      "state cluster",
      "cluster roadmap",
      "roadmap: distributed presence, durable delivery, ordering, fencing, and cluster-wide resume"
    ],
    "aliases": [],
    "pageType": "roadmap",
    "owner": "live-state-cluster",
    "surface": "package-public",
    "implementationStatus": "roadmap",
    "evidence": [
      "roadmap-labeled"
    ],
    "guaranteeScope": [
      "single-process",
      "multi-node-best-effort"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/server/LiveStateStore.js",
      "src/server/LiveRoomPolicy.js",
      "src/server/LiveCluster.js",
      "src/vnext/resume/LiveResumeRegistry.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 117,
    "id": "live-security-integrations",
    "slug": "security-integrations",
    "path": "security-integrations",
    "method": "securityIntegrations",
    "routeName": "security-integrations",
    "view": "docs.live.security-integrations",
    "source": "resources/views/docs/live/security-integrations.md",
    "docPath": "live/security-integrations",
    "title": "Security and Framework Integration",
    "label": "Security and Framework Integration",
    "book": "security-integrations",
    "group": "live-security",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "Security and Framework Integration for RawNode Live.",
    "keywords": [
      "security integrations",
      "live security",
      "security and framework integration"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 118,
    "id": "live-security-integrations-threat-model-signing",
    "slug": "security-integrations/threat-model-signing",
    "path": "security-integrations/threat-model-signing",
    "method": "securityIntegrationsThreatModelSigning",
    "routeName": "security-integrations.threat-model-signing",
    "view": "docs.live.security-integrations.threat-model-signing",
    "source": "resources/views/docs/live/security-integrations/threat-model-signing.md",
    "docPath": "live/security-integrations/threat-model-signing",
    "title": "Threat Model, Snapshot Signing, and Key Rings",
    "label": "Threat Model, Snapshot Signing, and Key Rings",
    "book": "security-integrations",
    "group": "live-security",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "Threat Model, Snapshot Signing, and Key Rings for RawNode Live.",
    "keywords": [
      "security integrations",
      "live security",
      "threat model, snapshot signing, and key rings"
    ],
    "aliases": [],
    "pageType": "security",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 119,
    "id": "live-security-integrations-identity-action-safety",
    "slug": "security-integrations/identity-action-safety",
    "path": "security-integrations/identity-action-safety",
    "method": "securityIntegrationsIdentityActionSafety",
    "routeName": "security-integrations.identity-action-safety",
    "view": "docs.live.security-integrations.identity-action-safety",
    "source": "resources/views/docs/live/security-integrations/identity-action-safety.md",
    "docPath": "live/security-integrations/identity-action-safety",
    "title": "Component Binding, Identity Scope, and Explicit Action Exposure",
    "label": "Component Binding, Identity Scope, and Explicit Action Exposure",
    "book": "security-integrations",
    "group": "live-security",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "Component Binding, Identity Scope, and Explicit Action Exposure for RawNode Live.",
    "keywords": [
      "security integrations",
      "live security",
      "component binding, identity scope, and explicit action exposure"
    ],
    "aliases": [],
    "pageType": "security",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 120,
    "id": "live-security-integrations-payload-prototype",
    "slug": "security-integrations/payload-prototype",
    "path": "security-integrations/payload-prototype",
    "method": "securityIntegrationsPayloadPrototype",
    "routeName": "security-integrations.payload-prototype",
    "view": "docs.live.security-integrations.payload-prototype",
    "source": "resources/views/docs/live/security-integrations/payload-prototype.md",
    "docPath": "live/security-integrations/payload-prototype",
    "title": "Sync Safety, Payload Limits, and Prototype-Pollution Protection",
    "label": "Sync Safety, Payload Limits, and Prototype-Pollution Protection",
    "book": "security-integrations",
    "group": "live-security",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "Sync Safety, Payload Limits, and Prototype-Pollution Protection for RawNode Live.",
    "keywords": [
      "security integrations",
      "live security",
      "sync safety, payload limits, and prototype-pollution protection"
    ],
    "aliases": [],
    "pageType": "security",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 121,
    "id": "live-security-integrations-sensitive-props-tenancy",
    "slug": "security-integrations/sensitive-props-tenancy",
    "path": "security-integrations/sensitive-props-tenancy",
    "method": "securityIntegrationsSensitivePropsTenancy",
    "routeName": "security-integrations.sensitive-props-tenancy",
    "view": "docs.live.security-integrations.sensitive-props-tenancy",
    "source": "resources/views/docs/live/security-integrations/sensitive-props-tenancy.md",
    "docPath": "live/security-integrations/sensitive-props-tenancy",
    "title": "Sensitive Props and Tenant Isolation",
    "label": "Sensitive Props and Tenant Isolation",
    "book": "security-integrations",
    "group": "live-security",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "Sensitive Props and Tenant Isolation for RawNode Live.",
    "keywords": [
      "security integrations",
      "live security",
      "sensitive props and tenant isolation"
    ],
    "aliases": [],
    "pageType": "security",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 122,
    "id": "live-security-integrations-rooms-browser-commands",
    "slug": "security-integrations/rooms-browser-commands",
    "path": "security-integrations/rooms-browser-commands",
    "method": "securityIntegrationsRoomsBrowserCommands",
    "routeName": "security-integrations.rooms-browser-commands",
    "view": "docs.live.security-integrations.rooms-browser-commands",
    "source": "resources/views/docs/live/security-integrations/rooms-browser-commands.md",
    "docPath": "live/security-integrations/rooms-browser-commands",
    "title": "Room Authorization and Browser Command Security",
    "label": "Room Authorization and Browser Command Security",
    "book": "security-integrations",
    "group": "live-security",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "Room Authorization and Browser Command Security for RawNode Live.",
    "keywords": [
      "security integrations",
      "live security",
      "room authorization and browser command security"
    ],
    "aliases": [],
    "pageType": "security",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 123,
    "id": "live-security-integrations-csrf-csp-importmaps",
    "slug": "security-integrations/csrf-csp-importmaps",
    "path": "security-integrations/csrf-csp-importmaps",
    "method": "securityIntegrationsCsrfCspImportmaps",
    "routeName": "security-integrations.csrf-csp-importmaps",
    "view": "docs.live.security-integrations.csrf-csp-importmaps",
    "source": "resources/views/docs/live/security-integrations/csrf-csp-importmaps.md",
    "docPath": "live/security-integrations/csrf-csp-importmaps",
    "title": "CSRF, Cookies, Tokens, Same-Origin, CSP, and Import-Map Security",
    "label": "CSRF, Cookies, Tokens, Same-Origin, CSP, and Import-Map Security",
    "book": "security-integrations",
    "group": "live-security",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "CSRF, Cookies, Tokens, Same-Origin, CSP, and Import-Map Security for RawNode Live.",
    "keywords": [
      "security integrations",
      "live security",
      "csrf, cookies, tokens, same-origin, csp, and import-map security"
    ],
    "aliases": [],
    "pageType": "security",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 124,
    "id": "live-security-integrations-uploads-failures",
    "slug": "security-integrations/uploads-failures",
    "path": "security-integrations/uploads-failures",
    "method": "securityIntegrationsUploadsFailures",
    "routeName": "security-integrations.uploads-failures",
    "view": "docs.live.security-integrations.uploads-failures",
    "source": "resources/views/docs/live/security-integrations/uploads-failures.md",
    "docPath": "live/security-integrations/uploads-failures",
    "title": "Upload Security Contract and Security Failure Modes",
    "label": "Upload Security Contract and Security Failure Modes",
    "book": "security-integrations",
    "group": "live-security",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "Upload Security Contract and Security Failure Modes for RawNode Live.",
    "keywords": [
      "security integrations",
      "live security",
      "upload security contract and security failure modes"
    ],
    "aliases": [],
    "pageType": "security",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 125,
    "id": "live-security-integrations-service-provider-bindings",
    "slug": "security-integrations/service-provider-bindings",
    "path": "security-integrations/service-provider-bindings",
    "method": "securityIntegrationsServiceProviderBindings",
    "routeName": "security-integrations.service-provider-bindings",
    "view": "docs.live.security-integrations.service-provider-bindings",
    "source": "resources/views/docs/live/security-integrations/service-provider-bindings.md",
    "docPath": "live/security-integrations/service-provider-bindings",
    "title": "LiveServiceProvider, Service Bindings, and Application Helpers",
    "label": "LiveServiceProvider, Service Bindings, and Application Helpers",
    "book": "security-integrations",
    "group": "provider-integration",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "LiveServiceProvider, Service Bindings, and Application Helpers for RawNode Live.",
    "keywords": [
      "security integrations",
      "provider integration",
      "liveserviceprovider, service bindings, and application helpers"
    ],
    "aliases": [],
    "pageType": "integration",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 126,
    "id": "live-security-integrations-view-websocket-unified",
    "slug": "security-integrations/view-websocket-unified",
    "path": "security-integrations/view-websocket-unified",
    "method": "securityIntegrationsViewWebsocketUnified",
    "routeName": "security-integrations.view-websocket-unified",
    "view": "docs.live.security-integrations.view-websocket-unified",
    "source": "resources/views/docs/live/security-integrations/view-websocket-unified.md",
    "docPath": "live/security-integrations/view-websocket-unified",
    "title": "View, WebSocket, TCP, and Unified Integration",
    "label": "View, WebSocket, TCP, and Unified Integration",
    "book": "security-integrations",
    "group": "provider-integration",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "View, WebSocket, TCP, and Unified Integration for RawNode Live.",
    "keywords": [
      "security integrations",
      "provider integration",
      "view, websocket, tcp, and unified integration"
    ],
    "aliases": [],
    "pageType": "integration",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 127,
    "id": "live-security-integrations-reactive-sdspa",
    "slug": "security-integrations/reactive-sdspa",
    "path": "security-integrations/reactive-sdspa",
    "method": "securityIntegrationsReactiveSdspa",
    "routeName": "security-integrations.reactive-sdspa",
    "view": "docs.live.security-integrations.reactive-sdspa",
    "source": "resources/views/docs/live/security-integrations/reactive-sdspa.md",
    "docPath": "live/security-integrations/reactive-sdspa",
    "title": "Reactive and SDSPA Integration",
    "label": "Reactive and SDSPA Integration",
    "book": "security-integrations",
    "group": "provider-integration",
    "order": 110,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "Reactive and SDSPA Integration for RawNode Live.",
    "keywords": [
      "security integrations",
      "provider integration",
      "reactive and sdspa integration"
    ],
    "aliases": [],
    "pageType": "integration",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 128,
    "id": "live-security-integrations-data-observability-console",
    "slug": "security-integrations/data-observability-console",
    "path": "security-integrations/data-observability-console",
    "method": "securityIntegrationsDataObservabilityConsole",
    "routeName": "security-integrations.data-observability-console",
    "view": "docs.live.security-integrations.data-observability-console",
    "source": "resources/views/docs/live/security-integrations/data-observability-console.md",
    "docPath": "live/security-integrations/data-observability-console",
    "title": "Validator, RawMongo, Cache, Redis, Events, Auth, Access, Session, Security, Logger, Monitor, and Console",
    "label": "Validator, RawMongo, Cache, Redis, Events, Auth, Access, Session, Security, Logger, Monitor, and Console",
    "book": "security-integrations",
    "group": "ecosystem-integration",
    "order": 120,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "Validator, RawMongo, Cache, Redis, Events, Auth, Access, Session, Security, Logger, Monitor, and Console for RawNode Live.",
    "keywords": [
      "security integrations",
      "ecosystem integration",
      "validator, rawmongo, cache, redis, events, auth, access, session, security, logger, monitor, and console"
    ],
    "aliases": [],
    "pageType": "integration",
    "owner": "live-security-integrations",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/security/checksum.js",
      "src/security/payload.js",
      "src/LiveServiceProvider.js",
      "config/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 129,
    "id": "live-studio",
    "slug": "studio",
    "path": "studio",
    "method": "studio",
    "routeName": "studio",
    "view": "docs.live.studio",
    "source": "resources/views/docs/live/studio.md",
    "docPath": "live/studio",
    "title": "Live Studio Overview",
    "label": "Live Studio Overview",
    "book": "studio",
    "group": "studio-model",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Live Studio Overview for RawNode Live.",
    "keywords": [
      "studio",
      "studio model",
      "live studio overview"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-studio",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/studio/LiveStudioManager.js",
      "src/studio/registry/LiveDefinitionRegistry.js",
      "src/studio/compiler/LiveManifestCompiler.js",
      "src/studio/console/LiveStudioCommands.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 130,
    "id": "live-studio-architecture-contracts",
    "slug": "studio/architecture-contracts",
    "path": "studio/architecture-contracts",
    "method": "studioArchitectureContracts",
    "routeName": "studio.architecture-contracts",
    "view": "docs.live.studio.architecture-contracts",
    "source": "resources/views/docs/live/studio/architecture-contracts.md",
    "docPath": "live/studio/architecture-contracts",
    "title": "Studio Architecture and Definition Contracts",
    "label": "Studio Architecture and Definition Contracts",
    "book": "studio",
    "group": "studio-model",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Studio Architecture and Definition Contracts for RawNode Live.",
    "keywords": [
      "studio",
      "studio model",
      "studio architecture and definition contracts"
    ],
    "aliases": [],
    "pageType": "concept",
    "owner": "live-studio",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/studio/LiveStudioManager.js",
      "src/studio/registry/LiveDefinitionRegistry.js",
      "src/studio/compiler/LiveManifestCompiler.js",
      "src/studio/console/LiveStudioCommands.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 131,
    "id": "live-studio-registry-discovery",
    "slug": "studio/registry-discovery",
    "path": "studio/registry-discovery",
    "method": "studioRegistryDiscovery",
    "routeName": "studio.registry-discovery",
    "view": "docs.live.studio.registry-discovery",
    "source": "resources/views/docs/live/studio/registry-discovery.md",
    "docPath": "live/studio/registry-discovery",
    "title": "Registry and Discovery",
    "label": "Registry and Discovery",
    "book": "studio",
    "group": "studio-model",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Registry and Discovery for RawNode Live.",
    "keywords": [
      "studio",
      "studio model",
      "registry and discovery"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-studio",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/studio/LiveStudioManager.js",
      "src/studio/registry/LiveDefinitionRegistry.js",
      "src/studio/compiler/LiveManifestCompiler.js",
      "src/studio/console/LiveStudioCommands.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 132,
    "id": "live-studio-compilers",
    "slug": "studio/compilers",
    "path": "studio/compilers",
    "method": "studioCompilers",
    "routeName": "studio.compilers",
    "view": "docs.live.studio.compilers",
    "source": "resources/views/docs/live/studio/compilers.md",
    "docPath": "live/studio/compilers",
    "title": "Component, Props, View, and Manifest Compilers",
    "label": "Component, Props, View, and Manifest Compilers",
    "book": "studio",
    "group": "studio-model",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Component, Props, View, and Manifest Compilers for RawNode Live.",
    "keywords": [
      "studio",
      "studio model",
      "component, props, view, and manifest compilers"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-studio",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/studio/LiveStudioManager.js",
      "src/studio/registry/LiveDefinitionRegistry.js",
      "src/studio/compiler/LiveManifestCompiler.js",
      "src/studio/console/LiveStudioCommands.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 133,
    "id": "live-studio-validation-analyzers",
    "slug": "studio/validation-analyzers",
    "path": "studio/validation-analyzers",
    "method": "studioValidationAnalyzers",
    "routeName": "studio.validation-analyzers",
    "view": "docs.live.studio.validation-analyzers",
    "source": "resources/views/docs/live/studio/validation-analyzers.md",
    "docPath": "live/studio/validation-analyzers",
    "title": "Validation, Linting, Security, Ownership, Action, Tree, and Dependency Analyzers",
    "label": "Validation, Linting, Security, Ownership, Action, Tree, and Dependency Analyzers",
    "book": "studio",
    "group": "studio-authoring",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Validation, Linting, Security, Ownership, Action, Tree, and Dependency Analyzers for RawNode Live.",
    "keywords": [
      "studio",
      "studio authoring",
      "validation, linting, security, ownership, action, tree, and dependency analyzers"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-studio",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/studio/LiveStudioManager.js",
      "src/studio/registry/LiveDefinitionRegistry.js",
      "src/studio/compiler/LiveManifestCompiler.js",
      "src/studio/console/LiveStudioCommands.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 134,
    "id": "live-studio-stories-previews",
    "slug": "studio/stories-previews",
    "path": "studio/stories-previews",
    "method": "studioStoriesPreviews",
    "routeName": "studio.stories-previews",
    "view": "docs.live.studio.stories-previews",
    "source": "resources/views/docs/live/studio/stories-previews.md",
    "docPath": "live/studio/stories-previews",
    "title": "Stories and Previews",
    "label": "Stories and Previews",
    "book": "studio",
    "group": "studio-authoring",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Stories and Previews for RawNode Live.",
    "keywords": [
      "studio",
      "studio authoring",
      "stories and previews"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-studio",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/studio/LiveStudioManager.js",
      "src/studio/registry/LiveDefinitionRegistry.js",
      "src/studio/compiler/LiveManifestCompiler.js",
      "src/studio/console/LiveStudioCommands.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 135,
    "id": "live-studio-scenarios-snapshots",
    "slug": "studio/scenarios-snapshots",
    "path": "studio/scenarios-snapshots",
    "method": "studioScenariosSnapshots",
    "routeName": "studio.scenarios-snapshots",
    "view": "docs.live.studio.scenarios-snapshots",
    "source": "resources/views/docs/live/studio/scenarios-snapshots.md",
    "docPath": "live/studio/scenarios-snapshots",
    "title": "Scenarios and Snapshots",
    "label": "Scenarios and Snapshots",
    "book": "studio",
    "group": "studio-authoring",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Scenarios and Snapshots for RawNode Live.",
    "keywords": [
      "studio",
      "studio authoring",
      "scenarios and snapshots"
    ],
    "aliases": [],
    "pageType": "testing",
    "owner": "live-studio",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/studio/LiveStudioManager.js",
      "src/studio/registry/LiveDefinitionRegistry.js",
      "src/studio/compiler/LiveManifestCompiler.js",
      "src/studio/console/LiveStudioCommands.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 136,
    "id": "live-studio-generators-manifests",
    "slug": "studio/generators-manifests",
    "path": "studio/generators-manifests",
    "method": "studioGeneratorsManifests",
    "routeName": "studio.generators-manifests",
    "view": "docs.live.studio.generators-manifests",
    "source": "resources/views/docs/live/studio/generators-manifests.md",
    "docPath": "live/studio/generators-manifests",
    "title": "Generators, Presets, Manifest Build, and Verification",
    "label": "Generators, Presets, Manifest Build, and Verification",
    "book": "studio",
    "group": "studio-authoring",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Generators, Presets, Manifest Build, and Verification for RawNode Live.",
    "keywords": [
      "studio",
      "studio authoring",
      "generators, presets, manifest build, and verification"
    ],
    "aliases": [],
    "pageType": "guide",
    "owner": "live-studio",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/studio/LiveStudioManager.js",
      "src/studio/registry/LiveDefinitionRegistry.js",
      "src/studio/compiler/LiveManifestCompiler.js",
      "src/studio/console/LiveStudioCommands.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 137,
    "id": "live-studio-diagnostics-inspectors",
    "slug": "studio/diagnostics-inspectors",
    "path": "studio/diagnostics-inspectors",
    "method": "studioDiagnosticsInspectors",
    "routeName": "studio.diagnostics-inspectors",
    "view": "docs.live.studio.diagnostics-inspectors",
    "source": "resources/views/docs/live/studio/diagnostics-inspectors.md",
    "docPath": "live/studio/diagnostics-inspectors",
    "title": "Cluster, Delivery, Scheduler, Resume, State, and Browser Inspectors",
    "label": "Cluster, Delivery, Scheduler, Resume, State, and Browser Inspectors",
    "book": "studio",
    "group": "studio-operations",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Cluster, Delivery, Scheduler, Resume, State, and Browser Inspectors for RawNode Live.",
    "keywords": [
      "studio",
      "studio operations",
      "cluster, delivery, scheduler, resume, state, and browser inspectors"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-studio",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/studio/LiveStudioManager.js",
      "src/studio/registry/LiveDefinitionRegistry.js",
      "src/studio/compiler/LiveManifestCompiler.js",
      "src/studio/console/LiveStudioCommands.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 138,
    "id": "live-studio-server-commands-ci",
    "slug": "studio/server-commands-ci",
    "path": "studio/server-commands-ci",
    "method": "studioServerCommandsCi",
    "routeName": "studio.server-commands-ci",
    "view": "docs.live.studio.server-commands-ci",
    "source": "resources/views/docs/live/studio/server-commands-ci.md",
    "docPath": "live/studio/server-commands-ci",
    "title": "Studio Local Server, Authorization, Command Families, CI, and Production Manifest Policy",
    "label": "Studio Local Server, Authorization, Command Families, CI, and Production Manifest Policy",
    "book": "studio",
    "group": "studio-operations",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Studio Local Server, Authorization, Command Families, CI, and Production Manifest Policy for RawNode Live.",
    "keywords": [
      "studio",
      "studio operations",
      "studio local server, authorization, command families, ci, and production manifest policy"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-studio",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/studio/LiveStudioManager.js",
      "src/studio/registry/LiveDefinitionRegistry.js",
      "src/studio/compiler/LiveManifestCompiler.js",
      "src/studio/console/LiveStudioCommands.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 139,
    "id": "live-production",
    "slug": "production",
    "path": "production",
    "method": "production",
    "routeName": "production",
    "view": "docs.live.production",
    "source": "resources/views/docs/live/production.md",
    "docPath": "live/production",
    "title": "Production Readiness Checklist",
    "label": "Production Readiness Checklist",
    "book": "production",
    "group": "production-configuration",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Production Readiness Checklist for RawNode Live.",
    "keywords": [
      "production",
      "production configuration",
      "production readiness checklist"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 140,
    "id": "live-production-configuration-modes",
    "slug": "production/configuration-modes",
    "path": "production/configuration-modes",
    "method": "productionConfigurationModes",
    "routeName": "production.configuration-modes",
    "view": "docs.live.production.configuration-modes",
    "source": "resources/views/docs/live/production/configuration-modes.md",
    "docPath": "live/production/configuration-modes",
    "title": "Configuration, Environment Variables, Modes, Defaults, and Fail-Fast Behavior",
    "label": "Configuration, Environment Variables, Modes, Defaults, and Fail-Fast Behavior",
    "book": "production",
    "group": "production-configuration",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Configuration, Environment Variables, Modes, Defaults, and Fail-Fast Behavior for RawNode Live.",
    "keywords": [
      "production",
      "production configuration",
      "configuration, environment variables, modes, defaults, and fail-fast behavior"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 141,
    "id": "live-production-secrets-key-rotation",
    "slug": "production/secrets-key-rotation",
    "path": "production/secrets-key-rotation",
    "method": "productionSecretsKeyRotation",
    "routeName": "production.secrets-key-rotation",
    "view": "docs.live.production.secrets-key-rotation",
    "source": "resources/views/docs/live/production/secrets-key-rotation.md",
    "docPath": "live/production/secrets-key-rotation",
    "title": "Secrets and Key Rotation",
    "label": "Secrets and Key Rotation",
    "book": "production",
    "group": "production-configuration",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Secrets and Key Rotation for RawNode Live.",
    "keywords": [
      "production",
      "production configuration",
      "secrets and key rotation"
    ],
    "aliases": [],
    "pageType": "security",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 142,
    "id": "live-production-boot-assets-manifests",
    "slug": "production/boot-assets-manifests",
    "path": "production/boot-assets-manifests",
    "method": "productionBootAssetsManifests",
    "routeName": "production.boot-assets-manifests",
    "view": "docs.live.production.boot-assets-manifests",
    "source": "resources/views/docs/live/production/boot-assets-manifests.md",
    "docPath": "live/production/boot-assets-manifests",
    "title": "Provider Boot, Transport Ownership, Asset Publication, and Manifest Verification",
    "label": "Provider Boot, Transport Ownership, Asset Publication, and Manifest Verification",
    "book": "production",
    "group": "production-configuration",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Provider Boot, Transport Ownership, Asset Publication, and Manifest Verification for RawNode Live.",
    "keywords": [
      "production",
      "production configuration",
      "provider boot, transport ownership, asset publication, and manifest verification"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 143,
    "id": "live-production-health-observability",
    "slug": "production/health-observability",
    "path": "production/health-observability",
    "method": "productionHealthObservability",
    "routeName": "production.health-observability",
    "view": "docs.live.production.health-observability",
    "source": "resources/views/docs/live/production/health-observability.md",
    "docPath": "live/production/health-observability",
    "title": "Liveness, Readiness, Health, Metrics, Logs, Traces, and Browser Diagnostics",
    "label": "Liveness, Readiness, Health, Metrics, Logs, Traces, and Browser Diagnostics",
    "book": "production",
    "group": "production-observability",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Liveness, Readiness, Health, Metrics, Logs, Traces, and Browser Diagnostics for RawNode Live.",
    "keywords": [
      "production",
      "production observability",
      "liveness, readiness, health, metrics, logs, traces, and browser diagnostics"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 144,
    "id": "live-production-resource-budgets",
    "slug": "production/resource-budgets",
    "path": "production/resource-budgets",
    "method": "productionResourceBudgets",
    "routeName": "production.resource-budgets",
    "view": "docs.live.production.resource-budgets",
    "source": "resources/views/docs/live/production/resource-budgets.md",
    "docPath": "live/production/resource-budgets",
    "title": "Scheduler, Queue, State, Tree, and Browser Memory Budgets",
    "label": "Scheduler, Queue, State, Tree, and Browser Memory Budgets",
    "book": "production",
    "group": "production-observability",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Scheduler, Queue, State, Tree, and Browser Memory Budgets for RawNode Live.",
    "keywords": [
      "production",
      "production observability",
      "scheduler, queue, state, tree, and browser memory budgets"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 145,
    "id": "live-production-drain-shutdown",
    "slug": "production/drain-shutdown",
    "path": "production/drain-shutdown",
    "method": "productionDrainShutdown",
    "routeName": "production.drain-shutdown",
    "view": "docs.live.production.drain-shutdown",
    "source": "resources/views/docs/live/production/drain-shutdown.md",
    "docPath": "live/production/drain-shutdown",
    "title": "Graceful Drain and Shutdown",
    "label": "Graceful Drain and Shutdown",
    "book": "production",
    "group": "production-observability",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Graceful Drain and Shutdown for RawNode Live.",
    "keywords": [
      "production",
      "production observability",
      "graceful drain and shutdown"
    ],
    "aliases": [],
    "pageType": "operations",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 146,
    "id": "live-production-redis-runbook",
    "slug": "production/redis-runbook",
    "path": "production/redis-runbook",
    "method": "productionRedisRunbook",
    "routeName": "production.redis-runbook",
    "view": "docs.live.production.redis-runbook",
    "source": "resources/views/docs/live/production/redis-runbook.md",
    "docPath": "live/production/redis-runbook",
    "title": "Redis Failure Runbook",
    "label": "Redis Failure Runbook",
    "book": "production",
    "group": "production-runbooks",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Redis Failure Runbook for RawNode Live.",
    "keywords": [
      "production",
      "production runbooks",
      "redis failure runbook"
    ],
    "aliases": [],
    "pageType": "runbook",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 147,
    "id": "live-production-transport-resume-runbook",
    "slug": "production/transport-resume-runbook",
    "path": "production/transport-resume-runbook",
    "method": "productionTransportResumeRunbook",
    "routeName": "production.transport-resume-runbook",
    "view": "docs.live.production.transport-resume-runbook",
    "source": "resources/views/docs/live/production/transport-resume-runbook.md",
    "docPath": "live/production/transport-resume-runbook",
    "title": "WebSocket, TCP, Unified, Resume, and Rehydration Runbook",
    "label": "WebSocket, TCP, Unified, Resume, and Rehydration Runbook",
    "book": "production",
    "group": "production-runbooks",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "WebSocket, TCP, Unified, Resume, and Rehydration Runbook for RawNode Live.",
    "keywords": [
      "production",
      "production runbooks",
      "websocket, tcp, unified, resume, and rehydration runbook"
    ],
    "aliases": [],
    "pageType": "runbook",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 148,
    "id": "live-production-cluster-rollout-rollback",
    "slug": "production/cluster-rollout-rollback",
    "path": "production/cluster-rollout-rollback",
    "method": "productionClusterRolloutRollback",
    "routeName": "production.cluster-rollout-rollback",
    "view": "docs.live.production.cluster-rollout-rollback",
    "source": "resources/views/docs/live/production/cluster-rollout-rollback.md",
    "docPath": "live/production/cluster-rollout-rollback",
    "title": "Cluster Fanout Incidents, Rolling Deployment, and Rollback",
    "label": "Cluster Fanout Incidents, Rolling Deployment, and Rollback",
    "book": "production",
    "group": "production-runbooks",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Cluster Fanout Incidents, Rolling Deployment, and Rollback for RawNode Live.",
    "keywords": [
      "production",
      "production runbooks",
      "cluster fanout incidents, rolling deployment, and rollback"
    ],
    "aliases": [],
    "pageType": "runbook",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 149,
    "id": "live-production-browser-capacity-soak",
    "slug": "production/browser-capacity-soak",
    "path": "production/browser-capacity-soak",
    "method": "productionBrowserCapacitySoak",
    "routeName": "production.browser-capacity-soak",
    "view": "docs.live.production.browser-capacity-soak",
    "source": "resources/views/docs/live/production/browser-capacity-soak.md",
    "docPath": "live/production/browser-capacity-soak",
    "title": "Browser Certification, Performance, Capacity, and Soak Testing",
    "label": "Browser Certification, Performance, Capacity, and Soak Testing",
    "book": "production",
    "group": "production-release",
    "order": 110,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Browser Certification, Performance, Capacity, and Soak Testing for RawNode Live.",
    "keywords": [
      "production",
      "production release",
      "browser certification, performance, capacity, and soak testing"
    ],
    "aliases": [],
    "pageType": "testing",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 150,
    "id": "live-production-failure-injection-release",
    "slug": "production/failure-injection-release",
    "path": "production/failure-injection-release",
    "method": "productionFailureInjectionRelease",
    "routeName": "production.failure-injection-release",
    "view": "docs.live.production.failure-injection-release",
    "source": "resources/views/docs/live/production/failure-injection-release.md",
    "docPath": "live/production/failure-injection-release",
    "title": "Failure Injection and Release Validation",
    "label": "Failure Injection and Release Validation",
    "book": "production",
    "group": "production-release",
    "order": 120,
    "tocDepth": 4,
    "icon": "tabler-building-factory-2",
    "description": "Failure Injection and Release Validation for RawNode Live.",
    "keywords": [
      "production",
      "production release",
      "failure injection and release validation"
    ],
    "aliases": [],
    "pageType": "testing",
    "owner": "live-operations",
    "surface": "operational",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "production-validated"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "config/live.js",
      "src/server/LiveMetrics.js",
      "src/server/LiveRuntime.js",
      "src/server/LiveHub.js",
      "src/server/LiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 151,
    "id": "live-cookbook",
    "slug": "cookbook",
    "path": "cookbook",
    "method": "cookbook",
    "routeName": "cookbook",
    "view": "docs.live.cookbook",
    "source": "resources/views/docs/live/cookbook.md",
    "docPath": "live/cookbook",
    "title": "Live Cookbook",
    "label": "Live Cookbook",
    "book": "cookbook-applications",
    "group": "cookbook-core",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Live Cookbook for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook core",
      "live cookbook"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 152,
    "id": "live-cookbook-components-state",
    "slug": "cookbook/components-state",
    "path": "cookbook/components-state",
    "method": "cookbookComponentsState",
    "routeName": "cookbook.components-state",
    "view": "docs.live.cookbook.components-state",
    "source": "resources/views/docs/live/cookbook/components-state.md",
    "docPath": "live/cookbook/components-state",
    "title": "Components and State Recipes",
    "label": "Components and State Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-core",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Components and State Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook core",
      "components and state recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 153,
    "id": "live-cookbook-props-actions",
    "slug": "cookbook/props-actions",
    "path": "cookbook/props-actions",
    "method": "cookbookPropsActions",
    "routeName": "cookbook.props-actions",
    "view": "docs.live.cookbook.props-actions",
    "source": "resources/views/docs/live/cookbook/props-actions.md",
    "docPath": "live/cookbook/props-actions",
    "title": "Props and Actions Recipes",
    "label": "Props and Actions Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-core",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Props and Actions Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook core",
      "props and actions recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 154,
    "id": "live-cookbook-forms-validation",
    "slug": "cookbook/forms-validation",
    "path": "cookbook/forms-validation",
    "method": "cookbookFormsValidation",
    "routeName": "cookbook.forms-validation",
    "view": "docs.live.cookbook.forms-validation",
    "source": "resources/views/docs/live/cookbook/forms-validation.md",
    "docPath": "live/cookbook/forms-validation",
    "title": "Forms and Validation Recipes",
    "label": "Forms and Validation Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-core",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Forms and Validation Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook core",
      "forms and validation recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 155,
    "id": "live-cookbook-trees",
    "slug": "cookbook/trees",
    "path": "cookbook/trees",
    "method": "cookbookTrees",
    "routeName": "cookbook.trees",
    "view": "docs.live.cookbook.trees",
    "source": "resources/views/docs/live/cookbook/trees.md",
    "docPath": "live/cookbook/trees",
    "title": "Trees and Composition Recipes",
    "label": "Trees and Composition Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-core",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Trees and Composition Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook core",
      "trees and composition recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 156,
    "id": "live-cookbook-views",
    "slug": "cookbook/views",
    "path": "cookbook/views",
    "method": "cookbookViews",
    "routeName": "cookbook.views",
    "view": "docs.live.cookbook.views",
    "source": "resources/views/docs/live/cookbook/views.md",
    "docPath": "live/cookbook/views",
    "title": "RNV, Markdown, and Docs View Recipes",
    "label": "RNV, Markdown, and Docs View Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-core",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "RNV, Markdown, and Docs View Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook core",
      "rnv, markdown, and docs view recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 157,
    "id": "live-cookbook-browser-patches",
    "slug": "cookbook/browser-patches",
    "path": "cookbook/browser-patches",
    "method": "cookbookBrowserPatches",
    "routeName": "cookbook.browser-patches",
    "view": "docs.live.cookbook.browser-patches",
    "source": "resources/views/docs/live/cookbook/browser-patches.md",
    "docPath": "live/cookbook/browser-patches",
    "title": "Browser Ownership and Patch Recipes",
    "label": "Browser Ownership and Patch Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-platform",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Browser Ownership and Patch Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook platform",
      "browser ownership and patch recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 158,
    "id": "live-cookbook-reactive-hybrid",
    "slug": "cookbook/reactive-hybrid",
    "path": "cookbook/reactive-hybrid",
    "method": "cookbookReactiveHybrid",
    "routeName": "cookbook.reactive-hybrid",
    "view": "docs.live.cookbook.reactive-hybrid",
    "source": "resources/views/docs/live/cookbook/reactive-hybrid.md",
    "docPath": "live/cookbook/reactive-hybrid",
    "title": "Reactive Hybrid Recipes",
    "label": "Reactive Hybrid Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-platform",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Reactive Hybrid Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook platform",
      "reactive hybrid recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 159,
    "id": "live-cookbook-full-page-sdspa",
    "slug": "cookbook/full-page-sdspa",
    "path": "cookbook/full-page-sdspa",
    "method": "cookbookFullPageSdspa",
    "routeName": "cookbook.full-page-sdspa",
    "view": "docs.live.cookbook.full-page-sdspa",
    "source": "resources/views/docs/live/cookbook/full-page-sdspa.md",
    "docPath": "live/cookbook/full-page-sdspa",
    "title": "Full-Page Live and SDSPA Recipes",
    "label": "Full-Page Live and SDSPA Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-platform",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Full-Page Live and SDSPA Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook platform",
      "full-page live and sdspa recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 160,
    "id": "live-cookbook-protocol-recovery",
    "slug": "cookbook/protocol-recovery",
    "path": "cookbook/protocol-recovery",
    "method": "cookbookProtocolRecovery",
    "routeName": "cookbook.protocol-recovery",
    "view": "docs.live.cookbook.protocol-recovery",
    "source": "resources/views/docs/live/cookbook/protocol-recovery.md",
    "docPath": "live/cookbook/protocol-recovery",
    "title": "Protocol and Delivery Recovery Recipes",
    "label": "Protocol and Delivery Recovery Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-platform",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Protocol and Delivery Recovery Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook platform",
      "protocol and delivery recovery recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 161,
    "id": "live-cookbook-rooms-broadcasts",
    "slug": "cookbook/rooms-broadcasts",
    "path": "cookbook/rooms-broadcasts",
    "method": "cookbookRoomsBroadcasts",
    "routeName": "cookbook.rooms-broadcasts",
    "view": "docs.live.cookbook.rooms-broadcasts",
    "source": "resources/views/docs/live/cookbook/rooms-broadcasts.md",
    "docPath": "live/cookbook/rooms-broadcasts",
    "title": "Rooms and Broadcast Recipes",
    "label": "Rooms and Broadcast Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-platform",
    "order": 110,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Rooms and Broadcast Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook platform",
      "rooms and broadcast recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 162,
    "id": "live-cookbook-redis-cluster",
    "slug": "cookbook/redis-cluster",
    "path": "cookbook/redis-cluster",
    "method": "cookbookRedisCluster",
    "routeName": "cookbook.redis-cluster",
    "view": "docs.live.cookbook.redis-cluster",
    "source": "resources/views/docs/live/cookbook/redis-cluster.md",
    "docPath": "live/cookbook/redis-cluster",
    "title": "Redis State and Cluster Fanout Recipes",
    "label": "Redis State and Cluster Fanout Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-platform",
    "order": 120,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Redis State and Cluster Fanout Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook platform",
      "redis state and cluster fanout recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 163,
    "id": "live-cookbook-security-testing-deployment",
    "slug": "cookbook/security-testing-deployment",
    "path": "cookbook/security-testing-deployment",
    "method": "cookbookSecurityTestingDeployment",
    "routeName": "cookbook.security-testing-deployment",
    "view": "docs.live.cookbook.security-testing-deployment",
    "source": "resources/views/docs/live/cookbook/security-testing-deployment.md",
    "docPath": "live/cookbook/security-testing-deployment",
    "title": "Security, Tenancy, Testing, Diagnostics, and Deployment Recipes",
    "label": "Security, Tenancy, Testing, Diagnostics, and Deployment Recipes",
    "book": "cookbook-applications",
    "group": "cookbook-platform",
    "order": 130,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Security, Tenancy, Testing, Diagnostics, and Deployment Recipes for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "cookbook platform",
      "security, tenancy, testing, diagnostics, and deployment recipes"
    ],
    "aliases": [],
    "pageType": "cookbook",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 164,
    "id": "live-applications",
    "slug": "applications",
    "path": "applications",
    "method": "applications",
    "routeName": "applications",
    "view": "docs.live.applications",
    "source": "resources/views/docs/live/applications.md",
    "docPath": "live/applications",
    "title": "Complete Live Applications",
    "label": "Complete Live Applications",
    "book": "cookbook-applications",
    "group": "applications",
    "order": 140,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Complete Live Applications for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "applications",
      "complete live applications"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 165,
    "id": "live-applications-live-essentials",
    "slug": "applications/live-essentials",
    "path": "applications/live-essentials",
    "method": "applicationsLiveEssentials",
    "routeName": "applications.live-essentials",
    "view": "docs.live.applications.live-essentials",
    "source": "resources/views/docs/live/applications/live-essentials.md",
    "docPath": "live/applications/live-essentials",
    "title": "Application A — Live Essentials",
    "label": "Application A — Live Essentials",
    "book": "cookbook-applications",
    "group": "applications",
    "order": 150,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Application A — Live Essentials for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "applications",
      "application a — live essentials"
    ],
    "aliases": [],
    "pageType": "application",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 166,
    "id": "live-applications-component-workshop",
    "slug": "applications/component-workshop",
    "path": "applications/component-workshop",
    "method": "applicationsComponentWorkshop",
    "routeName": "applications.component-workshop",
    "view": "docs.live.applications.component-workshop",
    "source": "resources/views/docs/live/applications/component-workshop.md",
    "docPath": "live/applications/component-workshop",
    "title": "Application B — Component Workshop",
    "label": "Application B — Component Workshop",
    "book": "cookbook-applications",
    "group": "applications",
    "order": 160,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Application B — Component Workshop for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "applications",
      "application b — component workshop"
    ],
    "aliases": [],
    "pageType": "application",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 167,
    "id": "live-applications-hybrid-collaboration-board",
    "slug": "applications/hybrid-collaboration-board",
    "path": "applications/hybrid-collaboration-board",
    "method": "applicationsHybridCollaborationBoard",
    "routeName": "applications.hybrid-collaboration-board",
    "view": "docs.live.applications.hybrid-collaboration-board",
    "source": "resources/views/docs/live/applications/hybrid-collaboration-board.md",
    "docPath": "live/applications/hybrid-collaboration-board",
    "title": "Application C — Hybrid Collaboration Board",
    "label": "Application C — Hybrid Collaboration Board",
    "book": "cookbook-applications",
    "group": "applications",
    "order": 170,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Application C — Hybrid Collaboration Board for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "applications",
      "application c — hybrid collaboration board"
    ],
    "aliases": [],
    "pageType": "application",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 168,
    "id": "live-applications-enterprise-operations-workspace",
    "slug": "applications/enterprise-operations-workspace",
    "path": "applications/enterprise-operations-workspace",
    "method": "applicationsEnterpriseOperationsWorkspace",
    "routeName": "applications.enterprise-operations-workspace",
    "view": "docs.live.applications.enterprise-operations-workspace",
    "source": "resources/views/docs/live/applications/enterprise-operations-workspace.md",
    "docPath": "live/applications/enterprise-operations-workspace",
    "title": "Application D — Enterprise Operations Workspace",
    "label": "Application D — Enterprise Operations Workspace",
    "book": "cookbook-applications",
    "group": "applications",
    "order": 180,
    "tocDepth": 4,
    "icon": "tabler-chef-hat",
    "description": "Application D — Enterprise Operations Workspace for RawNode Live.",
    "keywords": [
      "cookbook applications",
      "applications",
      "application d — enterprise operations workspace"
    ],
    "aliases": [],
    "pageType": "application",
    "owner": "live-documentation",
    "surface": "package-public",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "examples/components/Counter.js",
      "src/testing/LiveTestCase.js",
      "src/testing/FakeLiveConnection.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 169,
    "id": "live-internals",
    "slug": "internals",
    "path": "internals",
    "method": "internals",
    "routeName": "internals",
    "view": "docs.live.internals",
    "source": "resources/views/docs/live/internals.md",
    "docPath": "live/internals",
    "title": "Live Internal Architecture",
    "label": "Live Internal Architecture",
    "book": "internals-reference",
    "group": "internals-runtime",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "Live Internal Architecture for RawNode Live.",
    "keywords": [
      "internals reference",
      "internals runtime",
      "live internal architecture"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 170,
    "id": "live-internals-server-runtime",
    "slug": "internals/server-runtime",
    "path": "internals/server-runtime",
    "method": "internalsServerRuntime",
    "routeName": "internals.server-runtime",
    "view": "docs.live.internals.server-runtime",
    "source": "resources/views/docs/live/internals/server-runtime.md",
    "docPath": "live/internals/server-runtime",
    "title": "Server Runtime Internals",
    "label": "Server Runtime Internals",
    "book": "internals-reference",
    "group": "internals-runtime",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "Server Runtime Internals for RawNode Live.",
    "keywords": [
      "internals reference",
      "internals runtime",
      "server runtime internals"
    ],
    "aliases": [],
    "pageType": "internal",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 171,
    "id": "live-internals-protocol-connection",
    "slug": "internals/protocol-connection",
    "path": "internals/protocol-connection",
    "method": "internalsProtocolConnection",
    "routeName": "internals.protocol-connection",
    "view": "docs.live.internals.protocol-connection",
    "source": "resources/views/docs/live/internals/protocol-connection.md",
    "docPath": "live/internals/protocol-connection",
    "title": "Protocol Router and Connection Internals",
    "label": "Protocol Router and Connection Internals",
    "book": "internals-reference",
    "group": "internals-runtime",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "Protocol Router and Connection Internals for RawNode Live.",
    "keywords": [
      "internals reference",
      "internals runtime",
      "protocol router and connection internals"
    ],
    "aliases": [],
    "pageType": "internal",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 172,
    "id": "live-internals-components-trees-props",
    "slug": "internals/components-trees-props",
    "path": "internals/components-trees-props",
    "method": "internalsComponentsTreesProps",
    "routeName": "internals.components-trees-props",
    "view": "docs.live.internals.components-trees-props",
    "source": "resources/views/docs/live/internals/components-trees-props.md",
    "docPath": "live/internals/components-trees-props",
    "title": "Component, Tree, and Props Internals",
    "label": "Component, Tree, and Props Internals",
    "book": "internals-reference",
    "group": "internals-runtime",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "Component, Tree, and Props Internals for RawNode Live.",
    "keywords": [
      "internals reference",
      "internals runtime",
      "component, tree, and props internals"
    ],
    "aliases": [],
    "pageType": "internal",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 173,
    "id": "live-internals-ledger-scheduler",
    "slug": "internals/ledger-scheduler",
    "path": "internals/ledger-scheduler",
    "method": "internalsLedgerScheduler",
    "routeName": "internals.ledger-scheduler",
    "view": "docs.live.internals.ledger-scheduler",
    "source": "resources/views/docs/live/internals/ledger-scheduler.md",
    "docPath": "live/internals/ledger-scheduler",
    "title": "Operation Ledger and Scheduler Internals",
    "label": "Operation Ledger and Scheduler Internals",
    "book": "internals-reference",
    "group": "internals-runtime",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "Operation Ledger and Scheduler Internals for RawNode Live.",
    "keywords": [
      "internals reference",
      "internals runtime",
      "operation ledger and scheduler internals"
    ],
    "aliases": [],
    "pageType": "internal",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 174,
    "id": "live-internals-views-browser",
    "slug": "internals/views-browser",
    "path": "internals/views-browser",
    "method": "internalsViewsBrowser",
    "routeName": "internals.views-browser",
    "view": "docs.live.internals.views-browser",
    "source": "resources/views/docs/live/internals/views-browser.md",
    "docPath": "live/internals/views-browser",
    "title": "View Runtime and Browser Control Plane Internals",
    "label": "View Runtime and Browser Control Plane Internals",
    "book": "internals-reference",
    "group": "internals-platform",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "View Runtime and Browser Control Plane Internals for RawNode Live.",
    "keywords": [
      "internals reference",
      "internals platform",
      "view runtime and browser control plane internals"
    ],
    "aliases": [],
    "pageType": "internal",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 175,
    "id": "live-internals-patch-ownership",
    "slug": "internals/patch-ownership",
    "path": "internals/patch-ownership",
    "method": "internalsPatchOwnership",
    "routeName": "internals.patch-ownership",
    "view": "docs.live.internals.patch-ownership",
    "source": "resources/views/docs/live/internals/patch-ownership.md",
    "docPath": "live/internals/patch-ownership",
    "title": "Patch and Ownership Internals",
    "label": "Patch and Ownership Internals",
    "book": "internals-reference",
    "group": "internals-platform",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "Patch and Ownership Internals for RawNode Live.",
    "keywords": [
      "internals reference",
      "internals platform",
      "patch and ownership internals"
    ],
    "aliases": [],
    "pageType": "internal",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 176,
    "id": "live-internals-resume-state-cluster",
    "slug": "internals/resume-state-cluster",
    "path": "internals/resume-state-cluster",
    "method": "internalsResumeStateCluster",
    "routeName": "internals.resume-state-cluster",
    "view": "docs.live.internals.resume-state-cluster",
    "source": "resources/views/docs/live/internals/resume-state-cluster.md",
    "docPath": "live/internals/resume-state-cluster",
    "title": "Resume, State, and Cluster Internals",
    "label": "Resume, State, and Cluster Internals",
    "book": "internals-reference",
    "group": "internals-platform",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "Resume, State, and Cluster Internals for RawNode Live.",
    "keywords": [
      "internals reference",
      "internals platform",
      "resume, state, and cluster internals"
    ],
    "aliases": [],
    "pageType": "internal",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 177,
    "id": "live-internals-studio-extensions",
    "slug": "internals/studio-extensions",
    "path": "internals/studio-extensions",
    "method": "internalsStudioExtensions",
    "routeName": "internals.studio-extensions",
    "view": "docs.live.internals.studio-extensions",
    "source": "resources/views/docs/live/internals/studio-extensions.md",
    "docPath": "live/internals/studio-extensions",
    "title": "Studio Internals and Extension Contracts",
    "label": "Studio Internals and Extension Contracts",
    "book": "internals-reference",
    "group": "internals-platform",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "Studio Internals and Extension Contracts for RawNode Live.",
    "keywords": [
      "internals reference",
      "internals platform",
      "studio internals and extension contracts"
    ],
    "aliases": [],
    "pageType": "internal",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 178,
    "id": "live-internals-compatibility-deprecations",
    "slug": "internals/compatibility-deprecations",
    "path": "internals/compatibility-deprecations",
    "method": "internalsCompatibilityDeprecations",
    "routeName": "internals.compatibility-deprecations",
    "view": "docs.live.internals.compatibility-deprecations",
    "source": "resources/views/docs/live/internals/compatibility-deprecations.md",
    "docPath": "live/internals/compatibility-deprecations",
    "title": "Compatibility and Deprecation Internals",
    "label": "Compatibility and Deprecation Internals",
    "book": "internals-reference",
    "group": "internals-platform",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "Compatibility and Deprecation Internals for RawNode Live.",
    "keywords": [
      "internals reference",
      "internals platform",
      "compatibility and deprecation internals"
    ],
    "aliases": [],
    "pageType": "internal",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 179,
    "id": "live-reference",
    "slug": "reference",
    "path": "reference",
    "method": "reference",
    "routeName": "reference",
    "view": "docs.live.reference",
    "source": "resources/views/docs/live/reference.md",
    "docPath": "live/reference",
    "title": "RawNode Live Reference",
    "label": "RawNode Live Reference",
    "book": "internals-reference",
    "group": "generated-reference",
    "order": 110,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "RawNode Live Reference for RawNode Live.",
    "keywords": [
      "internals reference",
      "generated reference",
      "rawnode live reference"
    ],
    "aliases": [],
    "pageType": "landing",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  },
  {
    "chapter": 180,
    "id": "live-reference-generated",
    "slug": "reference/generated",
    "path": "reference/generated",
    "method": "referenceGenerated",
    "routeName": "reference.generated",
    "view": "docs.live.reference.generated",
    "source": "resources/views/docs/live/reference/generated.md",
    "docPath": "live/reference/generated",
    "title": "Generated API, Configuration, Protocol, Browser, Event, Metric, Error, Command, Type, and Compatibility Reference",
    "label": "Generated API, Configuration, Protocol, Browser, Event, Metric, Error, Command, Type, and Compatibility Reference",
    "book": "internals-reference",
    "group": "generated-reference",
    "order": 120,
    "tocDepth": 4,
    "icon": "tabler-braces",
    "description": "Generated API, Configuration, Protocol, Browser, Event, Metric, Error, Command, Type, and Compatibility Reference for RawNode Live.",
    "keywords": [
      "internals reference",
      "generated reference",
      "generated api, configuration, protocol, browser, event, metric, error, command, type, and compatibility reference"
    ],
    "aliases": [],
    "pageType": "reference",
    "owner": "live-maintainers",
    "surface": "internal",
    "implementationStatus": "current",
    "evidence": [
      "source-verified"
    ],
    "guaranteeScope": [
      "single-process"
    ],
    "sourceRevision": "2026-08-13",
    "blueprintRevision": "3.0.0",
    "sourceFiles": [
      "src/index.js",
      "src/LiveServiceProvider.js",
      "src/server/LiveRuntime.js",
      "src/components/LiveComponent.js",
      "resources/assets/js/live.js"
    ],
    "tests": [],
    "examples": [],
    "configKeys": [],
    "environmentVariables": [],
    "contentStatus": "planned"
  }
]);

const PAGE_BY_ID = new Map(LIVE_DOCS_PAGES.map((page) => [page.id, page]));
const PAGE_BY_DOC_PATH = new Map(LIVE_DOCS_PAGES.map((page) => [page.docPath, page]));
const PAGE_BY_ROUTE_NAME = new Map(LIVE_DOCS_PAGES.map((page) => [page.routeName, page]));

export function liveDocsPage(value) {
  const key = String(value ?? '').replace(/^\/+|\/+$/g, '');
  return PAGE_BY_ID.get(key) || PAGE_BY_DOC_PATH.get(key) || PAGE_BY_ROUTE_NAME.get(key) || null;
}
export function liveDocsPagesByBook(book) { return LIVE_DOCS_PAGES.filter((page) => page.book === String(book)); }
export function liveDocsPagesByGroup(group) { return LIVE_DOCS_PAGES.filter((page) => page.group === String(group)); }

export function validateLiveDocsCatalog() {
  const errors = [];
  const ids = new Set(); const paths = new Set(); const docs = new Set(); const routes = new Set(); const views = new Set();
  const books = new Set(LIVE_DOCS_BOOKS.map((book) => book.key));
  const groups = new Set(LIVE_DOCS_GROUPS.map((group) => group.key));
  for (const group of LIVE_DOCS_GROUPS) if (!books.has(group.book)) errors.push(`Unknown book [${group.book}] for group [${group.key}].`);
  for (const page of LIVE_DOCS_PAGES) {
    for (const [label, value, set] of [['id',page.id,ids],['path',page.path,paths],['docPath',page.docPath,docs],['routeName',page.routeName,routes],['view',page.view,views]]) {
      if (set.has(value)) errors.push(`Duplicate ${label} [${value}].`); else set.add(value);
    }
    if (!books.has(page.book)) errors.push(`Unknown book [${page.book}] for page [${page.id}].`);
    if (!groups.has(page.group)) errors.push(`Unknown group [${page.group}] for page [${page.id}].`);
    if (!String(page.source || '').endsWith('.md')) errors.push(`Page [${page.id}] requires a Markdown source.`);
  }
  if (LIVE_DOCS_BOOKS.length !== 17) errors.push(`Expected 17 books, received ${LIVE_DOCS_BOOKS.length}.`);
  if (LIVE_DOCS_PAGES.length !== 180) errors.push(`Expected 180 pages, received ${LIVE_DOCS_PAGES.length}.`);
  if (errors.length) { const error = new Error(`Invalid Live documentation catalog:\n- ${errors.join('\n- ')}`); error.code='LIVE_DOCS_CATALOG_INVALID'; error.details=errors; throw error; }
  return true;
}

validateLiveDocsCatalog();
export default LIVE_DOCS_PAGES;
