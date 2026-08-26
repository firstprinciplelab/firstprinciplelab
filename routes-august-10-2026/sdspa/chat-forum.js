'use strict';
// routes/sdspa/chat-forum.js
import ChatForum from '#app/Sdspa/Pages/ChatForum.js';

const page = ChatForum.from(ChatForum);

function createPageContext(req, res, data = null) {
  return {
    app: req?.app || res?.app || null,
    request: req,
    response: res,
    params: req?.params || {},
    query: req?.query || {},
    signal: req?.signal || null,
    data,
  };
}

export default function registerChatForumSdspaRoute(router) {
  if (!router || typeof router.sdspa !== 'function') {
    throw new TypeError('A RawNode Router with sdspa() is required.');
  }

  const route = router.sdspa(
    page.path,
    page.view,
    {
      pageId: page.id,
      format: page.format,
      layout: page.layout,
      target: page.target,
      layoutTarget: page.layoutTarget,
      middleware: page.middleware,
      assets: page.assets,
      modules: page.modules,
      regions: page.regions,
      morph: page.morph,
      preserveScroll: page.preserveScroll,
      titleStrategy: page.titleStrategy,
      cache: page.cache,
      prefetch: page.prefetch,
      hydration: page.hydration,
      transition: page.transition,
      focus: page.focus,
      scroll: page.scroll,
      security: page.security,
      metadata: {
        sdspaPage: page.id,
        sdspaDefinitionVersion: page.version,
        sdspaGeneratorSchema: 2,
      },
      props: async (req, res) => {
        return await page.resolveData(
          createPageContext(req, res),
        );
      },
      title: async (req, res, data) => {
        return await page.resolveTitle(
          createPageContext(req, res, data),
        );
      },
      head: async (req, res, data) => {
        return await page.resolveHead(
          createPageContext(req, res, data),
        );
      },
    },
  );

  route?.name?.(page.id);
  return route;
}
