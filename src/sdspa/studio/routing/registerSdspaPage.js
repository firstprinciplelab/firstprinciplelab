'use strict';

// src/sdspa/studio/routing/registerSdspaPage.js
import { SdspaPageDefinition } from '../contracts/SdspaPageDefinition.js';

export const SDSPA_PAGE_ROUTE_REGISTRAR_SCHEMA = 2;

function normalizePage(value) {
  if (value instanceof SdspaPageDefinition) return value;

  if (
    typeof value === 'function'
    && typeof value.from === 'function'
  ) {
    return value.from(value);
  }

  return SdspaPageDefinition.from(value);
}

function createPageContext(req, res, data = null) {
  return {
    app:
      req?.app
      || res?.app
      || null,

    request:
      req,

    response:
      res,

    params:
      req?.params
      || {},

    query:
      req?.query
      || {},

    signal:
      req?.signal
      || req?.context?.signal
      || null,

    route:
      req?.route
      || req?.context?.route
      || null,

    routeName:
      req?.routeName
      || req?.context?.routeName
      || null,

    user:
      req?.user
      || null,

    tenant:
      req?.tenant
      || req?.context?.tenant
      || null,

    session:
      req?.session
      || null,

    data,
  };
}

function mergeMetadata(page, supplied) {
  return {
    ...(page.metadata || {}),

    sdspaPage:
      page.id,

    sdspaDefinitionVersion:
      page.version,

    sdspaDefinitionFingerprint:
      page.fingerprint,

    sdspaRouteRegistrarSchema:
      SDSPA_PAGE_ROUTE_REGISTRAR_SCHEMA,

    ...(supplied || {}),
  };
}

/**
 * Register one application-owned SDSPA page definition on the canonical
 * RawNode Router.
 *
 * Generated route files deliberately call this helper instead of copying the
 * full descriptor-to-route adapter into every application route file.
 *
 * @param {object} router RawNode Router or route registrar exposing sdspa().
 * @param {Function|SdspaPageDefinition|object} definition Page definition.
 * @param {object} [overrides] Optional route-specific overrides.
 * @returns {*} RawNode route registration result.
 */
export function registerSdspaPage(
  router,
  definition,
  overrides = {},
) {
  if (!router || typeof router.sdspa !== 'function') {
    throw new TypeError(
      'registerSdspaPage(router, definition) requires a RawNode Router with sdspa().',
    );
  }

  const page = normalizePage(definition);

  if (!page?.id || !page?.path || !page?.view) {
    throw new TypeError(
      'registerSdspaPage() requires a valid SDSPA page definition with id, path, and view.',
    );
  }

  const {
    path = page.path,
    view = page.view,
    name = page.id,
    metadata = null,
    props = null,
    title = null,
    head = null,
    ...routeOverrides
  } = overrides || {};

  const options = {
    pageId:
      page.id,

    name,

    format:
      page.format,

    layout:
      page.layout,

    target:
      page.target,

    layoutTarget:
      page.layoutTarget,

    middleware:
      page.middleware,

    assets:
      page.assets,

    modules:
      page.modules,

    regions:
      page.regions,

    morph:
      page.morph,

    preserveScroll:
      page.preserveScroll,

    titleStrategy:
      page.titleStrategy,

    cache:
      page.cache,

    prefetch:
      page.prefetch,

    hydration:
      page.hydration,

    transition:
      page.transition,

    focus:
      page.focus,

    scroll:
      page.scroll,

    security:
      page.security,

    shellMode:
      page.shellMode,

    metadata:
      mergeMetadata(
        page,
        metadata,
      ),

    props:
      typeof props === 'function'
        ? props
        : async (req, res) => (
            await page.resolveData(
              createPageContext(
                req,
                res,
              ),
            )
          ),

    title:
      typeof title === 'function'
        ? title
        : async (req, res, data) => (
            title
            ?? await page.resolveTitle(
              createPageContext(
                req,
                res,
                data,
              ),
            )
          ),

    head:
      typeof head === 'function'
        ? head
        : async (req, res, data) => (
            head
            ?? await page.resolveHead(
              createPageContext(
                req,
                res,
                data,
              ),
            )
          ),

    ...routeOverrides,
  };

  const route = router.sdspa(
    String(path),
    String(view),
    options,
  );

  route?.name?.(
    String(name),
  );

  return route;
}

export default registerSdspaPage;
