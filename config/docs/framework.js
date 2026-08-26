
'use strict';

// config/docs/menus/rawmongo.js

export default {
  key: 'framework',
  title: 'RawNode Framework',
  subtitle: 'Official framework documentation',
  brand: 'RawNode',
  home: '/docs/1.x',
  rootDoc: 'index',
  bodyClass: 'docs-section-framework',
  match: { root: true },

  chrome: {
    logo: {
      text: 'RawNode',
      badge: 'Docs',
      icon: 'tabler-brand-nodejs',
      tone: 'primary',
      href: '/docs/1.x',
    },
    versions: [
      { value: '1.x', label: '1.x Stable', href: '/docs/1.x', current: true },
      { value: 'next', label: 'Next', href: '/docs/next' },
    ],
    sidebarFooter: {
      links: [
        { label: 'GitHub', href: 'https://github.com/rawnode', icon: 'tabler-brand-github', target: '_blank', variant: 'label-secondary' },
        { label: 'Get help', href: '/docs/support', icon: 'tabler-lifebuoy', variant: 'text-secondary' },
      ],
    },
  },

  nav: [
    { type: 'header', label: 'Getting Started' },
    { label: 'Introduction', doc: 'introduction', icon: 'tabler-rocket' },
    { label: 'Installation', doc: 'installation', icon: 'tabler-download' },
    { label: 'Quick Start', doc: 'quick-start', icon: 'tabler-bolt' },
    { label: 'Configuration', doc: 'configuration', icon: 'tabler-settings-code' },

    { type: 'header', label: 'Core Architecture' },
    {
      label: 'Foundation',
      icon: 'tabler-box-multiple',
      children: [
        { label: 'Application', doc: 'foundation/application' },
        { label: 'Service Container', doc: 'foundation/container' },
        { label: 'Service Providers', doc: 'foundation/providers' },
        { label: 'Bootstrapper', doc: 'foundation/bootstrapper' },
      ],
    },

    { type: 'header', label: 'Reference' },
    { label: 'API Reference', doc: 'api', icon: 'tabler-braces' },
    { label: 'CLI', doc: 'cli', icon: 'tabler-terminal-2' },
    { label: 'Changelog', href: '/docs/changelog', icon: 'tabler-history' },
  ],
};
