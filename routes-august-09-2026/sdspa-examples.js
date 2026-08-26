'use strict';

// routes/sdspa-examples.js

import { Router } from '#Router';

import createAppMenu
  from '#configs/navigation/app.js';

import {
  APP_SHELL,
} from '#app/Support/Sdspa/AppShell.js';

/**
 * Extract a stable pathname from a RawNode HTTP request.
 *
 * @param {object|null} req
 * @returns {string}
 */
function requestPath(req) {
  try {
    return new URL(
      String(req?.url || '/app/sdspa/overview'),
      'http://rawnode.local',
    ).pathname;
  } catch {
    return '/app/sdspa/overview';
  }
}

/**
 * Build the data required by the persistent Vuexy application shell.
 *
 * This is especially important for a direct browser visit because the complete
 * layout must be rendered before a persistent shell exists in the browser.
 *
 * @param {object|null} req
 * @param {string} title
 * @param {string} description
 * @returns {object}
 */
function layoutData(req, title, description) {
  const currentPath = requestPath(req);

  return {
    appName:
      process.env.APP_NAME
      || 'RawNode',

    homeUrl: '/app/dashboard',

    currentYear:
      new Date().getUTCFullYear(),

    appLayoutVersion:
      APP_SHELL.version,

    appLayoutKey:
      APP_SHELL.key,

    appBuildId:
      APP_SHELL.buildId,

    appCurrentPath:
      currentPath,

    appMenu:
      createAppMenu(currentPath),

    title,
    description,
  };
}

/**
 * Build one canonical Router.sdspa()/Router.spa() route contract.
 *
 * Every route uses the same layout identity, which permits RawNode to preserve
 * the existing #rn-layout node while replacing only #app.
 *
 * @param {object} definition
 * @returns {object}
 */
function examplePage(definition) {
  const {
    id,
    title,
    description,
    icon,
    routeMethod,
    links = [],
  } = definition;

  return {
    pageId: id,

    layout:
      APP_SHELL.layout,

    target:
      APP_SHELL.target,

    layoutTarget:
      APP_SHELL.layoutTarget,

    layoutVersion:
      APP_SHELL.version,

    layoutKey:
      APP_SHELL.key,

    buildId:
      APP_SHELL.buildId,

    title,

    titleStrategy:
      'server',

    morph:
      true,

    preserveScroll:
      true,

    /*
     * These values are passed directly to the fragment view.
     */
    props: (req) => ({
      pageId: id,
      title,
      description,
      icon,
      routeMethod,
      currentPath: requestPath(req),
      links,
    }),

    /*
     * These values belong to resources/views/layouts/app.rnv.
     */
    layoutData: (req) => (
      layoutData(
        req,
        title,
        description,
      )
    ),
  };
}

/* -------------------------------------------------------------------------- */
/* Router.sdspa() example                                                     */
/* -------------------------------------------------------------------------- */

Router
  .sdspa(
    '/app/sdspa/overview',
    'sdspa.pages.example',
    examplePage({
      id: 'app.sdspa.overview',
      title: 'SDSPA Overview',
      description:
        'A direct Router.sdspa() page rendered inside the persistent Vuexy application shell.',
      icon: 'tabler-arrows-exchange',
      routeMethod: 'sdspa',

      links: [
        {
          label: 'Open Catalog',
          href: '/app/sdspa/catalog',
          icon: 'tabler-packages',
          primary: true,
        },
        {
          label: 'Open Reports',
          href: '/app/sdspa/reports',
          icon: 'tabler-chart-bar',
        },
      ],
    }),
  )
  .name('app.sdspa.overview');

/* -------------------------------------------------------------------------- */
/* Router.spa() example                                                       */
/* -------------------------------------------------------------------------- */

Router
  .spa(
    '/app/sdspa/catalog',
    'sdspa.pages.example',
    examplePage({
      id: 'app.sdspa.catalog',
      title: 'Product Catalog',
      description:
        'Router.spa() is the short alias of Router.sdspa() and uses the same server-driven lifecycle.',
      icon: 'tabler-packages',
      routeMethod: 'spa',

      links: [
        {
          label: 'Back to Overview',
          href: '/app/sdspa/overview',
          icon: 'tabler-arrow-left',
        },
        {
          label: 'Open Settings',
          href: '/app/sdspa/settings',
          icon: 'tabler-settings',
          primary: true,
        },
      ],
    }),
  )
  .name('app.sdspa.catalog');

/* -------------------------------------------------------------------------- */
/* Second Router.sdspa() example                                              */
/* -------------------------------------------------------------------------- */

Router
  .sdspa(
    '/app/sdspa/reports',
    'sdspa.pages.example',
    examplePage({
      id: 'app.sdspa.reports',
      title: 'SDSPA Reports',
      description:
        'This page demonstrates another component-style route using the same layouts.app shell identity.',
      icon: 'tabler-chart-bar',
      routeMethod: 'sdspa',

      links: [
        {
          label: 'Open Catalog',
          href: '/app/sdspa/catalog',
          icon: 'tabler-packages',
        },
        {
          label: 'Open Settings',
          href: '/app/sdspa/settings',
          icon: 'tabler-settings',
          primary: true,
        },
      ],
    }),
  )
  .name('app.sdspa.reports');

/* -------------------------------------------------------------------------- */
/* Second Router.spa() example                                                */
/* -------------------------------------------------------------------------- */

Router
  .spa(
    '/app/sdspa/settings',
    'sdspa.pages.example',
    examplePage({
      id: 'app.sdspa.settings',
      title: 'SDSPA Settings',
      description:
        'The Vuexy shell remains mounted while this settings fragment is committed into #app.',
      icon: 'tabler-settings',
      routeMethod: 'spa',

      links: [
        {
          label: 'Back to Overview',
          href: '/app/sdspa/overview',
          icon: 'tabler-arrow-left',
          primary: true,
        },
        {
          label: 'Open Reports',
          href: '/app/sdspa/reports',
          icon: 'tabler-chart-bar',
        },
      ],
    }),
  )
  .name('app.sdspa.settings');

export default Router;