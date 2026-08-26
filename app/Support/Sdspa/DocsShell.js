'use strict';

/**
 * Canonical identity of:
 *
 * resources/views/layouts/docs.rnv
 */
export const DOCS_BUILD_ID =
  process.env.DOCS_SHELL_BUILD
  || process.env.RAWNODE_BUILD_ID
  || process.env.ASSET_VERSION
  || 'rawnode-docs-development';

export const DOCS_SHELL = Object.freeze({
  layout: 'layouts/docs',

  target: '#app',
  layoutTarget: '#rn-docs-layout',

  version: '1',
  key: 'rawnode.docs.vuexy.vertical',

  buildId: DOCS_BUILD_ID,
});

/**
 * Route metadata propagated before the controller executes.
 */
export const DOCS_ROUTE_META = Object.freeze({
  sdspa: true,
  sdspaVersion: 3,

  sdspaTarget:
    DOCS_SHELL.target,

  sdspaLayoutTarget:
    DOCS_SHELL.layoutTarget,

  sdspaLayout:
    DOCS_SHELL.layout,

  sdspaLayoutVersion:
    DOCS_SHELL.version,

  sdspaLayoutKey:
    DOCS_SHELL.key,

  sdspaBuild:
    DOCS_SHELL.buildId,
});

/**
 * Canonical Response.docs() options.
 *
 * @param {object} [overrides]
 * @returns {object}
 */
export function docsRenderOptions(overrides = {}) {
  const {
    meta,
    metadata,
    focus,
    scroll,
    ...rest
  } = overrides || {};

  return {
    layout:
      DOCS_SHELL.layout,

    sdspa: true,

    target:
      DOCS_SHELL.target,

    layoutTarget:
      DOCS_SHELL.layoutTarget,

    layoutVersion:
      DOCS_SHELL.version,

    layoutKey:
      DOCS_SHELL.key,

    buildId:
      DOCS_SHELL.buildId,

    /*
     * Markdown articles normally benefit from clean replacement.
     * This does not disable SDSPA—it only chooses the DOM commit mode.
     */
    morph: false,

    preserveScroll: true,
    titleStrategy: 'server',

    toc: true,
    tocDepth: 3,
    components: true,

    focus: {
      restore: true,
      target: '#docs-article',
      announce: true,
      ...(focus || {}),
    },

    scroll: {
      restore: true,
      topOnNavigate: true,
      anchor: true,
      ...(scroll || {}),
    },

    ...rest,

    metadata: {
      shell: DOCS_SHELL.key,
      ...(meta || {}),
      ...(metadata || {}),
    },
  };
}

export default Object.freeze({
  buildId: DOCS_BUILD_ID,
  shell: DOCS_SHELL,
  routeMeta: DOCS_ROUTE_META,
  renderOptions: docsRenderOptions,
});