'use strict';

export default {
  versions: ['1.x', 'next'],
  defaultVersion: '1.x',
  tree: [
    {
      type: 'header',
      label: 'Start Here',
    },
    {
      label: 'Introduction',
      icon: 'tabler-home',
      href: '/docs/1.x/introduction',
      slug: 'introduction',
    },
    {
      label: 'Installation',
      icon: 'tabler-package',
      href: '/docs/1.x/installation',
      slug: 'installation',
    },
    {
      type: 'header',
      label: 'Core Framework',
    },
    {
      label: 'HTTP & Routes',
      icon: 'tabler-route',
      href: '/docs/1.x/http',
      slug: 'http',
      children: [
        { label: 'Router', href: '/docs/1.x/http/router', slug: 'http/router' },
        { label: 'Middleware', href: '/docs/1.x/http/middleware', slug: 'http/middleware' },
        { label: 'Controllers', href: '/docs/1.x/http/controllers', slug: 'http/controllers' },
      ],
    },
    {
      label: 'RawMongo',
      icon: 'tabler-database',
      href: '/docs/1.x/rawmongo',
      slug: 'rawmongo',
      children: [
        { label: 'Overview', href: '/docs/1.x/rawmongo', slug: 'rawmongo' },
        {
          label: 'Model',
          href: '/docs/1.x/rawmongo/model',
          slug: 'rawmongo/model',
          children: [
            { label: 'Attributes', href: '/docs/1.x/rawmongo/model/attributes', slug: 'rawmongo/model/attributes' },
            { label: 'Casting', href: '/docs/1.x/rawmongo/model/casting', slug: 'rawmongo/model/casting' },
            { label: 'Hooks', href: '/docs/1.x/rawmongo/model/hooks', slug: 'rawmongo/model/hooks' },
          ],
        },
        { label: 'Collection', href: '/docs/1.x/rawmongo/collection', slug: 'rawmongo/collection' },
        { label: 'Query Builder', href: '/docs/1.x/rawmongo/query-builder', slug: 'rawmongo/query-builder' },
        { label: 'Relationships', href: '/docs/1.x/rawmongo/relationships', slug: 'rawmongo/relationships' },
        { label: 'Migrations', href: '/docs/1.x/rawmongo/migrations', slug: 'rawmongo/migrations' },
      ],
    },
    {
      type: 'header',
      label: 'Realtime & Browser',
    },
    {
      label: 'SDSPA',
      icon: 'tabler-arrows-exchange',
      href: '/docs/1.x/sdspa',
      slug: 'sdspa',
      children: [
        { label: 'Routing', href: '/docs/1.x/sdspa/routing', slug: 'sdspa/routing' },
        { label: 'Page Descriptors', href: '/docs/1.x/sdspa/page-descriptors', slug: 'sdspa/page-descriptors' },
        { label: 'Assets', href: '/docs/1.x/sdspa/assets', slug: 'sdspa/assets' },
        { label: 'Modules', href: '/docs/1.x/sdspa/modules', slug: 'sdspa/modules' },
      ],
    },
    {
      label: 'Live',
      icon: 'tabler-bolt',
      href: '/docs/1.x/live',
      slug: 'live',
      children: [
        { label: 'Components', href: '/docs/1.x/live/components', slug: 'live/components' },
        { label: 'Actions', href: '/docs/1.x/live/actions', slug: 'live/actions' },
        { label: 'Persistence', href: '/docs/1.x/live/persistence', slug: 'live/persistence' },
      ],
    },
    {
      label: 'Reactive',
      icon: 'tabler-components',
      href: '/docs/1.x/reactive',
      slug: 'reactive',
    },
  ],
};
