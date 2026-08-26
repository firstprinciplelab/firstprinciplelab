'use strict';

// config/docs/menus/sdspa/catalog.js

import { deepFreeze } from '../menu-utils.js';

/**
 * Canonical group order for the 50-page RawNode SDSPA handbook.
 *
 * This catalogue is deliberately independent from the rendered sidebar so the
 * same metadata can power route registration, controller maps, search,
 * sitemaps, previous/next navigation, view warming, Studio inspection, and
 * documentation conformance tests.
 */
export const SDSPA_HANDBOOK_GROUPS = deepFreeze([
  {
    "key": "start-here",
    "id": "sdspa-group-start-here",
    "label": "Start Here",
    "icon": "tabler-rocket",
    "description": "Understand SDSPA, build the first page, and see the complete capability map.",
    "order": 10
  },
  {
    "key": "fundamentals",
    "id": "sdspa-group-fundamentals",
    "label": "Fundamentals",
    "icon": "tabler-school",
    "description": "Core concepts, ownership, request modes, layouts, targets, and compatibility.",
    "order": 20
  },
  {
    "key": "application-model",
    "id": "sdspa-group-application-model",
    "label": "The SDSPA Application Model",
    "icon": "tabler-components",
    "description": "Applications, pages, layouts, regions, assets, modules, forms, and integrations.",
    "order": 30
  },
  {
    "key": "routing-rendering",
    "id": "sdspa-group-routing-rendering",
    "label": "Routing and Rendering",
    "icon": "tabler-route",
    "description": "Route models, MVC responses, Studio registration, RNV, Markdown, docs, and head state.",
    "order": 40
  },
  {
    "key": "browser-lifecycle",
    "id": "sdspa-group-browser-lifecycle",
    "label": "Browser Navigation and Lifecycle",
    "icon": "tabler-arrows-exchange",
    "description": "Navigation states, lifecycle events, cancellation, transactions, DOM commits, and accessibility.",
    "order": 50
  },
  {
    "key": "integrations",
    "id": "sdspa-group-integrations",
    "label": "Integrations",
    "icon": "tabler-plug-connected",
    "description": "Reactive, Live, Editor, custom integrations, and explicit ownership boundaries.",
    "order": 60
  },
  {
    "key": "studio-cli",
    "id": "sdspa-group-studio-cli",
    "label": "SDSPA Studio and CLI",
    "icon": "tabler-tools",
    "description": "Definition discovery, validation, manifests, previews, generators, and recursive scaffolding.",
    "order": 70
  },
  {
    "key": "production",
    "id": "sdspa-group-production",
    "label": "Production and Operations",
    "icon": "tabler-building-factory-2",
    "description": "Configuration profiles, security, protocol contracts, observability, testing, and deployment.",
    "order": 80
  }
]);

