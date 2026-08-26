
'use strict';
// config/docs/rawmongo.js
export default {
  key: 'rawmongo',
  title: 'RawMongo',
  subtitle: 'MongoDB driver, ORM, migrations and GridFS',
  brand: 'RawMongo',
  home: '/docs/1.x/rawmongo',
  rootDoc: 'rawmongo',
  bodyClass: 'docs-section-rawmongo',
  match: {
    section: 'rawmongo',
    docPrefix: 'rawmongo',
    viewPrefix: 'docs/rawmongo',
    pathPrefix: '/docs/1.x/rawmongo',
  },

  chrome: {
    logo: {
      text: 'RawMongo',
      badge: 'Database',
      icon: 'tabler-database',
      tone: 'success',
      href: '/docs/1.x/rawmongo',
    },
    sidebarFooter: {
      links: [
        { label: 'Framework Docs', href: '/docs/1.x', icon: 'tabler-arrow-left', variant: 'label-secondary' },
        { label: 'RawMongo API', href: '/docs/1.x/api/rawmongo', icon: 'tabler-braces', variant: 'text-secondary' },
      ],
    },
  },

  nav: [
    { type: 'header', label: 'RawMongo' },
    { label: 'Overview', doc: 'rawmongo', icon: 'tabler-database' },
    { label: 'Quick Start', doc: 'rawmongo/quick-start', icon: 'tabler-bolt' },
    { label: 'Models', doc: 'rawmongo/models', icon: 'tabler-cube' },
    { label: 'Query Builder', doc: 'rawmongo/query-builder', icon: 'tabler-filter-code' },
    { label: 'Relationships', doc: 'rawmongo/relationships', icon: 'tabler-hierarchy-2' },
    { label: 'Schema', doc: 'rawmongo/schema', icon: 'tabler-schema' },
    { label: 'Migrations', doc: 'rawmongo/migrations', icon: 'tabler-database-export' },
    { label: 'GridFS', doc: 'rawmongo/gridfs', icon: 'tabler-archive' },
    {
      label: 'Admin API',
      icon: 'tabler-user-shield',
      children: [
        { label: 'Overview', doc: 'rawmongo/admin' },
        { label: 'Core Philosophy', doc: 'rawmongo/admin/core-philosophy' },
        { label: 'Exhaustive API', doc: 'rawmongo/admin/exhaustive-api' },
        { label: 'Enterprise Adoption', doc: 'rawmongo/admin/enterprise-adoption' },
      ],
    },
  ],

  children: {
    model: {
      key: 'model',
      title: 'RawMongo Model',
      subtitle: 'ORM models, lifecycle, relationships, security, testing, and production operation',
      home: '/docs/1.x/rawmongo/model',
      rootDoc: 'rawmongo/model',
      bodyClass: 'docs-section-rawmongo-model',
      match: {
        section: 'rawmongo-model',
        docPrefix: 'rawmongo/model',
        viewPrefix: 'docs/rawmongo/model',
        pathPrefix: '/docs/1.x/rawmongo/model',
      },
      chrome: {
        logo: {
          text: 'RawMongo Model',
          badge: 'ORM',
          icon: 'tabler-cube',
          tone: 'success',
          href: '/docs/1.x/rawmongo/model',
        },
      },
      nav: [
        { type: 'header', label: 'Introduction' },
        { label: 'RawMongo Model', doc: 'rawmongo/model', icon: 'tabler-cube' },
        { label: 'Quick Start', doc: 'rawmongo/model/quick-start', icon: 'tabler-bolt' },
        { label: 'Overview', doc: 'rawmongo/model/overview', icon: 'tabler-map' },
        { type: 'header', label: 'Dig Deeper' },
        { label: 'Anatomy', doc: 'rawmongo/model/anatomy', icon: 'tabler-anatomy' },
        { label: 'Relationships', doc: 'rawmongo/model/relationships', icon: 'tabler-hierarchy-2' },
        { label: 'Security', doc: 'rawmongo/model/security', icon: 'tabler-shield-lock' },
        { label: 'Testing', doc: 'rawmongo/model/testing', icon: 'tabler-test-pipe' },
      ],
    },

    admin: {
      key: 'admin',
      title: 'RawMongo Admin',
      subtitle: 'Administrative commands, diagnostics and operational controls',
      home: '/docs/1.x/rawmongo/admin',
      match: {
        docPrefix: 'rawmongo/admin',
        viewPrefix: 'docs/rawmongo/admin',
        pathPrefix: '/docs/1.x/rawmongo/admin',
      },
      chrome: {
        logo: {
          text: 'RawMongo Admin',
          badge: 'Enterprise',
          icon: 'tabler-user-shield',
          tone: 'danger',
          href: '/docs/1.x/rawmongo/admin',
        },
      },
      sidebar: {
        footer: 'components/docs/rawmongo/admin/sidebar/footer',
      },
      slots: {
        sidebarAfterMeta: 'components/docs/rawmongo/admin/sidebar/quick-links',
      },
      nav: [
        { type: 'header', label: 'Admin API' },
        { label: 'Overview', doc: 'rawmongo/admin', icon: 'tabler-layout-dashboard' },
        { label: 'Core Philosophy', doc: 'rawmongo/admin/core-philosophy', icon: 'tabler-bulb' },
        {
          label: 'API Surface',
          icon: 'tabler-braces',
          children: [
            { label: 'Exhaustive API', doc: 'rawmongo/admin/exhaustive-api' },
            { label: 'Commands', doc: 'rawmongo/admin/command' },
            { label: 'Type Surface', doc: 'rawmongo/admin/type-surface' },
            {
              label: 'Operational APIs',
              children: [
                { label: 'Observability', doc: 'rawmongo/admin/observability' },
                { label: 'Contract Tests', doc: 'rawmongo/admin/contract-tests' },
                { label: 'Production Runbooks', doc: 'rawmongo/admin/production-runbooks' },
              ],
            },
          ],
        },
        { label: 'Enterprise Adoption', doc: 'rawmongo/admin/enterprise-adoption', icon: 'tabler-building' },
        { label: 'Security', doc: 'rawmongo/admin/security', icon: 'tabler-shield-lock' },
        { label: 'Performance', doc: 'rawmongo/admin/performance', icon: 'tabler-gauge' },
      ],
    },
  },
};
