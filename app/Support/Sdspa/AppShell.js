'use strict';
// app/Support/Sdspa/AppShell.js
/**
 * Canonical identity of resources/views/layouts/app.rnv.
 *
 * Every route that expects the existing Vuexy shell to remain mounted must
 * publish exactly the same layout name, selector, version, compatibility key,
 * and build identity.
 */
export const APP_BUILD_ID =
  process.env.APP_BUILD_ID
  || process.env.RAWNODE_BUILD_ID
  || process.env.ASSET_VERSION
  || 'app-development';

export const APP_SHELL = Object.freeze({
  layout: 'layouts.app',
  target: '#app',
  layoutTarget: '#rn-layout',
  version: '1',
  key: 'rawnode.app.vuexy.vertical',
  buildId: APP_BUILD_ID,
});

/**
 * Route metadata consumed by RawNode Routes and Response.render().
 */
export const APP_ROUTE_META = Object.freeze({
  sdspa: true,
  sdspaVersion: 3,

  sdspaTarget: APP_SHELL.target,
  sdspaLayoutTarget: APP_SHELL.layoutTarget,

  sdspaLayout: APP_SHELL.layout,
  sdspaLayoutVersion: APP_SHELL.version,
  sdspaLayoutKey: APP_SHELL.key,

  sdspaBuild: APP_SHELL.buildId,
});

/**
 * Build the explicit Response.render() options for an application page.
 *
 * Explicit response options and route metadata intentionally agree. This gives
 * direct document requests and client-side navigations the same contract.
 *
 * @param {object} [overrides]
 * @returns {object}
 */
export function appRenderOptions(overrides = {}) {
  const {
    meta,
    metadata,
    ...rest
  } = overrides || {};

  return {
    sdspa: true,

    layout: APP_SHELL.layout,
    target: APP_SHELL.target,
    layoutTarget: APP_SHELL.layoutTarget,

    layoutVersion: APP_SHELL.version,
    layoutKey: APP_SHELL.key,
    buildId: APP_SHELL.buildId,

    morph: true,
    preserveScroll: true,
    titleStrategy: 'server',

    ...rest,

    metadata: {
      shell: APP_SHELL.key,
      ...(meta || {}),
      ...(metadata || {}),
    },
  };
}

export default Object.freeze({
  buildId: APP_BUILD_ID,
  shell: APP_SHELL,
  routeMeta: APP_ROUTE_META,
  renderOptions: appRenderOptions,
});