/** Canonical 50-page RawNode SDSPA handbook catalogue. */
export const SDSPA_HANDBOOK_PAGES = deepFreeze([
  {
    "chapter": 1,
    "id": "sdspa-index",
    "slug": "index",
    "path": "",
    "method": "index",
    "routeName": "index",
    "view": "docs.sdspa.index",
    "source": "resources/views/docs/sdspa/index.md",
    "docPath": "sdspa",
    "title": "RawNode SDSPA",
    "label": "Introduction",
    "group": "start-here",
    "order": 10,
    "tocDepth": 4,
    "icon": "tabler-rocket",
    "description": "Introduce RawNode SDSPA, the problem it solves, and when to use it",
    "keywords": [
      "sdspa",
      "introduction",
      "server-driven"
    ],
    "aliases": [
      "home",
      "landing"
    ]
  },
  {
    "chapter": 2,
    "id": "sdspa-quick-start",
    "slug": "quick-start",
    "path": "quick-start",
    "method": "quickStart",
    "routeName": "quick-start",
    "view": "docs.sdspa.quick-start",
    "source": "resources/views/docs/sdspa/quick-start.md",
    "docPath": "sdspa/quick-start",
    "title": "RawNode SDSPA — Quick Start — Your First SDSPA Page",
    "label": "Quick Start — Your First SDSPA Page",
    "group": "start-here",
    "order": 20,
    "tocDepth": 4,
    "icon": "tabler-bolt",
    "description": "Create and navigate a complete SDSPA page through the shortest supported path",
    "keywords": [
      "quick start",
      "first page",
      "navigation"
    ],
    "aliases": [
      "getting-started",
      "first-page"
    ]
  },
  {
    "chapter": 3,
    "id": "sdspa-overview",
    "slug": "overview",
    "path": "overview",
    "method": "overview",
    "routeName": "overview",
    "view": "docs.sdspa.overview",
    "source": "resources/views/docs/sdspa/overview.md",
    "docPath": "sdspa/overview",
    "title": "RawNode SDSPA — Overview — Architecture and Capability Map",
    "label": "Overview — Architecture and Capability Map",
    "group": "start-here",
    "order": 30,
    "tocDepth": 4,
    "icon": "tabler-map",
    "description": "Map the server, protocol, browser runtime, application model, Studio, and production surface",
    "keywords": [
      "overview",
      "architecture",
      "capability map"
    ],
    "aliases": [
      "architecture-overview"
    ]
  },
  {
    "chapter": 4,
    "id": "sdspa-fundamentals-installation-and-browser-boot",
    "slug": "fundamentals/installation-and-browser-boot",
    "path": "fundamentals/installation-and-browser-boot",
    "method": "fundamentalsInstallationAndBrowserBoot",
    "routeName": "fundamentals.installation-and-browser-boot",
    "view": "docs.sdspa.fundamentals.installation-and-browser-boot",
    "source": "resources/views/docs/sdspa/fundamentals/installation-and-browser-boot.md",
    "docPath": "sdspa/fundamentals/installation-and-browser-boot",
    "title": "RawNode SDSPA — Installation, Enabling, and Browser Boot",
    "label": "Installation, Enabling, and Browser Boot",
    "group": "fundamentals",
    "order": 40,
    "tocDepth": 4,
    "icon": "tabler-power",
    "description": "Enable the server module, publish browser configuration, and boot the singleton client safely",
    "keywords": [
      "installation",
      "enable",
      "browser boot"
    ],
    "aliases": [
      "installation",
      "browser-boot",
      "enabling"
    ]
  },
  {
    "chapter": 5,
    "id": "sdspa-fundamentals-what-is-sdspa",
    "slug": "fundamentals/what-is-sdspa",
    "path": "fundamentals/what-is-sdspa",
    "method": "fundamentalsWhatIsSdspa",
    "routeName": "fundamentals.what-is-sdspa",
    "view": "docs.sdspa.fundamentals.what-is-sdspa",
    "source": "resources/views/docs/sdspa/fundamentals/what-is-sdspa.md",
    "docPath": "sdspa/fundamentals/what-is-sdspa",
    "title": "RawNode SDSPA — What SDSPA Is",
    "label": "What SDSPA Is",
    "group": "fundamentals",
    "order": 50,
    "tocDepth": 4,
    "icon": "tabler-info-circle",
    "description": "Define SDSPA precisely and distinguish it from client-owned routers and partial HTML replacement",
    "keywords": [
      "definition",
      "server driven",
      "spa"
    ],
    "aliases": [
      "what-is"
    ]
  },
  {
    "chapter": 6,
    "id": "sdspa-fundamentals-why-server-driven-spa",
    "slug": "fundamentals/why-server-driven-spa",
    "path": "fundamentals/why-server-driven-spa",
    "method": "fundamentalsWhyServerDrivenSpa",
    "routeName": "fundamentals.why-server-driven-spa",
    "view": "docs.sdspa.fundamentals.why-server-driven-spa",
    "source": "resources/views/docs/sdspa/fundamentals/why-server-driven-spa.md",
    "docPath": "sdspa/fundamentals/why-server-driven-spa",
    "title": "RawNode SDSPA — Why Server-Driven SPA?",
    "label": "Why Server-Driven SPA?",
    "group": "fundamentals",
    "order": 60,
    "tocDepth": 4,
    "icon": "tabler-bulb",
    "description": "Explain the architectural benefits and tradeoffs of server-authoritative application navigation",
    "keywords": [
      "why",
      "server-driven spa",
      "tradeoffs"
    ],
    "aliases": [
      "why-sdspa"
    ]
  },
  {
    "chapter": 7,
    "id": "sdspa-fundamentals-mental-model",
    "slug": "fundamentals/mental-model",
    "path": "fundamentals/mental-model",
    "method": "fundamentalsMentalModel",
    "routeName": "fundamentals.mental-model",
    "view": "docs.sdspa.fundamentals.mental-model",
    "source": "resources/views/docs/sdspa/fundamentals/mental-model.md",
    "docPath": "sdspa/fundamentals/mental-model",
    "title": "RawNode SDSPA — The SDSPA Mental Model",
    "label": "The SDSPA Mental Model",
    "group": "fundamentals",
    "order": 70,
    "tocDepth": 4,
    "icon": "tabler-brain",
    "description": "Build a precise model of routes, destination descriptors, browser transactions, and persistent shells",
    "keywords": [
      "mental model",
      "descriptor",
      "transaction"
    ],
    "aliases": [
      "mental-model"
    ]
  },
  {
    "chapter": 8,
    "id": "sdspa-fundamentals-ownership",
    "slug": "fundamentals/ownership",
    "path": "fundamentals/ownership",
    "method": "fundamentalsOwnership",
    "routeName": "fundamentals.ownership",
    "view": "docs.sdspa.fundamentals.ownership",
    "source": "resources/views/docs/sdspa/fundamentals/ownership.md",
    "docPath": "sdspa/fundamentals/ownership",
    "title": "RawNode SDSPA — Ownership Model and Runtime Boundaries",
    "label": "Ownership Model and Runtime Boundaries",
    "group": "fundamentals",
    "order": 80,
    "tocDepth": 4,
    "icon": "tabler-key",
    "description": "Define navigation, shell, page, region, module, Live, Reactive, and Editor ownership",
    "keywords": [
      "ownership",
      "boundaries",
      "navigation authority"
    ],
    "aliases": [
      "runtime-boundaries",
      "integration-ownership"
    ]
  },
  {
    "chapter": 9,
    "id": "sdspa-fundamentals-requests-and-navigation",
    "slug": "fundamentals/requests-and-navigation",
    "path": "fundamentals/requests-and-navigation",
    "method": "fundamentalsRequestsAndNavigation",
    "routeName": "fundamentals.requests-and-navigation",
    "view": "docs.sdspa.fundamentals.requests-and-navigation",
    "source": "resources/views/docs/sdspa/fundamentals/requests-and-navigation.md",
    "docPath": "sdspa/fundamentals/requests-and-navigation",
    "title": "RawNode SDSPA — Initial Request vs SDSPA Navigation",
    "label": "Initial Request vs SDSPA Navigation",
    "group": "fundamentals",
    "order": 90,
    "tocDepth": 4,
    "icon": "tabler-arrows-right-left",
    "description": "Compare full-document requests with intercepted SDSPA requests using the same server route",
    "keywords": [
      "initial request",
      "navigation",
      "document"
    ],
    "aliases": [
      "initial-request-vs-navigation"
    ]
  },
  {
    "chapter": 10,
    "id": "sdspa-fundamentals-pages-views-routes-applications",
    "slug": "fundamentals/pages-views-routes-applications",
    "path": "fundamentals/pages-views-routes-applications",
    "method": "fundamentalsPagesViewsRoutesApplications",
    "routeName": "fundamentals.pages-views-routes-applications",
    "view": "docs.sdspa.fundamentals.pages-views-routes-applications",
    "source": "resources/views/docs/sdspa/fundamentals/pages-views-routes-applications.md",
    "docPath": "sdspa/fundamentals/pages-views-routes-applications",
    "title": "RawNode SDSPA — Pages vs Views vs Routes vs Applications",
    "label": "Pages vs Views vs Routes vs Applications",
    "group": "fundamentals",
    "order": 100,
    "tocDepth": 4,
    "icon": "tabler-hierarchy-3",
    "description": "Separate the responsibilities of route activation, page definitions, source views, layouts, and applications",
    "keywords": [
      "pages",
      "views",
      "routes",
      "applications"
    ],
    "aliases": [
      "pages-vs-views-vs-routes"
    ]
  },
  {
    "chapter": 11,
    "id": "sdspa-fundamentals-layouts-and-targets",
    "slug": "fundamentals/layouts-and-targets",
    "path": "fundamentals/layouts-and-targets",
    "method": "fundamentalsLayoutsAndTargets",
    "routeName": "fundamentals.layouts-and-targets",
    "view": "docs.sdspa.fundamentals.layouts-and-targets",
    "source": "resources/views/docs/sdspa/fundamentals/layouts-and-targets.md",
    "docPath": "sdspa/fundamentals/layouts-and-targets",
    "title": "RawNode SDSPA — Layouts, Targets, and Shell Compatibility",
    "label": "Layouts, Targets, and Shell Compatibility",
    "group": "fundamentals",
    "order": 110,
    "tocDepth": 4,
    "icon": "tabler-layout-dashboard",
    "description": "Understand page targets, layout targets, compatibility keys, builds, and shell persistence",
    "keywords": [
      "layouts",
      "targets",
      "compatibility"
    ],
    "aliases": [
      "shell-compatibility"
    ]
  },
  {
    "chapter": 12,
    "id": "sdspa-application-model-pages",
    "slug": "application-model/pages",
    "path": "application-model/pages",
    "method": "applicationModelPages",
    "routeName": "application-model.pages",
    "view": "docs.sdspa.application-model.pages",
    "source": "resources/views/docs/sdspa/application-model/pages.md",
    "docPath": "sdspa/application-model/pages",
    "title": "RawNode SDSPA — Page Definitions, Data, and Variables",
    "label": "Page Definitions, Data, and Variables",
    "group": "application-model",
    "order": 120,
    "tocDepth": 4,
    "icon": "tabler-file-description",
    "description": "Define page identity, routes, data providers, variables, policies, and destination behavior",
    "keywords": [
      "page definition",
      "data",
      "variables"
    ],
    "aliases": [
      "pages"
    ]
  },
  {
    "chapter": 13,
    "id": "sdspa-application-model-applications",
    "slug": "application-model/applications",
    "path": "application-model/applications",
    "method": "applicationModelApplications",
    "routeName": "application-model.applications",
    "view": "docs.sdspa.application-model.applications",
    "source": "resources/views/docs/sdspa/application-model/applications.md",
    "docPath": "sdspa/application-model/applications",
    "title": "RawNode SDSPA — Application Definitions",
    "label": "Application Definitions",
    "group": "application-model",
    "order": 130,
    "tocDepth": 4,
    "icon": "tabler-apps",
    "description": "Compose pages, layouts, regions, modules, integrations, middleware, and security into an application boundary",
    "keywords": [
      "application definition",
      "composition",
      "application"
    ],
    "aliases": [
      "applications"
    ]
  },
  {
    "chapter": 14,
    "id": "sdspa-application-model-layouts",
    "slug": "application-model/layouts",
    "path": "application-model/layouts",
    "method": "applicationModelLayouts",
    "routeName": "application-model.layouts",
    "view": "docs.sdspa.application-model.layouts",
    "source": "resources/views/docs/sdspa/application-model/layouts.md",
    "docPath": "sdspa/application-model/layouts",
    "title": "RawNode SDSPA — Layout Definitions",
    "label": "Layout Definitions",
    "group": "application-model",
    "order": 140,
    "tocDepth": 4,
    "icon": "tabler-layout",
    "description": "Model persistent shells, outlets, compatibility, layout assets, and layout-owned modules",
    "keywords": [
      "layout definition",
      "shell",
      "outlet"
    ],
    "aliases": [
      "layouts"
    ]
  },
  {
    "chapter": 15,
    "id": "sdspa-application-model-regions",
    "slug": "application-model/regions",
    "path": "application-model/regions",
    "method": "applicationModelRegions",
    "routeName": "application-model.regions",
    "view": "docs.sdspa.application-model.regions",
    "source": "resources/views/docs/sdspa/application-model/regions.md",
    "docPath": "sdspa/application-model/regions",
    "title": "RawNode SDSPA — Region Definitions",
    "label": "Region Definitions",
    "group": "application-model",
    "order": 150,
    "tocDepth": 4,
    "icon": "tabler-box-align-left",
    "description": "Model independently transactional DOM regions, mutation modes, persistence, and ownership",
    "keywords": [
      "regions",
      "dom region",
      "morph"
    ],
    "aliases": [
      "regions"
    ]
  },
  {
    "chapter": 16,
    "id": "sdspa-application-model-assets",
    "slug": "application-model/assets",
    "path": "application-model/assets",
    "method": "applicationModelAssets",
    "routeName": "application-model.assets",
    "view": "docs.sdspa.application-model.assets",
    "source": "resources/views/docs/sdspa/application-model/assets.md",
    "docPath": "sdspa/application-model/assets",
    "title": "RawNode SDSPA — Asset Definitions",
    "label": "Asset Definitions",
    "group": "application-model",
    "order": 160,
    "tocDepth": 4,
    "icon": "tabler-file-code-2",
    "description": "Declare styles, scripts, preload behavior, criticality, scope, ownership, and unloading",
    "keywords": [
      "assets",
      "styles",
      "scripts"
    ],
    "aliases": [
      "assets"
    ]
  },
  {
    "chapter": 17,
    "id": "sdspa-application-model-modules",
    "slug": "application-model/modules",
    "path": "application-model/modules",
    "method": "applicationModelModules",
    "routeName": "application-model.modules",
    "view": "docs.sdspa.application-model.modules",
    "source": "resources/views/docs/sdspa/application-model/modules.md",
    "docPath": "sdspa/application-model/modules",
    "title": "RawNode SDSPA — Browser Module Definitions",
    "label": "Browser Module Definitions",
    "group": "application-model",
    "order": 170,
    "tocDepth": 4,
    "icon": "tabler-packages",
    "description": "Declare importable browser modules, dependencies, lifecycle hooks, timeouts, and ownership",
    "keywords": [
      "browser modules",
      "module definition",
      "esm"
    ],
    "aliases": [
      "modules"
    ]
  },
  {
    "chapter": 18,
    "id": "sdspa-application-model-forms",
    "slug": "application-model/forms",
    "path": "application-model/forms",
    "method": "applicationModelForms",
    "routeName": "application-model.forms",
    "view": "docs.sdspa.application-model.forms",
    "source": "resources/views/docs/sdspa/application-model/forms.md",
    "docPath": "sdspa/application-model/forms",
    "title": "RawNode SDSPA — Form Definitions",
    "label": "Form Definitions",
    "group": "application-model",
    "order": 180,
    "tocDepth": 4,
    "icon": "tabler-forms",
    "description": "Describe SDSPA-aware form actions, variables, interception, validation, and progressive enhancement",
    "keywords": [
      "forms",
      "validation",
      "submission"
    ],
    "aliases": [
      "forms"
    ]
  },
  {
    "chapter": 19,
    "id": "sdspa-application-model-integrations",
    "slug": "application-model/integrations",
    "path": "application-model/integrations",
    "method": "applicationModelIntegrations",
    "routeName": "application-model.integrations",
    "view": "docs.sdspa.application-model.integrations",
    "source": "resources/views/docs/sdspa/application-model/integrations.md",
    "docPath": "sdspa/application-model/integrations",
    "title": "RawNode SDSPA — Integration Definitions",
    "label": "Integration Definitions",
    "group": "application-model",
    "order": 190,
    "tocDepth": 4,
    "icon": "tabler-plug",
    "description": "Coordinate other RawNode browser runtimes without creating competing navigation owners",
    "keywords": [
      "integration definition",
      "runtime integration",
      "ownership"
    ],
    "aliases": [
      "integrations"
    ]
  },
  {
    "chapter": 20,
    "id": "sdspa-routing-models",
    "slug": "routing/models",
    "path": "routing/models",
    "method": "routingModels",
    "routeName": "routing.models",
    "view": "docs.sdspa.routing.models",
    "source": "resources/views/docs/sdspa/routing/models.md",
    "docPath": "sdspa/routing/models",
    "title": "RawNode SDSPA — SDSPA Routing Models",
    "label": "SDSPA Routing Models",
    "group": "routing-rendering",
    "order": 200,
    "tocDepth": 4,
    "icon": "tabler-route",
    "description": "Compare direct SDSPA routes, aliases, MVC responses, Studio pages, Live pages, and route registrars",
    "keywords": [
      "routing models",
      "router",
      "mvc"
    ],
    "aliases": [
      "routing"
    ]
  },
  {
    "chapter": 21,
    "id": "sdspa-routing-router-sdspa",
    "slug": "routing/router-sdspa",
    "path": "routing/router-sdspa",
    "method": "routingRouterSdspa",
    "routeName": "routing.router-sdspa",
    "view": "docs.sdspa.routing.router-sdspa",
    "source": "resources/views/docs/sdspa/routing/router-sdspa.md",
    "docPath": "sdspa/routing/router-sdspa",
    "title": "RawNode SDSPA — Router.sdspa()",
    "label": "Router.sdspa()",
    "group": "routing-rendering",
    "order": 210,
    "tocDepth": 4,
    "icon": "tabler-route-alt-left",
    "description": "Register explicit server-driven page routes through the canonical SDSPA routing surface",
    "keywords": [
      "router.sdspa",
      "routing",
      "page route"
    ],
    "aliases": [
      "router-sdspa"
    ]
  },
  {
    "chapter": 22,
    "id": "sdspa-routing-router-spa",
    "slug": "routing/router-spa",
    "path": "routing/router-spa",
    "method": "routingRouterSpa",
    "routeName": "routing.router-spa",
    "view": "docs.sdspa.routing.router-spa",
    "source": "resources/views/docs/sdspa/routing/router-spa.md",
    "docPath": "sdspa/routing/router-spa",
    "title": "RawNode SDSPA — Router.spa() and Compatibility Aliases",
    "label": "Router.spa() and Compatibility Aliases",
    "group": "routing-rendering",
    "order": 220,
    "tocDepth": 4,
    "icon": "tabler-route-2",
    "description": "Use the concise compatibility alias and understand how it converges on the canonical route implementation",
    "keywords": [
      "router.spa",
      "aliases",
      "compatibility"
    ],
    "aliases": [
      "router-spa"
    ]
  },
  {
    "chapter": 23,
    "id": "sdspa-routing-conventional-mvc",
    "slug": "routing/conventional-mvc",
    "path": "routing/conventional-mvc",
    "method": "routingConventionalMvc",
    "routeName": "routing.conventional-mvc",
    "view": "docs.sdspa.routing.conventional-mvc",
    "source": "resources/views/docs/sdspa/routing/conventional-mvc.md",
    "docPath": "sdspa/routing/conventional-mvc",
    "title": "RawNode SDSPA — Conventional MVC — Router.get() with res.render() and res.docs()",
    "label": "Conventional MVC — Router.get() with res.render() and res.docs()",
    "group": "routing-rendering",
    "order": 230,
    "tocDepth": 4,
    "icon": "tabler-box-multiple",
    "description": "Publish SDSPA-aware responses from controllers while preserving ordinary MVC routing",
    "keywords": [
      "router.get",
      "res.render",
      "res.docs",
      "mvc"
    ],
    "aliases": [
      "mvc",
      "res-render",
      "res-docs"
    ]
  },
  {
    "chapter": 24,
    "id": "sdspa-routing-register-sdspa-page",
    "slug": "routing/register-sdspa-page",
    "path": "routing/register-sdspa-page",
    "method": "routingRegisterSdspaPage",
    "routeName": "routing.register-sdspa-page",
    "view": "docs.sdspa.routing.register-sdspa-page",
    "source": "resources/views/docs/sdspa/routing/register-sdspa-page.md",
    "docPath": "sdspa/routing/register-sdspa-page",
    "title": "RawNode SDSPA — Studio Pages — registerSdspaPage() and Route Activation",
    "label": "Studio Pages — registerSdspaPage() and Route Activation",
    "group": "routing-rendering",
    "order": 240,
    "tocDepth": 4,
    "icon": "tabler-file-plus",
    "description": "Compile application-owned page definitions into Router.sdspa() registrations and activate generated registrars",
    "keywords": [
      "registerSdspaPage",
      "studio page",
      "route activation"
    ],
    "aliases": [
      "studio-pages",
      "route-activation"
    ]
  },
  {
    "chapter": 25,
    "id": "sdspa-routing-groups-and-middleware",
    "slug": "routing/groups-and-middleware",
    "path": "routing/groups-and-middleware",
    "method": "routingGroupsAndMiddleware",
    "routeName": "routing.groups-and-middleware",
    "view": "docs.sdspa.routing.groups-and-middleware",
    "source": "resources/views/docs/sdspa/routing/groups-and-middleware.md",
    "docPath": "sdspa/routing/groups-and-middleware",
    "title": "RawNode SDSPA — Route Groups, Names, Parameters, Middleware, and Authorization",
    "label": "Route Groups, Names, Parameters, Middleware, and Authorization",
    "group": "routing-rendering",
    "order": 250,
    "tocDepth": 4,
    "icon": "tabler-folders",
    "description": "Compose prefixes, route names, parameters, middleware, guards, and authorization for SDSPA routes",
    "keywords": [
      "route groups",
      "named routes",
      "parameters",
      "middleware",
      "authorization"
    ],
    "aliases": [
      "route-groups",
      "named-routes",
      "middleware"
    ]
  },
  {
    "chapter": 26,
    "id": "sdspa-rendering-rnv",
    "slug": "rendering/rnv",
    "path": "rendering/rnv",
    "method": "renderingRnv",
    "routeName": "rendering.rnv",
    "view": "docs.sdspa.rendering.rnv",
    "source": "resources/views/docs/sdspa/rendering/rnv.md",
    "docPath": "sdspa/rendering/rnv",
    "title": "RawNode SDSPA — RNV Pages",
    "label": "RNV Pages",
    "group": "routing-rendering",
    "order": 260,
    "tocDepth": 4,
    "icon": "tabler-template",
    "description": "Render RawNode View templates as SDSPA page content inside compatible shells",
    "keywords": [
      "rnv",
      "rawnode view",
      "templates"
    ],
    "aliases": [
      "rnv-pages"
    ]
  },
  {
    "chapter": 27,
    "id": "sdspa-rendering-markdown",
    "slug": "rendering/markdown",
    "path": "rendering/markdown",
    "method": "renderingMarkdown",
    "routeName": "rendering.markdown",
    "view": "docs.sdspa.rendering.markdown",
    "source": "resources/views/docs/sdspa/rendering/markdown.md",
    "docPath": "sdspa/rendering/markdown",
    "title": "RawNode SDSPA — Markdown and Documentation View Formats",
    "label": "Markdown and Documentation View Formats",
    "group": "routing-rendering",
    "order": 270,
    "tocDepth": 4,
    "icon": "tabler-markdown",
    "description": "Render generic Markdown or documentation-aware Markdown as first-class SDSPA pages",
    "keywords": [
      "markdown",
      "docs format",
      "view format"
    ],
    "aliases": [
      "markdown-pages",
      "view-formats"
    ]
  },
  {
    "chapter": 28,
    "id": "sdspa-rendering-documentation",
    "slug": "rendering/documentation",
    "path": "rendering/documentation",
    "method": "renderingDocumentation",
    "routeName": "rendering.documentation",
    "view": "docs.sdspa.rendering.documentation",
    "source": "resources/views/docs/sdspa/rendering/documentation.md",
    "docPath": "sdspa/rendering/documentation",
    "title": "RawNode SDSPA — Documentation Applications and Nested Documentation Contexts",
    "label": "Documentation Applications and Nested Documentation Contexts",
    "group": "routing-rendering",
    "order": 280,
    "tocDepth": 4,
    "icon": "tabler-books",
    "description": "Build persistent documentation shells, context-specific sidebars, nested sections, and Markdown catalogs",
    "keywords": [
      "documentation application",
      "nested docs",
      "sidebar"
    ],
    "aliases": [
      "documentation-applications",
      "nested-documentation"
    ]
  },
  {
    "chapter": 29,
    "id": "sdspa-rendering-head-and-errors",
    "slug": "rendering/head-and-errors",
    "path": "rendering/head-and-errors",
    "method": "renderingHeadAndErrors",
    "routeName": "rendering.head-and-errors",
    "view": "docs.sdspa.rendering.head-and-errors",
    "source": "resources/views/docs/sdspa/rendering/head-and-errors.md",
    "docPath": "sdspa/rendering/head-and-errors",
    "title": "RawNode SDSPA — Head, Status, Redirect, and Error Rendering",
    "label": "Head, Status, Redirect, and Error Rendering",
    "group": "routing-rendering",
    "order": 290,
    "tocDepth": 4,
    "icon": "tabler-browser",
    "description": "Reconcile title and head state while handling status codes, redirects, validation errors, and page errors",
    "keywords": [
      "head",
      "status",
      "redirect",
      "errors"
    ],
    "aliases": [
      "head-management",
      "redirects",
      "error-rendering"
    ]
  },
  {
    "chapter": 30,
    "id": "sdspa-lifecycle-navigation-state-machine",
    "slug": "lifecycle/navigation-state-machine",
    "path": "lifecycle/navigation-state-machine",
    "method": "lifecycleNavigationStateMachine",
    "routeName": "lifecycle.navigation-state-machine",
    "view": "docs.sdspa.lifecycle.navigation-state-machine",
    "source": "resources/views/docs/sdspa/lifecycle/navigation-state-machine.md",
    "docPath": "sdspa/lifecycle/navigation-state-machine",
    "title": "RawNode SDSPA — Navigation State Machine",
    "label": "Navigation State Machine",
    "group": "browser-lifecycle",
    "order": 300,
    "tocDepth": 4,
    "icon": "tabler-list-numbers",
    "description": "Understand every navigation state from interception through ready, failed, or cancelled",
    "keywords": [
      "navigation state",
      "state machine",
      "client"
    ],
    "aliases": [
      "navigation-lifecycle"
    ]
  },
  {
    "chapter": 31,
    "id": "sdspa-lifecycle-events",
    "slug": "lifecycle/events",
    "path": "lifecycle/events",
    "method": "lifecycleEvents",
    "routeName": "lifecycle.events",
    "view": "docs.sdspa.lifecycle.events",
    "source": "resources/views/docs/sdspa/lifecycle/events.md",
    "docPath": "sdspa/lifecycle/events",
    "title": "RawNode SDSPA — Lifecycle Events",
    "label": "Lifecycle Events",
    "group": "browser-lifecycle",
    "order": 310,
    "tocDepth": 4,
    "icon": "tabler-broadcast",
    "description": "Observe navigation, assets, page departure, DOM commit, activation, readiness, cancellation, and failure events",
    "keywords": [
      "lifecycle events",
      "events",
      "navigation"
    ],
    "aliases": [
      "events"
    ]
  },
  {
    "chapter": 32,
    "id": "sdspa-lifecycle-links-forms-and-programmatic-navigation",
    "slug": "lifecycle/links-forms-and-programmatic-navigation",
    "path": "lifecycle/links-forms-and-programmatic-navigation",
    "method": "lifecycleLinksFormsAndProgrammaticNavigation",
    "routeName": "lifecycle.links-forms-and-programmatic-navigation",
    "view": "docs.sdspa.lifecycle.links-forms-and-programmatic-navigation",
    "source": "resources/views/docs/sdspa/lifecycle/links-forms-and-programmatic-navigation.md",
    "docPath": "sdspa/lifecycle/links-forms-and-programmatic-navigation",
    "title": "RawNode SDSPA — Links, Forms, and Programmatic Navigation",
    "label": "Links, Forms, and Programmatic Navigation",
    "group": "browser-lifecycle",
    "order": 320,
    "tocDepth": 4,
    "icon": "tabler-click",
    "description": "Use normal links, intercepted forms, navigate(), and progressive enhancement safely",
    "keywords": [
      "links",
      "forms",
      "programmatic navigation"
    ],
    "aliases": [
      "link-navigation",
      "form-navigation",
      "programmatic-navigation"
    ]
  },
  {
    "chapter": 33,
    "id": "sdspa-lifecycle-page-modules",
    "slug": "lifecycle/page-modules",
    "path": "lifecycle/page-modules",
    "method": "lifecyclePageModules",
    "routeName": "lifecycle.page-modules",
    "view": "docs.sdspa.lifecycle.page-modules",
    "source": "resources/views/docs/sdspa/lifecycle/page-modules.md",
    "docPath": "sdspa/lifecycle/page-modules",
    "title": "RawNode SDSPA — Page and Browser Module Lifecycles",
    "label": "Page and Browser Module Lifecycles",
    "group": "browser-lifecycle",
    "order": 330,
    "tocDepth": 4,
    "icon": "tabler-box-seam",
    "description": "Understand outgoing page teardown, incoming module preparation, activation, cleanup, and ownership",
    "keywords": [
      "page lifecycle",
      "browser modules",
      "cleanup"
    ],
    "aliases": [
      "page-lifecycle",
      "browser-module-lifecycle"
    ]
  },
  {
    "chapter": 34,
    "id": "sdspa-lifecycle-module-hooks",
    "slug": "lifecycle/module-hooks",
    "path": "lifecycle/module-hooks",
    "method": "lifecycleModuleHooks",
    "routeName": "lifecycle.module-hooks",
    "view": "docs.sdspa.lifecycle.module-hooks",
    "source": "resources/views/docs/sdspa/lifecycle/module-hooks.md",
    "docPath": "sdspa/lifecycle/module-hooks",
    "title": "RawNode SDSPA — mount(), unmount(), activate(), and deactivate()",
    "label": "mount(), unmount(), activate(), and deactivate()",
    "group": "browser-lifecycle",
    "order": 340,
    "tocDepth": 4,
    "icon": "tabler-function",
    "description": "Implement browser lifecycle hooks that are abortable, idempotent, leak-safe, and transaction-aware",
    "keywords": [
      "mount",
      "unmount",
      "activate",
      "deactivate"
    ],
    "aliases": [
      "mount-unmount",
      "module-lifecycle-hooks"
    ]
  },
  {
    "chapter": 35,
    "id": "sdspa-lifecycle-cancellation",
    "slug": "lifecycle/cancellation",
    "path": "lifecycle/cancellation",
    "method": "lifecycleCancellation",
    "routeName": "lifecycle.cancellation",
    "view": "docs.sdspa.lifecycle.cancellation",
    "source": "resources/views/docs/sdspa/lifecycle/cancellation.md",
    "docPath": "sdspa/lifecycle/cancellation",
    "title": "RawNode SDSPA — AbortSignal, Cancellation, and Superseded Navigation",
    "label": "AbortSignal, Cancellation, and Superseded Navigation",
    "group": "browser-lifecycle",
    "order": 350,
    "tocDepth": 4,
    "icon": "tabler-player-stop",
    "description": "Handle user cancellation, newer navigations, timeouts, abort propagation, and safe cleanup",
    "keywords": [
      "AbortSignal",
      "cancellation",
      "superseded navigation"
    ],
    "aliases": [
      "abort-signal",
      "superseded-navigation"
    ]
  },
  {
    "chapter": 36,
    "id": "sdspa-lifecycle-assets",
    "slug": "lifecycle/assets",
    "path": "lifecycle/assets",
    "method": "lifecycleAssets",
    "routeName": "lifecycle.assets",
    "view": "docs.sdspa.lifecycle.assets",
    "source": "resources/views/docs/sdspa/lifecycle/assets.md",
    "docPath": "sdspa/lifecycle/assets",
    "title": "RawNode SDSPA — Asset Transactions, Dependencies, and Import Maps",
    "label": "Asset Transactions, Dependencies, and Import Maps",
    "group": "browser-lifecycle",
    "order": 360,
    "tocDepth": 4,
    "icon": "tabler-packages",
    "description": "Prepare required assets and module graphs before commit using deterministic import-map-aware transactions",
    "keywords": [
      "asset transaction",
      "dependencies",
      "import maps"
    ],
    "aliases": [
      "asset-transactions",
      "import-maps"
    ]
  },
  {
    "chapter": 37,
    "id": "sdspa-lifecycle-regions-and-dom",
    "slug": "lifecycle/regions-and-dom",
    "path": "lifecycle/regions-and-dom",
    "method": "lifecycleRegionsAndDom",
    "routeName": "lifecycle.regions-and-dom",
    "view": "docs.sdspa.lifecycle.regions-and-dom",
    "source": "resources/views/docs/sdspa/lifecycle/regions-and-dom.md",
    "docPath": "sdspa/lifecycle/regions-and-dom",
    "title": "RawNode SDSPA — Regions, Head Reconciliation, DOM Commit, Morphing, and Rollback",
    "label": "Regions, Head Reconciliation, DOM Commit, Morphing, and Rollback",
    "group": "browser-lifecycle",
    "order": 370,
    "tocDepth": 4,
    "icon": "tabler-transform",
    "description": "Commit page, region, and head changes transactionally with morphing, replacement, and rollback",
    "keywords": [
      "regions",
      "head",
      "dom commit",
      "morphing",
      "rollback"
    ],
    "aliases": [
      "transactional-regions",
      "dom-commit",
      "morphing",
      "rollback"
    ]
  },
  {
    "chapter": 38,
    "id": "sdspa-lifecycle-cache-prefetch-hydration-transitions",
    "slug": "lifecycle/cache-prefetch-hydration-transitions",
    "path": "lifecycle/cache-prefetch-hydration-transitions",
    "method": "lifecycleCachePrefetchHydrationTransitions",
    "routeName": "lifecycle.cache-prefetch-hydration-transitions",
    "view": "docs.sdspa.lifecycle.cache-prefetch-hydration-transitions",
    "source": "resources/views/docs/sdspa/lifecycle/cache-prefetch-hydration-transitions.md",
    "docPath": "sdspa/lifecycle/cache-prefetch-hydration-transitions",
    "title": "RawNode SDSPA — Cache, Prefetch, Hydration, and Transitions",
    "label": "Cache, Prefetch, Hydration, and Transitions",
    "group": "browser-lifecycle",
    "order": 380,
    "tocDepth": 4,
    "icon": "tabler-bolt",
    "description": "Coordinate cached descriptors, intent prefetching, hydration, transition timing, and resource ownership",
    "keywords": [
      "cache",
      "prefetch",
      "hydration",
      "transitions"
    ],
    "aliases": [
      "cache-and-prefetch",
      "hydration",
      "transitions"
    ]
  },
  {
    "chapter": 39,
    "id": "sdspa-lifecycle-history-focus-scroll-accessibility",
    "slug": "lifecycle/history-focus-scroll-accessibility",
    "path": "lifecycle/history-focus-scroll-accessibility",
    "method": "lifecycleHistoryFocusScrollAccessibility",
    "routeName": "lifecycle.history-focus-scroll-accessibility",
    "view": "docs.sdspa.lifecycle.history-focus-scroll-accessibility",
    "source": "resources/views/docs/sdspa/lifecycle/history-focus-scroll-accessibility.md",
    "docPath": "sdspa/lifecycle/history-focus-scroll-accessibility",
    "title": "RawNode SDSPA — Scroll, Focus, History, Anchors, and Accessibility",
    "label": "Scroll, Focus, History, Anchors, and Accessibility",
    "group": "browser-lifecycle",
    "order": 390,
    "tocDepth": 4,
    "icon": "tabler-accessible",
    "description": "Preserve history semantics, restore focus and scroll, honor anchors, and announce navigation accessibly",
    "keywords": [
      "scroll",
      "focus",
      "history",
      "anchors",
      "accessibility"
    ],
    "aliases": [
      "history-and-accessibility"
    ]
  },
  {
    "chapter": 40,
    "id": "sdspa-integrations-reactive",
    "slug": "integrations/reactive",
    "path": "integrations/reactive",
    "method": "integrationsReactive",
    "routeName": "integrations.reactive",
    "view": "docs.sdspa.integrations.reactive",
    "source": "resources/views/docs/sdspa/integrations/reactive.md",
    "docPath": "sdspa/integrations/reactive",
    "title": "RawNode SDSPA — Reactive Integration",
    "label": "Reactive Integration",
    "group": "integrations",
    "order": 400,
    "tocDepth": 4,
    "icon": "tabler-atom",
    "description": "Activate and dispose Reactive-owned islands inside SDSPA-committed content",
    "keywords": [
      "reactive",
      "integration",
      "islands"
    ],
    "aliases": [
      "reactive-integration"
    ]
  },
  {
    "chapter": 41,
    "id": "sdspa-integrations-live",
    "slug": "integrations/live",
    "path": "integrations/live",
    "method": "integrationsLive",
    "routeName": "integrations.live",
    "view": "docs.sdspa.integrations.live",
    "source": "resources/views/docs/sdspa/integrations/live.md",
    "docPath": "sdspa/integrations/live",
    "title": "RawNode SDSPA — Live Integration",
    "label": "Live Integration",
    "group": "integrations",
    "order": 410,
    "tocDepth": 4,
    "icon": "tabler-wave-sine",
    "description": "Host RawNode Live components inside SDSPA shells while preserving one navigation authority",
    "keywords": [
      "live",
      "integration",
      "components"
    ],
    "aliases": [
      "live-integration"
    ]
  },
  {
    "chapter": 42,
    "id": "sdspa-integrations-editor",
    "slug": "integrations/editor",
    "path": "integrations/editor",
    "method": "integrationsEditor",
    "routeName": "integrations.editor",
    "view": "docs.sdspa.integrations.editor",
    "source": "resources/views/docs/sdspa/integrations/editor.md",
    "docPath": "sdspa/integrations/editor",
    "title": "RawNode SDSPA — Editor Integration",
    "label": "Editor Integration",
    "group": "integrations",
    "order": 420,
    "tocDepth": 4,
    "icon": "tabler-edit",
    "description": "Host Editor-owned workspaces and lifecycle-managed editing surfaces inside SDSPA applications",
    "keywords": [
      "editor",
      "integration",
      "workspace"
    ],
    "aliases": [
      "editor-integration"
    ]
  },
  {
    "chapter": 43,
    "id": "sdspa-integrations-custom",
    "slug": "integrations/custom",
    "path": "integrations/custom",
    "method": "integrationsCustom",
    "routeName": "integrations.custom",
    "view": "docs.sdspa.integrations.custom",
    "source": "resources/views/docs/sdspa/integrations/custom.md",
    "docPath": "sdspa/integrations/custom",
    "title": "RawNode SDSPA — Custom Integrations and Integration Ownership",
    "label": "Custom Integrations and Integration Ownership",
    "group": "integrations",
    "order": 430,
    "tocDepth": 4,
    "icon": "tabler-plug-connected",
    "description": "Define custom integration hooks, dependencies, activation, deactivation, and ownership boundaries",
    "keywords": [
      "custom integration",
      "ownership",
      "lifecycle"
    ],
    "aliases": [
      "custom-integration-ownership"
    ]
  },
  {
    "chapter": 44,
    "id": "sdspa-studio",
    "slug": "studio",
    "path": "studio",
    "method": "studio",
    "routeName": "studio",
    "view": "docs.sdspa.studio",
    "source": "resources/views/docs/sdspa/studio.md",
    "docPath": "sdspa/studio",
    "title": "RawNode SDSPA — SDSPA Studio — Registry, Discovery, and Definition Graph",
    "label": "SDSPA Studio — Registry, Discovery, and Definition Graph",
    "group": "studio-cli",
    "order": 440,
    "tocDepth": 4,
    "icon": "tabler-tools",
    "description": "Use Studio as the control plane for discovery, inspection, dependency graphs, and application architecture",
    "keywords": [
      "sdspa studio",
      "registry",
      "discovery",
      "definition graph"
    ],
    "aliases": [
      "sdspa-studio"
    ]
  },
  {
    "chapter": 45,
    "id": "sdspa-studio-validation",
    "slug": "studio/validation",
    "path": "studio/validation",
    "method": "studioValidation",
    "routeName": "studio.validation",
    "view": "docs.sdspa.studio.validation",
    "source": "resources/views/docs/sdspa/studio/validation.md",
    "docPath": "sdspa/studio/validation",
    "title": "RawNode SDSPA — Validation, Linting, Manifests, Stories, Preview, and Snapshots",
    "label": "Validation, Linting, Manifests, Stories, Preview, and Snapshots",
    "group": "studio-cli",
    "order": 450,
    "tocDepth": 4,
    "icon": "tabler-shield-check",
    "description": "Validate definitions, lint contracts, compile manifests, preview pages, and maintain deterministic stories and snapshots",
    "keywords": [
      "validation",
      "linting",
      "manifest",
      "stories",
      "preview",
      "snapshots"
    ],
    "aliases": [
      "manifests",
      "stories",
      "preview",
      "snapshots"
    ]
  },
  {
    "chapter": 46,
    "id": "sdspa-studio-cli",
    "slug": "studio/cli",
    "path": "studio/cli",
    "method": "studioCli",
    "routeName": "studio.cli",
    "view": "docs.sdspa.studio.cli",
    "source": "resources/views/docs/sdspa/studio/cli.md",
    "docPath": "sdspa/studio/cli",
    "title": "RawNode SDSPA — CLI, Generators, Recursive Generation, and Application Scaffolding",
    "label": "CLI, Generators, Recursive Generation, and Application Scaffolding",
    "group": "studio-cli",
    "order": 460,
    "tocDepth": 4,
    "icon": "tabler-terminal-2",
    "description": "Use finite Studio commands to generate namespaced pages, applications, layouts, modules, stories, and tests",
    "keywords": [
      "cli",
      "generators",
      "recursive generation",
      "scaffolding"
    ],
    "aliases": [
      "studio/recursive-generation",
      "studio/application-scaffolding",
      "studio/generators"
    ]
  },
  {
    "chapter": 47,
    "id": "sdspa-production-configuration",
    "slug": "production/configuration",
    "path": "production/configuration",
    "method": "productionConfiguration",
    "routeName": "production.configuration",
    "view": "docs.sdspa.production.configuration",
    "source": "resources/views/docs/sdspa/production/configuration.md",
    "docPath": "sdspa/production/configuration",
    "title": "RawNode SDSPA — Configuration and Compatibility Profiles",
    "label": "Configuration and Compatibility Profiles",
    "group": "production",
    "order": 470,
    "tocDepth": 4,
    "icon": "tabler-adjustments",
    "description": "Configure SDSPA and understand compat, enterprise, production, and strict profiles",
    "keywords": [
      "configuration",
      "profiles",
      "environment"
    ],
    "aliases": [
      "production/profiles",
      "compatibility-profiles"
    ]
  },
  {
    "chapter": 48,
    "id": "sdspa-production-security",
    "slug": "production/security",
    "path": "production/security",
    "method": "productionSecurity",
    "routeName": "production.security",
    "view": "docs.sdspa.production.security",
    "source": "resources/views/docs/sdspa/production/security.md",
    "docPath": "sdspa/production/security",
    "title": "RawNode SDSPA — Security, CSP, Asset Validation, and Module Validation",
    "label": "Security, CSP, Asset Validation, and Module Validation",
    "group": "production",
    "order": 480,
    "tocDepth": 4,
    "icon": "tabler-shield-lock",
    "description": "Harden origins, scripts, nonces, assets, modules, manifests, and page contracts for production",
    "keywords": [
      "security",
      "csp",
      "asset validation",
      "module validation"
    ],
    "aliases": [
      "production/csp",
      "production/asset-validation",
      "production/module-validation"
    ]
  },
  {
    "chapter": 49,
    "id": "sdspa-production-protocol",
    "slug": "production/protocol",
    "path": "production/protocol",
    "method": "productionProtocol",
    "routeName": "production.protocol",
    "view": "docs.sdspa.production.protocol",
    "source": "resources/views/docs/sdspa/production/protocol.md",
    "docPath": "sdspa/production/protocol",
    "title": "RawNode SDSPA — Protocol, Page Descriptor, Headers, Build Identity, and Error Model",
    "label": "Protocol, Page Descriptor, Headers, Build Identity, and Error Model",
    "group": "production",
    "order": 490,
    "tocDepth": 4,
    "icon": "tabler-api",
    "description": "Understand the server-browser envelope, protocol versions, headers, fingerprints, build compatibility, and errors",
    "keywords": [
      "protocol",
      "page descriptor",
      "headers",
      "build identity",
      "errors"
    ],
    "aliases": [
      "production/page-descriptor",
      "production/headers",
      "production/build-identity",
      "production/error-model"
    ]
  },
  {
    "chapter": 50,
    "id": "sdspa-production-operations",
    "slug": "production/operations",
    "path": "production/operations",
    "method": "productionOperations",
    "routeName": "production.operations",
    "view": "docs.sdspa.production.operations",
    "source": "resources/views/docs/sdspa/production/operations.md",
    "docPath": "sdspa/production/operations",
    "title": "RawNode SDSPA — Performance, Observability, Testing, and Deployment",
    "label": "Performance, Observability, Testing, and Deployment",
    "group": "production",
    "order": 500,
    "tocDepth": 4,
    "icon": "tabler-gauge",
    "description": "Measure navigation and event-loop behavior, diagnose production flow, test contracts, and deploy safely",
    "keywords": [
      "performance",
      "observability",
      "testing",
      "deployment"
    ],
    "aliases": [
      "production/performance",
      "production/observability",
      "production/testing",
      "production/deployment"
    ]
  }
]);

