'use strict';

// config/docs/sdspa.js

/**
 * RawNode SDSPA documentation-context definition.
 *
 * The canonical sidebar trees are supplied by config/docs/index.js from the
 * catalogue-backed builders under config/docs/menus/sdspa/. The small nav
 * arrays below are compatibility fallbacks for consumers that import this
 * definition directly without loading the complete documentation registry.
 */
export default {
  key: 'sdspa',
  title: 'RawNode SDSPA',
  subtitle:
    'Server-authoritative applications, persistent layouts, transactional navigation, and SDSPA Studio',
  brand: 'RawNode SDSPA',
  home: '/docs/1.x/sdspa',
  rootDoc: 'sdspa',
  bodyClass: 'docs-section-sdspa',

  match: {
    section: 'sdspa',
    docPrefix: 'sdspa',
    viewPrefix: 'docs/sdspa',
    pathPrefix: '/docs/1.x/sdspa',
  },

  chrome: {
    logo: {
      text: 'RawNode SDSPA',
      badge: 'Application Runtime',
      icon: 'tabler-app-window',
      tone: 'primary',
      href: '/docs/1.x/sdspa',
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
          label: 'SDSPA API',
          href: '/docs/1.x/sdspa/api',
          icon: 'tabler-braces',
          variant: 'text-secondary',
        },
      ],
    },
  },

  nav: [
    { type: 'header', label: 'RawNode SDSPA' },
    { label: 'Introduction', doc: 'sdspa', icon: 'tabler-rocket' },
    { label: 'Quick Start', doc: 'sdspa/quick-start', icon: 'tabler-bolt' },
    { label: 'Overview', doc: 'sdspa/overview', icon: 'tabler-map' },
  ],

  children: {
    cookbook: {
      key: 'cookbook',
      title: 'RawNode SDSPA Cookbook',
      subtitle: 'Complete, task-oriented SDSPA recipes',
      home: '/docs/1.x/sdspa/cookbook',
      rootDoc: 'sdspa/cookbook',
      bodyClass: 'docs-section-sdspa-cookbook',

      match: {
        section: 'sdspa-cookbook',
        docPrefix: 'sdspa/cookbook',
        viewPrefix: 'docs/sdspa/cookbook',
        pathPrefix: '/docs/1.x/sdspa/cookbook',
      },

      chrome: {
        logo: {
          text: 'SDSPA Cookbook',
          badge: 'Recipes',
          icon: 'tabler-chef-hat',
          tone: 'success',
          href: '/docs/1.x/sdspa/cookbook',
        },
      },

      nav: [
        { type: 'header', label: 'SDSPA Cookbook' },
        { label: 'Cookbook Home', doc: 'sdspa/cookbook', icon: 'tabler-chef-hat' },
      ],
    },

    troubleshooting: {
      key: 'troubleshooting',
      title: 'RawNode SDSPA Troubleshooting',
      subtitle: 'Configuration, navigation, lifecycle, and deployment diagnostics',
      home: '/docs/1.x/sdspa/troubleshooting',
      rootDoc: 'sdspa/troubleshooting',
      bodyClass: 'docs-section-sdspa-troubleshooting',

      match: {
        section: 'sdspa-troubleshooting',
        docPrefix: 'sdspa/troubleshooting',
        viewPrefix: 'docs/sdspa/troubleshooting',
        pathPrefix: '/docs/1.x/sdspa/troubleshooting',
      },

      chrome: {
        logo: {
          text: 'SDSPA Troubleshooting',
          badge: 'Diagnostics',
          icon: 'tabler-lifebuoy',
          tone: 'warning',
          href: '/docs/1.x/sdspa/troubleshooting',
        },
      },

      nav: [
        { type: 'header', label: 'Troubleshooting' },
        { label: 'Troubleshooting Home', doc: 'sdspa/troubleshooting', icon: 'tabler-lifebuoy' },
      ],
    },

    api: {
      key: 'api',
      title: 'RawNode SDSPA API Reference',
      subtitle: 'Server, browser, definition, descriptor, protocol, and Studio APIs',
      home: '/docs/1.x/sdspa/api',
      rootDoc: 'sdspa/api',
      bodyClass: 'docs-section-sdspa-api',

      match: {
        section: 'sdspa-api',
        docPrefix: 'sdspa/api',
        viewPrefix: 'docs/sdspa/api',
        pathPrefix: '/docs/1.x/sdspa/api',
      },

      chrome: {
        logo: {
          text: 'SDSPA API',
          badge: 'Reference',
          icon: 'tabler-braces',
          tone: 'info',
          href: '/docs/1.x/sdspa/api',
        },
      },

      nav: [
        { type: 'header', label: 'API Reference' },
        { label: 'API Home', doc: 'sdspa/api', icon: 'tabler-braces' },
      ],
    },
  },
};
