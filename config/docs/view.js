'use strict';

// config/docs/view.js

/**
 * RawNode View documentation-context definition.
 *
 * The canonical page identity and sidebar trees are supplied by
 * config/docs/menus/view/. These compact nav arrays are compatibility fallbacks
 * for consumers that import this definition without loading config/docs/index.js.
 */
export default {
  key: 'view',
  title: 'RawNode View',
  subtitle:
    'RNV rendering, Markdown documentation, Universal View, View Studio, and production operations',
  brand: 'RawNode View',
  home: '/docs/1.x/view',
  rootDoc: 'view',
  bodyClass: 'docs-section-view',

  match: {
    section: 'view',
    docPrefix: 'view',
    viewPrefix: 'docs/view',
    pathPrefix: '/docs/1.x/view',
  },

  chrome: {
    logo: {
      text: 'RawNode View',
      badge: 'Rendering Platform',
      icon: 'tabler-template',
      tone: 'primary',
      href: '/docs/1.x/view',
    },

    sidebarFooter: {
      links: [
        {
          label: 'Framework Docs',
          href: '/docs/1.x',
          icon: 'tabler-arrow-left',
          variant: 'label-secondary',
        },
        {
          label: 'Universal View',
          href: '/docs/1.x/view/universal',
          icon: 'tabler-browser-check',
          variant: 'text-primary',
        },
        {
          label: 'View Reference',
          href: '/docs/1.x/view/reference',
          icon: 'tabler-braces',
          variant: 'text-secondary',
        },
      ],
    },
  },

  landing: {
    tasks: [
      { label: 'Render my first page', doc: 'view/start/quick-start', icon: 'tabler-bolt' },
      { label: 'Learn the RNV language', doc: 'view/rnv', icon: 'tabler-code' },
      { label: 'Build layouts and components', doc: 'view/composition', icon: 'tabler-components' },
      { label: 'Render Markdown documentation', doc: 'view/markdown', icon: 'tabler-markdown' },
      { label: 'Add browser behavior', doc: 'view/universal', icon: 'tabler-browser-check' },
      { label: 'Operate with View Studio', doc: 'view/studio', icon: 'tabler-tools' },
      { label: 'Prepare for production', doc: 'view/operations/production-readiness', icon: 'tabler-building-factory-2' },
      { label: 'Browse the reference', doc: 'view/reference', icon: 'tabler-braces' },
    ],
    audiences: [
      { key: 'application', label: 'Application Developer' },
      { key: 'universal', label: 'Frontend / Universal Developer' },
      { key: 'documentation', label: 'Documentation Author' },
      { key: 'operator', label: 'Platform Operator' },
      { key: 'extension', label: 'Extension Author' },
      { key: 'contributor', label: 'Framework Contributor' },
    ],
  },

  nav: [
    { type: 'header', label: 'RawNode View' },
    { label: 'Overview', doc: 'view', icon: 'tabler-template' },
    { label: 'Quick Start', doc: 'view/start/quick-start', icon: 'tabler-bolt' },
    { label: 'Rendering APIs', doc: 'view/rendering', icon: 'tabler-browser' },
    { label: 'RNV Language', doc: 'view/rnv', icon: 'tabler-code' },
    { label: 'Components', doc: 'view/components', icon: 'tabler-components' },
    { label: 'Markdown', doc: 'view/markdown', icon: 'tabler-markdown' },
    { label: 'Universal View', doc: 'view/universal', icon: 'tabler-browser-check' },
    { label: 'View Studio', doc: 'view/studio', icon: 'tabler-tools' },
    { label: 'Production', doc: 'view/operations/production-readiness', icon: 'tabler-building-factory-2' },
    { label: 'Reference', doc: 'view/reference', icon: 'tabler-braces' },
  ],

  children: {
    universal: {
      key: 'universal',
      title: 'RawNode Universal View',
      subtitle: 'Descriptors, public state, hydration, islands, companions, and browser capability ownership',
      home: '/docs/1.x/view/universal',
      rootDoc: 'view/universal',
      bodyClass: 'docs-section-view-universal',
      match: {
        section: 'view-universal',
        docPrefix: 'view/universal',
        viewPrefix: 'docs/view/universal',
        pathPrefix: '/docs/1.x/view/universal',
      },
      chrome: {
        logo: {
          text: 'Universal View',
          badge: 'Browser Runtime',
          icon: 'tabler-browser-check',
          tone: 'primary',
          href: '/docs/1.x/view/universal',
        },
      },
      nav: [
        { type: 'header', label: 'Universal View' },
        { label: 'Architecture', doc: 'view/universal', icon: 'tabler-browser-check' },
        { label: 'Quick Start', doc: 'view/universal/quick-start', icon: 'tabler-bolt' },
        { label: 'Public State', doc: 'view/universal/public-state-security', icon: 'tabler-shield-lock' },
        { label: 'Hydration', doc: 'view/universal/hydration-markers-bindings', icon: 'tabler-droplet' },
        { label: 'Islands', doc: 'view/universal/islands', icon: 'tabler-island' },
        { label: 'Companions', doc: 'view/universal/companions', icon: 'tabler-plug-connected' },
      ],
    },

    studio: {
      key: 'studio',
      title: 'RawNode View Studio',
      subtitle: 'Definitions, discovery, analysis, stories, preview, generators, and operational governance',
      home: '/docs/1.x/view/studio',
      rootDoc: 'view/studio',
      bodyClass: 'docs-section-view-studio',
      match: {
        section: 'view-studio',
        docPrefix: 'view/studio',
        viewPrefix: 'docs/view/studio',
        pathPrefix: '/docs/1.x/view/studio',
      },
      chrome: {
        logo: {
          text: 'View Studio',
          badge: 'Operations',
          icon: 'tabler-tools',
          tone: 'warning',
          href: '/docs/1.x/view/studio',
        },
      },
      nav: [
        { type: 'header', label: 'View Studio' },
        { label: 'Overview', doc: 'view/studio', icon: 'tabler-tools' },
        { label: 'Discovery', doc: 'view/studio/discovery-registries', icon: 'tabler-radar' },
        { label: 'Analysis', doc: 'view/studio/analysis-pipelines', icon: 'tabler-chart-dots' },
        { label: 'Stories & Snapshots', doc: 'view/studio/stories-fixtures-snapshots', icon: 'tabler-photo' },
        { label: 'Preview', doc: 'view/studio/preview-control-plane', icon: 'tabler-device-desktop' },
      ],
    },

    operations: {
      key: 'operations',
      title: 'RawNode View Operations',
      subtitle: 'Commands, health, metrics, precompilation, deployment, rollback, performance, and migration',
      home: '/docs/1.x/view/operations',
      rootDoc: 'view/operations',
      bodyClass: 'docs-section-view-operations',
      match: {
        section: 'view-operations',
        docPrefix: 'view/operations',
        viewPrefix: 'docs/view/operations',
        pathPrefix: '/docs/1.x/view/operations',
      },
      chrome: {
        logo: {
          text: 'View Operations',
          badge: 'Production',
          icon: 'tabler-building-factory-2',
          tone: 'danger',
          href: '/docs/1.x/view/operations',
        },
      },
      nav: [
        { type: 'header', label: 'View Operations' },
        { label: 'Commands', doc: 'view/operations', icon: 'tabler-terminal-2' },
        { label: 'Production Readiness', doc: 'view/operations/production-readiness', icon: 'tabler-checkup-list' },
        { label: 'Deployment', doc: 'view/operations/deployment-rollback', icon: 'tabler-rocket' },
        { label: 'Performance', doc: 'view/operations/performance', icon: 'tabler-gauge' },
      ],
    },

    integrations: {
      key: 'integrations',
      title: 'RawNode View Integrations',
      subtitle: 'Routes, Reactive, SDSPA, Live, Editor, platform services, Express, and Fastify',
      home: '/docs/1.x/view/integrations',
      rootDoc: 'view/integrations',
      bodyClass: 'docs-section-view-integrations',
      match: {
        section: 'view-integrations',
        docPrefix: 'view/integrations',
        viewPrefix: 'docs/view/integrations',
        pathPrefix: '/docs/1.x/view/integrations',
      },
      chrome: {
        logo: {
          text: 'View Integrations',
          badge: 'Platform',
          icon: 'tabler-plug-connected',
          tone: 'info',
          href: '/docs/1.x/view/integrations',
        },
      },
      nav: [
        { type: 'header', label: 'View Integrations' },
        { label: 'Overview', doc: 'view/integrations', icon: 'tabler-plug-connected' },
        { label: 'Routes', doc: 'view/integrations/routes', icon: 'tabler-route' },
        { label: 'Reactive', doc: 'view/integrations/reactive', icon: 'tabler-activity' },
        { label: 'SDSPA', doc: 'view/integrations/sdspa', icon: 'tabler-app-window' },
        { label: 'Live', doc: 'view/integrations/live', icon: 'tabler-broadcast' },
        { label: 'Editor', doc: 'view/integrations/editor', icon: 'tabler-edit' },
      ],
    },

    tutorials: {
      key: 'tutorials',
      title: 'RawNode View Tutorials',
      subtitle: 'Complete applications from first page through Universal View and enterprise release',
      home: '/docs/1.x/view/tutorials',
      rootDoc: 'view/tutorials',
      bodyClass: 'docs-section-view-tutorials',
      match: {
        section: 'view-tutorials',
        docPrefix: 'view/tutorials',
        viewPrefix: 'docs/view/tutorials',
        pathPrefix: '/docs/1.x/view/tutorials',
      },
      chrome: {
        logo: {
          text: 'View Tutorials',
          badge: 'Build',
          icon: 'tabler-school',
          tone: 'success',
          href: '/docs/1.x/view/tutorials',
        },
      },
      nav: [
        { type: 'header', label: 'View Tutorials' },
        { label: 'Simple Website', doc: 'view/tutorials', icon: 'tabler-world-www' },
        { label: 'Component Library', doc: 'view/tutorials/component-library', icon: 'tabler-components' },
        { label: 'Markdown Docs Site', doc: 'view/tutorials/markdown-docs-site', icon: 'tabler-markdown' },
        { label: 'Universal Dashboard', doc: 'view/tutorials/universal-dashboard', icon: 'tabler-dashboard' },
        { label: 'Enterprise Release', doc: 'view/tutorials/production-enterprise', icon: 'tabler-building-factory-2' },
      ],
    },

    reference: {
      key: 'reference',
      title: 'RawNode View Reference',
      subtitle: 'APIs, RNV, directives, helpers, configuration, manifests, errors, events, and metrics',
      home: '/docs/1.x/view/reference',
      rootDoc: 'view/reference',
      bodyClass: 'docs-section-view-reference',
      match: {
        section: 'view-reference',
        docPrefix: 'view/reference',
        viewPrefix: 'docs/view/reference',
        pathPrefix: '/docs/1.x/view/reference',
      },
      chrome: {
        logo: {
          text: 'View Reference',
          badge: 'Reference',
          icon: 'tabler-braces',
          tone: 'secondary',
          href: '/docs/1.x/view/reference',
        },
      },
      nav: [
        { type: 'header', label: 'View Reference' },
        { label: 'API Index', doc: 'view/reference', icon: 'tabler-braces' },
        { label: 'RNV & Components', doc: 'view/reference/rnv', icon: 'tabler-code' },
        { label: 'Operations', doc: 'view/reference/operations', icon: 'tabler-terminal-2' },
      ],
    },

    internals: {
      key: 'internals',
      title: 'RawNode View Internals',
      subtitle: 'Architecture, extension authoring, testing, and contributor contracts',
      home: '/docs/1.x/view/internals',
      rootDoc: 'view/internals',
      bodyClass: 'docs-section-view-internals',
      match: {
        section: 'view-internals',
        docPrefix: 'view/internals',
        viewPrefix: 'docs/view/internals',
        pathPrefix: '/docs/1.x/view/internals',
      },
      chrome: {
        logo: {
          text: 'View Internals',
          badge: 'Contributors',
          icon: 'tabler-hierarchy-3',
          tone: 'dark',
          href: '/docs/1.x/view/internals',
        },
      },
      nav: [
        { type: 'header', label: 'View Internals' },
        { label: 'Internals & Contributor Guide', doc: 'view/internals', icon: 'tabler-hierarchy-3' },
      ],
    },
  },
};