/** Companion documentation-context groups. */
export const SDSPA_COMPANION_GROUPS = deepFreeze({
  "cookbook": [
    {
      "key": "first-pages",
      "id": "sdspa-cookbook-group-first-pages",
      "label": "First Pages",
      "icon": "tabler-bolt",
      "order": 10
    },
    {
      "key": "shells-transactions",
      "id": "sdspa-cookbook-group-shells",
      "label": "Shells and Transactions",
      "icon": "tabler-layout",
      "order": 20
    },
    {
      "key": "integrations",
      "id": "sdspa-cookbook-group-integrations",
      "label": "Integrations",
      "icon": "tabler-plug",
      "order": 30
    },
    {
      "key": "enterprise",
      "id": "sdspa-cookbook-group-enterprise",
      "label": "Enterprise Applications",
      "icon": "tabler-building",
      "order": 40
    }
  ],
  "troubleshooting": [
    {
      "key": "targets-layouts",
      "id": "sdspa-troubleshooting-group-targets",
      "label": "Targets and Layouts",
      "icon": "tabler-layout",
      "order": 10
    },
    {
      "key": "assets-modules",
      "id": "sdspa-troubleshooting-group-assets",
      "label": "Assets and Modules",
      "icon": "tabler-packages",
      "order": 20
    },
    {
      "key": "navigation-lifecycle",
      "id": "sdspa-troubleshooting-group-navigation",
      "label": "Navigation and Lifecycle",
      "icon": "tabler-arrows-exchange",
      "order": 30
    },
    {
      "key": "routing-deployment",
      "id": "sdspa-troubleshooting-group-routing",
      "label": "Routing and Deployment",
      "icon": "tabler-route",
      "order": 40
    }
  ],
  "api": [
    {
      "key": "server-browser",
      "id": "sdspa-api-group-runtime",
      "label": "Server and Browser",
      "icon": "tabler-api",
      "order": 10
    },
    {
      "key": "definitions",
      "id": "sdspa-api-group-definitions",
      "label": "Definitions",
      "icon": "tabler-components",
      "order": 20
    },
    {
      "key": "descriptors",
      "id": "sdspa-api-group-descriptors",
      "label": "Descriptors",
      "icon": "tabler-file-description",
      "order": 30
    },
    {
      "key": "configuration-protocol",
      "id": "sdspa-api-group-config",
      "label": "Configuration and Protocol",
      "icon": "tabler-adjustments",
      "order": 40
    },
    {
      "key": "studio",
      "id": "sdspa-api-group-studio",
      "label": "Studio and Tooling",
      "icon": "tabler-tools",
      "order": 50
    }
  ]
});

