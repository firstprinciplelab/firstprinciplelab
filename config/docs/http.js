
'use strict';


// config/docs/http.js

export default {
  key: 'http',
  title: 'RawNode HTTP',
  subtitle: 'Server, router, requests, responses and middleware',
  brand: 'RawNode HTTP',
  home: '/docs/1.x/http',
  rootDoc: 'http',
  bodyClass: 'docs-section-http',
  match: {
    section: 'http',
    docPrefix: 'http',
    viewPrefix: 'docs/http',
    pathPrefix: '/docs/1.x/http',
  },

  chrome: {
    logo: {
      text: 'RawNode HTTP',
      badge: 'Module',
      icon: 'tabler-world-www',
      tone: 'info',
      href: '/docs/1.x/http',
    },
    sidebarFooter: {
      links: [
        { label: 'Framework Docs', href: '/docs/1.x', icon: 'tabler-arrow-left', variant: 'label-secondary' },
        { label: 'HTTP API', href: '/docs/1.x/api/http', icon: 'tabler-braces', variant: 'text-secondary' },
      ],
    },
  },

  nav: [
    { type: 'header', label: 'RawNode HTTP' },
    { label: 'Overview', doc: 'http', icon: 'tabler-world-www' },
    { label: 'Server', doc: 'http/server', icon: 'tabler-server' },
    {
      label: 'Routing',
      doc: 'http/routing',
      icon: 'tabler-route',
      matchDescendants: true,
      children: [
        { label: 'Basic Routes', doc: 'http/routing/basic' },
        { label: 'Route Groups', doc: 'http/routing/groups' },
        { label: 'Named Routes', doc: 'http/routing/named-routes' },
        { label: 'Route Model Binding', doc: 'http/routing/model-binding' },
        {
          label: 'Advanced Routing',
          icon: 'tabler-settings-code',
          children: [
            { label: 'Radix Trie', doc: 'http/routing/advanced/radix-trie' },
            { label: 'Constraints', doc: 'http/routing/advanced/constraints' },
            { label: 'Middleware Pipelines', doc: 'http/routing/advanced/pipelines' },
          ],
        },
      ],
    },
    { label: 'Requests', doc: 'http/requests', icon: 'tabler-arrow-right' },
    { label: 'Responses', doc: 'http/responses', icon: 'tabler-arrow-back-up' },
    { label: 'Middleware', doc: 'http/middleware', icon: 'tabler-layers-intersect' },
    { label: 'Uploads', doc: 'http/uploads', icon: 'tabler-cloud-upload' },
    { label: 'Rate Limiting', doc: 'http/rate-limiting', icon: 'tabler-gauge' },
  ],

  children: {
    routing: {
      key: 'routing',
      title: 'RawNode Router',
      subtitle: 'Radix-trie routing, groups, bindings and middleware pipelines',
      home: '/docs/1.x/http/routing',
      match: {
        docPrefix: 'http/routing',
        viewPrefix: 'docs/http/routing',
        pathPrefix: '/docs/1.x/http/routing',
      },
      chrome: {
        logo: {
          text: 'RawNode Router',
          badge: 'HTTP',
          icon: 'tabler-route',
          tone: 'warning',
          href: '/docs/1.x/http/routing',
        },
      },
      nav: [
        { type: 'header', label: 'Routing' },
        { label: 'Overview', doc: 'http/routing', icon: 'tabler-route' },
        { label: 'Basic Routes', doc: 'http/routing/basic', icon: 'tabler-point' },
        { label: 'Route Groups', doc: 'http/routing/groups', icon: 'tabler-folders' },
        { label: 'Named Routes', doc: 'http/routing/named-routes', icon: 'tabler-tag' },
        { label: 'Model Binding', doc: 'http/routing/model-binding', icon: 'tabler-link' },
        {
          label: 'Advanced',
          icon: 'tabler-settings-code',
          children: [
            { label: 'Radix Trie', doc: 'http/routing/advanced/radix-trie' },
            { label: 'Constraints', doc: 'http/routing/advanced/constraints' },
            {
              label: 'Middleware Pipelines',
              doc: 'http/routing/advanced/pipelines',
              children: [
                { label: 'Compilation', doc: 'http/routing/advanced/pipelines/compilation' },
                { label: 'Caching', doc: 'http/routing/advanced/pipelines/caching' },
                { label: 'Diagnostics', doc: 'http/routing/advanced/pipelines/diagnostics' },
              ],
            },
          ],
        },
      ],
    },
  },
};
