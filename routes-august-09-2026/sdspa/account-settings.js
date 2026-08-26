'use strict';

// routes/sdspa/account-settings.js

import AccountSettings
  from '#app/Sdspa/Pages/AccountSettings.js';

/*
 * Studio definitions are classes.
 * The HTTP runtime consumes their normalized instances.
 */
const page =
  AccountSettings.from(
    AccountSettings,
  );

function pageContext(
  req,
  res,
  data = null,
) {
  return {
    app:
      req?.app
      || res?.app
      || null,

    request: req,
    response: res,

    params:
      req?.params
      || {},

    query:
      req?.query
      || {},

    signal:
      req?.signal
      || null,

    data,
  };
}

export default function registerAccountSettingsSdspaRoute(
  router,
) {
  return router.sdspa(
    page.path,
    page.view,
    {
      pageId: page.id,
      name: page.id,

      format: page.format,

      layout: page.layout,
      target: page.target,
      layoutTarget: page.layoutTarget,

      assets: page.assets,
      modules: page.modules,
      regions: page.regions,

      morph: page.morph,
      preserveScroll:
        page.preserveScroll,

      titleStrategy:
        page.titleStrategy,

      cache: page.cache,
      prefetch: page.prefetch,
      hydration: page.hydration,
      transition: page.transition,
      focus: page.focus,
      scroll: page.scroll,

      security: page.security,

      metadata: {
        sdspaPage: page.id,

        sdspaDefinitionVersion:
          page.version,
      },

      props: async (
        req,
        res,
      ) => {
        return await page.resolveData(
          pageContext(
            req,
            res,
          ),
        );
      },

      title: async (
        req,
        res,
        data,
      ) => {
        return await page.resolveTitle(
          pageContext(
            req,
            res,
            data,
          ),
        );
      },

      head: async (
        req,
        res,
        data,
      ) => {
        return await page.resolveHead(
          pageContext(
            req,
            res,
            data,
          ),
        );
      },
    },
  );
}