/** Companion Cookbook, Troubleshooting, and API catalogues. */
export const SDSPA_COMPANION_PAGES = deepFreeze({
  "cookbook": [
    {
      "id": "sdspa-cookbook-index",
      "slug": "index",
      "path": "",
      "label": "Cookbook",
      "group": "first-pages",
      "order": 10,
      "icon": "tabler-chef-hat",
      "description": "Task-oriented, complete SDSPA recipes.",
      "keywords": [
        "cookbook",
        "cookbook"
      ]
    },
    {
      "id": "sdspa-cookbook-minimal-rnv-page",
      "slug": "minimal-rnv-page",
      "path": "minimal-rnv-page",
      "label": "Minimal RNV SDSPA Page",
      "group": "first-pages",
      "order": 20,
      "icon": "tabler-template",
      "description": "Build the smallest RNV-backed page.",
      "keywords": [
        "cookbook",
        "minimal rnv sdspa page"
      ]
    },
    {
      "id": "sdspa-cookbook-minimal-markdown-page",
      "slug": "minimal-markdown-page",
      "path": "minimal-markdown-page",
      "label": "Minimal Markdown SDSPA Page",
      "group": "first-pages",
      "order": 30,
      "icon": "tabler-markdown",
      "description": "Build the smallest Markdown-backed page.",
      "keywords": [
        "cookbook",
        "minimal markdown sdspa page"
      ]
    },
    {
      "id": "sdspa-cookbook-controller-with-res-docs",
      "slug": "controller-with-res-docs",
      "path": "controller-with-res-docs",
      "label": "Controller with res.docs()",
      "group": "first-pages",
      "order": 40,
      "icon": "tabler-box-multiple",
      "description": "Publish a docs-aware SDSPA response from MVC.",
      "keywords": [
        "cookbook",
        "controller with res.docs()"
      ]
    },
    {
      "id": "sdspa-cookbook-studio-page-definition",
      "slug": "studio-page-definition",
      "path": "studio-page-definition",
      "label": "Studio Page Definition",
      "group": "first-pages",
      "order": 50,
      "icon": "tabler-file-plus",
      "description": "Create and activate a Studio page definition.",
      "keywords": [
        "cookbook",
        "studio page definition"
      ]
    },
    {
      "id": "sdspa-cookbook-persistent-layout",
      "slug": "persistent-layout",
      "path": "persistent-layout",
      "label": "Persistent Application Layout",
      "group": "shells-transactions",
      "order": 60,
      "icon": "tabler-layout",
      "description": "Keep a compatible shell mounted across navigation.",
      "keywords": [
        "cookbook",
        "persistent application layout"
      ]
    },
    {
      "id": "sdspa-cookbook-transactional-sidebar",
      "slug": "transactional-sidebar",
      "path": "transactional-sidebar",
      "label": "Transactional Documentation Sidebar",
      "group": "shells-transactions",
      "order": 70,
      "icon": "tabler-layout-sidebar-left",
      "description": "Update a named sidebar region with the page.",
      "keywords": [
        "cookbook",
        "transactional documentation sidebar"
      ]
    },
    {
      "id": "sdspa-cookbook-page-assets-and-module",
      "slug": "page-assets-and-module",
      "path": "page-assets-and-module",
      "label": "Page CSS and Browser Module",
      "group": "shells-transactions",
      "order": 80,
      "icon": "tabler-packages",
      "description": "Load page-scoped assets and mount browser behavior.",
      "keywords": [
        "cookbook",
        "page css and browser module"
      ]
    },
    {
      "id": "sdspa-cookbook-forms-and-validation",
      "slug": "forms-and-validation",
      "path": "forms-and-validation",
      "label": "Form Submission and Validation",
      "group": "shells-transactions",
      "order": 90,
      "icon": "tabler-forms",
      "description": "Handle SDSPA-aware forms and validation.",
      "keywords": [
        "cookbook",
        "form submission and validation"
      ]
    },
    {
      "id": "sdspa-cookbook-authenticated-area",
      "slug": "authenticated-area",
      "path": "authenticated-area",
      "label": "Authenticated SDSPA Area",
      "group": "enterprise",
      "order": 100,
      "icon": "tabler-lock",
      "description": "Protect an SDSPA route group and preserve navigation.",
      "keywords": [
        "cookbook",
        "authenticated sdspa area"
      ]
    },
    {
      "id": "sdspa-cookbook-reactive-island",
      "slug": "reactive-island",
      "path": "reactive-island",
      "label": "Reactive Island",
      "group": "integrations",
      "order": 110,
      "icon": "tabler-atom",
      "description": "Mount a Reactive island in committed content.",
      "keywords": [
        "cookbook",
        "reactive island"
      ]
    },
    {
      "id": "sdspa-cookbook-live-component",
      "slug": "live-component",
      "path": "live-component",
      "label": "Live Component",
      "group": "integrations",
      "order": 120,
      "icon": "tabler-wave-sine",
      "description": "Host a Live component inside an SDSPA shell.",
      "keywords": [
        "cookbook",
        "live component"
      ]
    },
    {
      "id": "sdspa-cookbook-editor-workspace",
      "slug": "editor-workspace",
      "path": "editor-workspace",
      "label": "Editor Workspace",
      "group": "integrations",
      "order": 130,
      "icon": "tabler-edit",
      "description": "Host an Editor-owned workspace region.",
      "keywords": [
        "cookbook",
        "editor workspace"
      ]
    },
    {
      "id": "sdspa-cookbook-nested-documentation",
      "slug": "nested-documentation",
      "path": "nested-documentation",
      "label": "Nested Documentation Application",
      "group": "enterprise",
      "order": 140,
      "icon": "tabler-books",
      "description": "Build nested contexts and sidebars.",
      "keywords": [
        "cookbook",
        "nested documentation application"
      ]
    },
    {
      "id": "sdspa-cookbook-multi-tenant-application",
      "slug": "multi-tenant-application",
      "path": "multi-tenant-application",
      "label": "Multi-Tenant SDSPA Application",
      "group": "enterprise",
      "order": 150,
      "icon": "tabler-building-community",
      "description": "Resolve tenant-aware data, policies, and shell state.",
      "keywords": [
        "cookbook",
        "multi-tenant sdspa application"
      ]
    },
    {
      "id": "sdspa-cookbook-production-manifest",
      "slug": "production-manifest",
      "path": "production-manifest",
      "label": "Production Manifest Deployment",
      "group": "enterprise",
      "order": 160,
      "icon": "tabler-file-certificate",
      "description": "Compile and deploy a strict production manifest.",
      "keywords": [
        "cookbook",
        "production manifest deployment"
      ]
    }
  ],
  "troubleshooting": [
    {
      "id": "sdspa-troubleshooting-index",
      "slug": "index",
      "path": "",
      "label": "Troubleshooting",
      "group": "targets-layouts",
      "order": 10,
      "icon": "tabler-lifebuoy",
      "description": "Diagnose SDSPA configuration and runtime failures.",
      "keywords": [
        "troubleshooting",
        "troubleshooting"
      ]
    },
    {
      "id": "sdspa-troubleshooting-invalid-page-target",
      "slug": "invalid-page-target",
      "path": "invalid-page-target",
      "label": "Invalid Page Target",
      "group": "targets-layouts",
      "order": 20,
      "icon": "tabler-target-off",
      "description": "Fix invalid or missing page target selectors.",
      "keywords": [
        "troubleshooting",
        "invalid page target"
      ]
    },
    {
      "id": "sdspa-troubleshooting-invalid-layout-target",
      "slug": "invalid-layout-target",
      "path": "invalid-layout-target",
      "label": "Invalid Layout Target",
      "group": "targets-layouts",
      "order": 30,
      "icon": "tabler-layout-off",
      "description": "Fix invalid or missing persistent layout selectors.",
      "keywords": [
        "troubleshooting",
        "invalid layout target"
      ]
    },
    {
      "id": "sdspa-troubleshooting-layout-compatibility",
      "slug": "layout-compatibility",
      "path": "layout-compatibility",
      "label": "Layout Compatibility Mismatch",
      "group": "targets-layouts",
      "order": 40,
      "icon": "tabler-layout-distribute-horizontal",
      "description": "Diagnose incompatible layout identity.",
      "keywords": [
        "troubleshooting",
        "layout compatibility mismatch"
      ]
    },
    {
      "id": "sdspa-troubleshooting-cross-origin-asset",
      "slug": "cross-origin-asset",
      "path": "cross-origin-asset",
      "label": "Cross-Origin Asset Rejected",
      "group": "assets-modules",
      "order": 50,
      "icon": "tabler-world-x",
      "description": "Correct origin policy or asset URLs.",
      "keywords": [
        "troubleshooting",
        "cross-origin asset rejected"
      ]
    },
    {
      "id": "sdspa-troubleshooting-module-specifier-prefix",
      "slug": "module-specifier-prefix",
      "path": "module-specifier-prefix",
      "label": "Module Specifier Outside Allowed Prefixes",
      "group": "assets-modules",
      "order": 60,
      "icon": "tabler-package-off",
      "description": "Correct bare or disallowed module specifiers.",
      "keywords": [
        "troubleshooting",
        "module specifier outside allowed prefixes"
      ]
    },
    {
      "id": "sdspa-troubleshooting-required-asset-failure",
      "slug": "required-asset-failure",
      "path": "required-asset-failure",
      "label": "Required Asset Failed",
      "group": "assets-modules",
      "order": 70,
      "icon": "tabler-file-x",
      "description": "Diagnose required style or script failure.",
      "keywords": [
        "troubleshooting",
        "required asset failed"
      ]
    },
    {
      "id": "sdspa-troubleshooting-required-module-failure",
      "slug": "required-module-failure",
      "path": "required-module-failure",
      "label": "Required Module Failed",
      "group": "assets-modules",
      "order": 80,
      "icon": "tabler-box-off",
      "description": "Diagnose import or mount failure.",
      "keywords": [
        "troubleshooting",
        "required module failed"
      ]
    },
    {
      "id": "sdspa-troubleshooting-module-dependencies",
      "slug": "module-dependencies",
      "path": "module-dependencies",
      "label": "Module Dependencies and Cycles",
      "group": "assets-modules",
      "order": 90,
      "icon": "tabler-git-merge",
      "description": "Resolve missing dependencies and cycles.",
      "keywords": [
        "troubleshooting",
        "module dependencies and cycles"
      ]
    },
    {
      "id": "sdspa-troubleshooting-region-missing",
      "slug": "region-missing",
      "path": "region-missing",
      "label": "Region Missing from Destination",
      "group": "targets-layouts",
      "order": 100,
      "icon": "tabler-box-off",
      "description": "Fix required region extraction or markup.",
      "keywords": [
        "troubleshooting",
        "region missing from destination"
      ]
    },
    {
      "id": "sdspa-troubleshooting-refresh-required",
      "slug": "refresh-required",
      "path": "refresh-required",
      "label": "Page Works Only After Refresh",
      "group": "navigation-lifecycle",
      "order": 110,
      "icon": "tabler-refresh-alert",
      "description": "Trace incomplete first-navigation activation.",
      "keywords": [
        "troubleshooting",
        "page works only after refresh"
      ]
    },
    {
      "id": "sdspa-troubleshooting-route-not-activated",
      "slug": "route-not-activated",
      "path": "route-not-activated",
      "label": "Generated Route Was Not Activated",
      "group": "routing-deployment",
      "order": 120,
      "icon": "tabler-route-off",
      "description": "Import and invoke the generated registrar.",
      "keywords": [
        "troubleshooting",
        "generated route was not activated"
      ]
    },
    {
      "id": "sdspa-troubleshooting-wildcard-route",
      "slug": "wildcard-route",
      "path": "wildcard-route",
      "label": "Wildcard Route Captured the Page",
      "group": "routing-deployment",
      "order": 130,
      "icon": "tabler-asterisk",
      "description": "Correct route ordering before fallbacks.",
      "keywords": [
        "troubleshooting",
        "wildcard route captured the page"
      ]
    },
    {
      "id": "sdspa-troubleshooting-build-identity",
      "slug": "build-identity",
      "path": "build-identity",
      "label": "Build Identity Mismatch",
      "group": "routing-deployment",
      "order": 140,
      "icon": "tabler-versions-off",
      "description": "Reconcile server and browser build identity.",
      "keywords": [
        "troubleshooting",
        "build identity mismatch"
      ]
    },
    {
      "id": "sdspa-troubleshooting-import-map-identity",
      "slug": "import-map-identity",
      "path": "import-map-identity",
      "label": "Import-Map Identity Mismatch",
      "group": "assets-modules",
      "order": 150,
      "icon": "tabler-map-off",
      "description": "Reconcile import-map identity and module resolution.",
      "keywords": [
        "troubleshooting",
        "import-map identity mismatch"
      ]
    },
    {
      "id": "sdspa-troubleshooting-stale-cache",
      "slug": "stale-cache",
      "path": "stale-cache",
      "label": "Stale Page Cache",
      "group": "navigation-lifecycle",
      "order": 160,
      "icon": "tabler-database-off",
      "description": "Invalidate stale page or descriptor cache.",
      "keywords": [
        "troubleshooting",
        "stale page cache"
      ]
    },
    {
      "id": "sdspa-troubleshooting-navigation-cancelled",
      "slug": "navigation-cancelled",
      "path": "navigation-cancelled",
      "label": "Navigation Cancelled",
      "group": "navigation-lifecycle",
      "order": 170,
      "icon": "tabler-player-stop",
      "description": "Understand deliberate cancellation.",
      "keywords": [
        "troubleshooting",
        "navigation cancelled"
      ]
    },
    {
      "id": "sdspa-troubleshooting-navigation-superseded",
      "slug": "navigation-superseded",
      "path": "navigation-superseded",
      "label": "Navigation Superseded",
      "group": "navigation-lifecycle",
      "order": 180,
      "icon": "tabler-arrows-right-left",
      "description": "Handle a newer navigation replacing an older one.",
      "keywords": [
        "troubleshooting",
        "navigation superseded"
      ]
    },
    {
      "id": "sdspa-troubleshooting-dom-commit-failure",
      "slug": "dom-commit-failure",
      "path": "dom-commit-failure",
      "label": "DOM Commit Failed",
      "group": "navigation-lifecycle",
      "order": 190,
      "icon": "tabler-code-off",
      "description": "Diagnose transaction commit and rollback.",
      "keywords": [
        "troubleshooting",
        "dom commit failed"
      ]
    },
    {
      "id": "sdspa-troubleshooting-aria-busy",
      "slug": "aria-busy",
      "path": "aria-busy",
      "label": "Page Remained aria-busy",
      "group": "navigation-lifecycle",
      "order": 200,
      "icon": "tabler-accessible-off",
      "description": "Clean up accessibility state after failure.",
      "keywords": [
        "troubleshooting",
        "page remained aria-busy"
      ]
    },
    {
      "id": "sdspa-troubleshooting-navigation-ownership",
      "slug": "navigation-ownership",
      "path": "navigation-ownership",
      "label": "Multiple Navigation Owners",
      "group": "navigation-lifecycle",
      "order": 210,
      "icon": "tabler-arrows-split",
      "description": "Remove competing router interception.",
      "keywords": [
        "troubleshooting",
        "multiple navigation owners"
      ]
    },
    {
      "id": "sdspa-troubleshooting-hard-fallback",
      "slug": "hard-fallback",
      "path": "hard-fallback",
      "label": "Hard-Navigation Fallback",
      "group": "routing-deployment",
      "order": 220,
      "icon": "tabler-external-link",
      "description": "Understand why SDSPA intentionally fell back.",
      "keywords": [
        "troubleshooting",
        "hard-navigation fallback"
      ]
    }
  ],
  "api": [
    {
      "id": "sdspa-api-index",
      "slug": "index",
      "path": "",
      "label": "API Reference",
      "group": "server-browser",
      "order": 10,
      "icon": "tabler-braces",
      "description": "Canonical SDSPA API reference index.",
      "keywords": [
        "api",
        "api reference"
      ]
    },
    {
      "id": "sdspa-api-server-exports",
      "slug": "server-exports",
      "path": "server-exports",
      "label": "Server Package Exports",
      "group": "server-browser",
      "order": 20,
      "icon": "tabler-server",
      "description": "Server-side exports and entrypoints.",
      "keywords": [
        "api",
        "server package exports"
      ]
    },
    {
      "id": "sdspa-api-browser-exports",
      "slug": "browser-exports",
      "path": "browser-exports",
      "label": "Browser Package Exports",
      "group": "server-browser",
      "order": 30,
      "icon": "tabler-browser",
      "description": "Browser runtime exports and globals.",
      "keywords": [
        "api",
        "browser package exports"
      ]
    },
    {
      "id": "sdspa-api-router",
      "slug": "router",
      "path": "router",
      "label": "Router APIs",
      "group": "server-browser",
      "order": 40,
      "icon": "tabler-route",
      "description": "Router.sdspa(), Router.spa(), and related route surfaces.",
      "keywords": [
        "api",
        "router apis"
      ]
    },
    {
      "id": "sdspa-api-response",
      "slug": "response",
      "path": "response",
      "label": "Response APIs",
      "group": "server-browser",
      "order": 50,
      "icon": "tabler-arrow-back-up",
      "description": "SDSPA-aware render and docs response surfaces.",
      "keywords": [
        "api",
        "response apis"
      ]
    },
    {
      "id": "sdspa-api-application-definition",
      "slug": "application-definition",
      "path": "application-definition",
      "label": "SdspaApplicationDefinition",
      "group": "definitions",
      "order": 60,
      "icon": "tabler-apps",
      "description": "Application definition fields and methods.",
      "keywords": [
        "api",
        "sdspaapplicationdefinition"
      ]
    },
    {
      "id": "sdspa-api-page-definition",
      "slug": "page-definition",
      "path": "page-definition",
      "label": "SdspaPageDefinition",
      "group": "definitions",
      "order": 70,
      "icon": "tabler-file-description",
      "description": "Page definition fields and resolver methods.",
      "keywords": [
        "api",
        "sdspapagedefinition"
      ]
    },
    {
      "id": "sdspa-api-layout-definition",
      "slug": "layout-definition",
      "path": "layout-definition",
      "label": "SdspaLayoutDefinition",
      "group": "definitions",
      "order": 80,
      "icon": "tabler-layout",
      "description": "Layout definition fields and normalization.",
      "keywords": [
        "api",
        "sdspalayoutdefinition"
      ]
    },
    {
      "id": "sdspa-api-region-definition",
      "slug": "region-definition",
      "path": "region-definition",
      "label": "SdspaRegionDefinition",
      "group": "definitions",
      "order": 90,
      "icon": "tabler-box-align-left",
      "description": "Region definition fields and modes.",
      "keywords": [
        "api",
        "sdsparegiondefinition"
      ]
    },
    {
      "id": "sdspa-api-asset-definition",
      "slug": "asset-definition",
      "path": "asset-definition",
      "label": "SdspaAssetDefinition",
      "group": "definitions",
      "order": 100,
      "icon": "tabler-file-code-2",
      "description": "Asset definition fields and lifecycle.",
      "keywords": [
        "api",
        "sdspaassetdefinition"
      ]
    },
    {
      "id": "sdspa-api-module-definition",
      "slug": "module-definition",
      "path": "module-definition",
      "label": "SdspaModuleDefinition",
      "group": "definitions",
      "order": 110,
      "icon": "tabler-packages",
      "description": "Module definition fields and hooks.",
      "keywords": [
        "api",
        "sdspamoduledefinition"
      ]
    },
    {
      "id": "sdspa-api-form-definition",
      "slug": "form-definition",
      "path": "form-definition",
      "label": "SdspaFormDefinition",
      "group": "definitions",
      "order": 120,
      "icon": "tabler-forms",
      "description": "Form definition fields and variables.",
      "keywords": [
        "api",
        "sdspaformdefinition"
      ]
    },
    {
      "id": "sdspa-api-integration-definition",
      "slug": "integration-definition",
      "path": "integration-definition",
      "label": "SdspaIntegrationDefinition",
      "group": "definitions",
      "order": 130,
      "icon": "tabler-plug",
      "description": "Integration definition fields and hooks.",
      "keywords": [
        "api",
        "sdspaintegrationdefinition"
      ]
    },
    {
      "id": "sdspa-api-page-descriptor",
      "slug": "page-descriptor",
      "path": "page-descriptor",
      "label": "SdspaPageDescriptor",
      "group": "descriptors",
      "order": 140,
      "icon": "tabler-file-description",
      "description": "Complete page descriptor envelope.",
      "keywords": [
        "api",
        "sdspapagedescriptor"
      ]
    },
    {
      "id": "sdspa-api-asset-descriptor",
      "slug": "asset-descriptor",
      "path": "asset-descriptor",
      "label": "Asset Descriptor",
      "group": "descriptors",
      "order": 150,
      "icon": "tabler-file-code",
      "description": "Runtime asset descriptor fields.",
      "keywords": [
        "api",
        "asset descriptor"
      ]
    },
    {
      "id": "sdspa-api-module-descriptor",
      "slug": "module-descriptor",
      "path": "module-descriptor",
      "label": "Module Descriptor",
      "group": "descriptors",
      "order": 160,
      "icon": "tabler-package",
      "description": "Runtime module descriptor fields.",
      "keywords": [
        "api",
        "module descriptor"
      ]
    },
    {
      "id": "sdspa-api-configuration",
      "slug": "configuration",
      "path": "configuration",
      "label": "Configuration Reference",
      "group": "configuration-protocol",
      "order": 170,
      "icon": "tabler-adjustments",
      "description": "Complete config/sdspa.js reference.",
      "keywords": [
        "api",
        "configuration reference"
      ]
    },
    {
      "id": "sdspa-api-environment",
      "slug": "environment",
      "path": "environment",
      "label": "Environment Variables",
      "group": "configuration-protocol",
      "order": 180,
      "icon": "tabler-variable",
      "description": "SDSPA and Studio environment variables.",
      "keywords": [
        "api",
        "environment variables"
      ]
    },
    {
      "id": "sdspa-api-protocol",
      "slug": "protocol",
      "path": "protocol",
      "label": "Protocol Versions and Media Types",
      "group": "configuration-protocol",
      "order": 190,
      "icon": "tabler-api",
      "description": "Protocol versions, media types, and compatibility.",
      "keywords": [
        "api",
        "protocol versions and media types"
      ]
    },
    {
      "id": "sdspa-api-headers",
      "slug": "headers",
      "path": "headers",
      "label": "Request and Response Headers",
      "group": "configuration-protocol",
      "order": 200,
      "icon": "tabler-http-head",
      "description": "Canonical SDSPA headers.",
      "keywords": [
        "api",
        "request and response headers"
      ]
    },
    {
      "id": "sdspa-api-navigation-states",
      "slug": "navigation-states",
      "path": "navigation-states",
      "label": "Navigation States",
      "group": "configuration-protocol",
      "order": 210,
      "icon": "tabler-list-numbers",
      "description": "Canonical client navigation states.",
      "keywords": [
        "api",
        "navigation states"
      ]
    },
    {
      "id": "sdspa-api-lifecycle-events",
      "slug": "lifecycle-events",
      "path": "lifecycle-events",
      "label": "Lifecycle Events",
      "group": "configuration-protocol",
      "order": 220,
      "icon": "tabler-broadcast",
      "description": "Canonical browser lifecycle events.",
      "keywords": [
        "api",
        "lifecycle events"
      ]
    },
    {
      "id": "sdspa-api-errors",
      "slug": "errors",
      "path": "errors",
      "label": "Error Classes and Codes",
      "group": "configuration-protocol",
      "order": 230,
      "icon": "tabler-alert-triangle",
      "description": "Server and browser error reference.",
      "keywords": [
        "api",
        "error classes and codes"
      ]
    },
    {
      "id": "sdspa-api-browser-runtime",
      "slug": "browser-runtime",
      "path": "browser-runtime",
      "label": "Browser Runtime API",
      "group": "server-browser",
      "order": 240,
      "icon": "tabler-browser-check",
      "description": "boot, navigate, prefetch, stop, and status APIs.",
      "keywords": [
        "api",
        "browser runtime api"
      ]
    },
    {
      "id": "sdspa-api-studio-commands",
      "slug": "studio-commands",
      "path": "studio-commands",
      "label": "Studio Commands",
      "group": "studio",
      "order": 250,
      "icon": "tabler-terminal-2",
      "description": "Complete Studio command reference.",
      "keywords": [
        "api",
        "studio commands"
      ]
    },
    {
      "id": "sdspa-api-generator-options",
      "slug": "generator-options",
      "path": "generator-options",
      "label": "Generator Options",
      "group": "studio",
      "order": 260,
      "icon": "tabler-settings-code",
      "description": "Complete generator option reference.",
      "keywords": [
        "api",
        "generator options"
      ]
    }
  ]
});

