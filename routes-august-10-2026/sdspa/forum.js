'use strict';
import Forum from '#app/Sdspa/Pages/Forum.js';
export default function registerForumSdspaRoute(router) {
  router.sdspa('/forum', Forum.view, { name: 'forum', format: Forum.format, layout: Forum.layout, target: Forum.target, layoutTarget: Forum.layoutTarget, assets: Forum.assets, modules: Forum.modules, regions: Forum.regions, props: (req, res) => Forum.resolveData ? Forum.resolveData({ app: req?.app || res?.app || null, request: req, params: req?.params || {}, query: req?.query || {}, signal: req?.signal || null }) : {} });
}
