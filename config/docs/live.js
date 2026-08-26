'use strict';

// config/docs/live.js

/**
 * RawNode Live documentation-context definition.
 *
 * Canonical page identity and sidebar trees are supplied by
 * config/docs/menus/live/. The compact nav arrays below are compatibility
 * fallbacks for consumers that import this definition without loading the
 * complete documentation registry.
 */
export default {
  key: 'live',
  title: 'RawNode Live',
  subtitle:
    'Server-authoritative components, browser control, realtime delivery, full-page SDSPA, and enterprise operations',
  brand: 'RawNode Live',
  home: '/docs/1.x/live',
  rootDoc: 'live',
  bodyClass: 'docs-section-live',

  match: {
    section: 'live',
    docPrefix: 'live',
    viewPrefix: 'docs/live',
    pathPrefix: '/docs/1.x/live',
  },

  chrome: {
    logo: {
      text: 'RawNode Live',
      badge: 'Realtime UI Platform',
      icon: 'tabler-broadcast',
      tone: 'primary',
      href: '/docs/1.x/live',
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
          label: 'Live Tutorials',
          href: '/docs/1.x/live/tutorials',
          icon: 'tabler-school',
          variant: 'text-primary',
        },
        {
          label: 'Live Reference',
          href: '/docs/1.x/live/reference',
          icon: 'tabler-braces',
          variant: 'text-secondary',
        },
      ],
    },
  },

  landing: {
    tasks: [
      { label: 'Build my first Counter', doc: 'live/first-application', icon: 'tabler-bolt' },
      { label: 'Understand components and lifecycle', doc: 'live/components', icon: 'tabler-components' },
      { label: 'Build forms and bind data', doc: 'live/forms', icon: 'tabler-forms' },
      { label: 'Compose nested components', doc: 'live/trees', icon: 'tabler-hierarchy-3' },
      { label: 'Use the Browser Control Plane', doc: 'live/browser', icon: 'tabler-browser-check' },
      { label: 'Build full-page SDSPA applications', doc: 'live/pages', icon: 'tabler-app-window' },
      { label: 'Operate realtime and clustered state', doc: 'live/protocol', icon: 'tabler-network' },
      { label: 'Prepare for production', doc: 'live/operations', icon: 'tabler-building-factory-2' },
      { label: 'Use Live Studio', doc: 'live/studio', icon: 'tabler-tools' },
      { label: 'Browse the complete reference', doc: 'live/reference', icon: 'tabler-braces' },
    ],
    audiences: [
      { key: 'application', label: 'Application Developer' },
      { key: 'frontend', label: 'Frontend / Hybrid Developer' },
      { key: 'backend', label: 'Backend Developer' },
      { key: 'operator', label: 'Platform Operator' },
      { key: 'security', label: 'Security Engineer' },
      { key: 'enterprise', label: 'Enterprise Architect' },
      { key: 'studio', label: 'Studio / QA Engineer' },
      { key: 'extension', label: 'Extension Author' },
      { key: 'contributor', label: 'Framework Contributor' },
    ],
  },

  nav: [
    { type: 'header', label: 'RawNode Live' },
    { label: 'Overview', doc: 'live', icon: 'tabler-broadcast' },
    { label: 'Quick Start', doc: 'live/first-application', icon: 'tabler-bolt' },
    { label: 'Components', doc: 'live/components', icon: 'tabler-components' },
    { label: 'Actions & Forms', doc: 'live/actions', icon: 'tabler-forms' },
    { label: 'Component Trees', doc: 'live/trees', icon: 'tabler-hierarchy-3' },
    { label: 'Views & Markdown', doc: 'live/views', icon: 'tabler-template' },
    { label: 'Browser Control Plane', doc: 'live/browser', icon: 'tabler-browser-check' },
    { label: 'Full-Page Live & SDSPA', doc: 'live/pages', icon: 'tabler-app-window' },
    { label: 'Protocol & Delivery', doc: 'live/protocol', icon: 'tabler-route-2' },
    { label: 'State & Clustering', doc: 'live/state', icon: 'tabler-network' },
    { label: 'Security', doc: 'live/security', icon: 'tabler-shield-lock' },
    { label: 'Live Studio', doc: 'live/studio', icon: 'tabler-tools' },
    { label: 'Production', doc: 'live/operations', icon: 'tabler-building-factory-2' },
    { label: 'Tutorials', doc: 'live/tutorials', icon: 'tabler-school' },
    { label: 'Reference', doc: 'live/reference', icon: 'tabler-braces' },
  ],

  children: {
    browser: {
      key: 'browser',
      title: 'RawNode Live Browser Platform',
      subtitle: 'Browser Control Plane, DOM ownership, RawNode Reactive integration, and local execution',
      home: '/docs/1.x/live/browser',
      rootDoc: 'live/browser',
      bodyClass: 'docs-section-live-browser',
      match: { section: 'live-browser', docPrefix: 'live/browser', viewPrefix: 'docs/live/browser', pathPrefix: '/docs/1.x/live/browser' },
      chrome: { logo: { text: 'Live Browser', badge: 'Control Plane', icon: 'tabler-browser-check', tone: 'primary', href: '/docs/1.x/live/browser' } },
      nav: [
        { type: 'header', label: 'Live Browser Platform' },
        { label: 'Browser Runtime', doc: 'live/browser', icon: 'tabler-browser-check' },
        { label: 'Patch Pipeline', doc: 'live/browser-advanced', icon: 'tabler-binary-tree-2' },
        { label: 'Reactive Integration', doc: 'live/reactive', icon: 'tabler-activity' },
      ],
    },
    pages: {
      key: 'pages',
      title: 'RawNode Live Pages & SDSPA',
      subtitle: 'RNV, Markdown, full-page rendering, layouts, page modules, and SDSPA navigation',
      home: '/docs/1.x/live/pages',
      rootDoc: 'live/pages',
      bodyClass: 'docs-section-live-pages',
      match: { section: 'live-pages', docPrefix: 'live/pages', viewPrefix: 'docs/live/pages', pathPrefix: '/docs/1.x/live/pages' },
      chrome: { logo: { text: 'Live Pages', badge: 'SDSPA', icon: 'tabler-app-window', tone: 'info', href: '/docs/1.x/live/pages' } },
      nav: [
        { type: 'header', label: 'Live Pages & SDSPA' },
        { label: 'Views', doc: 'live/views', icon: 'tabler-template' },
        { label: 'Markdown', doc: 'live/markdown', icon: 'tabler-markdown' },
        { label: 'Full-Page Live', doc: 'live/pages', icon: 'tabler-layout-dashboard' },
        { label: 'SDSPA', doc: 'live/sdspa', icon: 'tabler-app-window' },
      ],
    },
    realtime: {
      key: 'realtime',
      title: 'RawNode Live Realtime Runtime',
      subtitle: 'Protocol, delivery semantics, state, rooms, Redis, resume, and clustering',
      home: '/docs/1.x/live/protocol',
      rootDoc: 'live/protocol',
      bodyClass: 'docs-section-live-realtime',
      match: { section: 'live-realtime', docPrefix: 'live/protocol', viewPrefix: 'docs/live/protocol', pathPrefix: '/docs/1.x/live/protocol' },
      chrome: { logo: { text: 'Live Realtime', badge: 'Protocol', icon: 'tabler-route-2', tone: 'warning', href: '/docs/1.x/live/protocol' } },
      nav: [
        { type: 'header', label: 'Realtime Runtime' },
        { label: 'Protocol', doc: 'live/protocol', icon: 'tabler-route-2' },
        { label: 'Delivery', doc: 'live/delivery', icon: 'tabler-timeline-event' },
        { label: 'State & Rooms', doc: 'live/state', icon: 'tabler-database-broadcast' },
        { label: 'Clustering', doc: 'live/cluster', icon: 'tabler-network' },
      ],
    },
    enterprise: {
      key: 'enterprise',
      title: 'RawNode Live Security & Enterprise',
      subtitle: 'Signed state, Auth, Access, Session, tenancy, CSP, uploads, audit, and production policy',
      home: '/docs/1.x/live/security',
      rootDoc: 'live/security',
      bodyClass: 'docs-section-live-enterprise',
      match: { section: 'live-enterprise', docPrefix: 'live/security', viewPrefix: 'docs/live/security', pathPrefix: '/docs/1.x/live/security' },
      chrome: { logo: { text: 'Live Enterprise', badge: 'Security', icon: 'tabler-shield-lock', tone: 'danger', href: '/docs/1.x/live/security' } },
      nav: [
        { type: 'header', label: 'Security & Enterprise' },
        { label: 'Security Model', doc: 'live/security', icon: 'tabler-shield-lock' },
        { label: 'Enterprise Integration', doc: 'live/enterprise', icon: 'tabler-building-bank' },
      ],
    },
    studio: {
      key: 'studio',
      title: 'RawNode Live Studio',
      subtitle: 'Definitions, discovery, validation, previews, scenarios, manifests, diagnostics, and CI governance',
      home: '/docs/1.x/live/studio',
      rootDoc: 'live/studio',
      bodyClass: 'docs-section-live-studio',
      match: { section: 'live-studio', docPrefix: 'live/studio', viewPrefix: 'docs/live/studio', pathPrefix: '/docs/1.x/live/studio' },
      chrome: { logo: { text: 'Live Studio', badge: 'Tooling', icon: 'tabler-tools', tone: 'warning', href: '/docs/1.x/live/studio' } },
      nav: [
        { type: 'header', label: 'Live Studio' },
        { label: 'Studio Overview', doc: 'live/studio', icon: 'tabler-tools' },
        { label: 'Governance', doc: 'live/studio-governance', icon: 'tabler-shield-check' },
      ],
    },
    operations: {
      key: 'operations',
      title: 'RawNode Live Operations',
      subtitle: 'Configuration, assets, health, metrics, shutdown, failure handling, certification, deployment, and rollback',
      home: '/docs/1.x/live/operations',
      rootDoc: 'live/operations',
      bodyClass: 'docs-section-live-operations',
      match: { section: 'live-operations', docPrefix: 'live/operations', viewPrefix: 'docs/live/operations', pathPrefix: '/docs/1.x/live/operations' },
      chrome: { logo: { text: 'Live Operations', badge: 'Production', icon: 'tabler-building-factory-2', tone: 'danger', href: '/docs/1.x/live/operations' } },
      nav: [
        { type: 'header', label: 'Live Operations' },
        { label: 'Production Checklist', doc: 'live/operations', icon: 'tabler-checkup-list' },
        { label: 'Reliability', doc: 'live/reliability', icon: 'tabler-lifebuoy' },
      ],
    },
    tutorials: {
      key: 'tutorials',
      title: 'RawNode Live Tutorials & Cookbook',
      subtitle: 'Complete applications from Counter through offline-aware, multi-tenant, clustered realtime systems',
      home: '/docs/1.x/live/tutorials',
      rootDoc: 'live/tutorials',
      bodyClass: 'docs-section-live-tutorials',
      match: { section: 'live-tutorials', docPrefix: 'live/tutorials', viewPrefix: 'docs/live/tutorials', pathPrefix: '/docs/1.x/live/tutorials' },
      chrome: { logo: { text: 'Live Tutorials', badge: 'Build', icon: 'tabler-school', tone: 'success', href: '/docs/1.x/live/tutorials' } },
      nav: [
        { type: 'header', label: 'Tutorials & Cookbook' },
        { label: 'Essentials', doc: 'live/tutorials', icon: 'tabler-school' },
        { label: 'Enterprise Tutorials', doc: 'live/tutorials-enterprise', icon: 'tabler-building-skyscraper' },
      ],
    },
    reference: {
      key: 'reference',
      title: 'RawNode Live Reference',
      subtitle: 'Server API, browser API, exports, bindings, lifecycle, directives, views, props, and actions',
      home: '/docs/1.x/live/reference',
      rootDoc: 'live/reference',
      bodyClass: 'docs-section-live-reference',
      match: { section: 'live-reference', docPrefix: 'live/reference', viewPrefix: 'docs/live/reference', pathPrefix: '/docs/1.x/live/reference' },
      chrome: { logo: { text: 'Live Reference', badge: 'Reference', icon: 'tabler-braces', tone: 'secondary', href: '/docs/1.x/live/reference' } },
      nav: [
        { type: 'header', label: 'Live Reference' },
        { label: 'Server API', doc: 'live/reference', icon: 'tabler-server' },
        { label: 'Browser API', doc: 'live/reference/browser-api', icon: 'tabler-browser' },
      ],
    },
    internals: {
      key: 'internals',
      title: 'RawNode Live Internals',
      subtitle: 'Protocol, configuration, errors, metrics, compatibility, deprecations, architecture, and extensions',
      home: '/docs/1.x/live/internals',
      rootDoc: 'live/internals',
      bodyClass: 'docs-section-live-internals',
      match: { section: 'live-internals', docPrefix: 'live/internals', viewPrefix: 'docs/live/internals', pathPrefix: '/docs/1.x/live/internals' },
      chrome: { logo: { text: 'Live Internals', badge: 'Contributors', icon: 'tabler-code-dots', tone: 'dark', href: '/docs/1.x/live/internals' } },
      nav: [
        { type: 'header', label: 'Live Internals' },
        { label: 'Configuration', doc: 'live/internals', icon: 'tabler-settings-code' },
        { label: 'Architecture & Extensions', doc: 'live/internals/compatibility-deprecations-architecture-extensions', icon: 'tabler-code-dots' },
      ],
    },
  },
};