function clean(value) {
  return String(value ?? '').trim();
}

function aliasKey(value) {
  return clean(value).toLowerCase().replace(/^\/+|\/+$/g, '');
}

function findPage(items, slugOrAlias) {
  const requested = aliasKey(slugOrAlias || 'index') || 'index';
  return (items || []).find((entry) => (
    aliasKey(entry.slug) === requested
    || aliasKey(entry.path) === requested
    || (entry.aliases || []).some((alias) => aliasKey(alias) === requested)
  )) || null;
}

export function sdspaHandbookPage(slugOrAlias) {
  return findPage(SDSPA_HANDBOOK_PAGES, slugOrAlias);
}

export function sdspaCompanionPage(context, slugOrAlias) {
  const key = clean(context).toLowerCase();
  return findPage(SDSPA_COMPANION_PAGES[key] || [], slugOrAlias);
}

export function validateSdspaDocsCatalog() {
  const errors = [];
  const groupKeys = new Set(SDSPA_HANDBOOK_GROUPS.map((group) => group.key));
  const ids = new Set();
  const slugs = new Set();
  const paths = new Set();
  const views = new Set();
  const sources = new Set();
  const docPaths = new Set();
  const routeNames = new Set();
  const chapters = new Set();
  const aliases = new Set();
  const canonicalKeys = new Set(
    SDSPA_HANDBOOK_PAGES.flatMap((item) => [
      aliasKey(item.slug),
      aliasKey(item.path),
    ]).filter(Boolean),
  );

  for (const [index, item] of SDSPA_HANDBOOK_PAGES.entries()) {
    const location = `SDSPA_HANDBOOK_PAGES[${index}]`;

    if (!Number.isInteger(item.chapter) || item.chapter < 1 || item.chapter > 50) {
      errors.push(`${location} has invalid chapter '${item.chapter}'.`);
    } else if (chapters.has(item.chapter)) {
      errors.push(`${location} duplicates chapter '${item.chapter}'.`);
    }
    chapters.add(item.chapter);

    if (!groupKeys.has(item.group)) {
      errors.push(`${location} references unknown group '${item.group}'.`);
    }

    for (const [name, value, set] of [
      ['id', item.id, ids],
      ['slug', item.slug, slugs],
      ['path', String(item.path ?? ''), paths],
      ['view', item.view, views],
      ['source', item.source, sources],
      ['docPath', item.docPath, docPaths],
      ['routeName', item.routeName, routeNames],
    ]) {
      const normalized = clean(value);
      if (!normalized && name !== 'path') errors.push(`${location} is missing ${name}.`);
      if (set.has(normalized)) errors.push(`${location} duplicates ${name} '${normalized}'.`);
      set.add(normalized);
    }

    const landing = item.chapter === 1;
    const expectedPath = landing ? '' : item.slug;
    if (String(item.path ?? '') !== expectedPath) {
      errors.push(`${location} path must be '${expectedPath}'.`);
    }

    const expectedView = landing
      ? 'docs.sdspa.index'
      : `docs.sdspa.${item.path.replaceAll('/', '.')}`;
    if (item.view !== expectedView) errors.push(`${location} view must be '${expectedView}'.`);

    const expectedSource = landing
      ? 'resources/views/docs/sdspa/index.md'
      : `resources/views/docs/sdspa/${item.path}.md`;
    if (item.source !== expectedSource) errors.push(`${location} source must be '${expectedSource}'.`);

    const expectedDocPath = landing ? 'sdspa' : `sdspa/${item.path}`;
    if (item.docPath !== expectedDocPath) errors.push(`${location} docPath must be '${expectedDocPath}'.`);

    for (const alias of item.aliases || []) {
      const key = aliasKey(alias);
      if (!key) errors.push(`${location} contains an empty alias.`);
      if (aliases.has(key) || canonicalKeys.has(key)) {
        errors.push(`${location} duplicates alias '${alias}'.`);
      }
      aliases.add(key);
    }
  }

  if (SDSPA_HANDBOOK_PAGES.length !== 50) {
    errors.push(`Expected 50 SDSPA handbook pages, received ${SDSPA_HANDBOOK_PAGES.length}.`);
  }

  for (let chapter = 1; chapter <= 50; chapter += 1) {
    if (!chapters.has(chapter)) errors.push(`Missing canonical SDSPA chapter ${chapter}.`);
  }

  for (const [context, pages] of Object.entries(SDSPA_COMPANION_PAGES)) {
    if (!Array.isArray(pages) || pages.length === 0) {
      errors.push(`Companion context '${context}' requires pages.`);
      continue;
    }
    const contextIds = new Set();
    const contextPaths = new Set();
    const allowedGroups = new Set((SDSPA_COMPANION_GROUPS[context] || []).map((group) => group.key));
    for (const [index, item] of pages.entries()) {
      const location = `SDSPA_COMPANION_PAGES.${context}[${index}]`;
      if (contextIds.has(item.id)) errors.push(`${location} duplicates id '${item.id}'.`);
      if (contextPaths.has(item.path)) errors.push(`${location} duplicates path '${item.path}'.`);
      if (!allowedGroups.has(item.group)) errors.push(`${location} references unknown group '${item.group}'.`);
      contextIds.add(item.id);
      contextPaths.add(item.path);
    }
  }

  if (errors.length > 0) {
    const error = new Error(
      `Invalid RawNode SDSPA documentation catalogue:\n- ${errors.join('\n- ')}`,
    );
    error.code = 'SDSPA_DOCS_CATALOG_INVALID';
    error.details = errors;
    throw error;
  }

  return true;
}

validateSdspaDocsCatalog();

export default SDSPA_HANDBOOK_PAGES;
