'use strict';
import SimpleAppHomePage from '#app/Sdspa/Pages/SimpleAppHomePage.js';
export default function registerSimpleAppHomePageSdspaRoute(router) {
  router.sdspa('/simple-app', SimpleAppHomePage.view, { name: 'simple-app-home-page', format: SimpleAppHomePage.format, layout: SimpleAppHomePage.layout, target: SimpleAppHomePage.target, layoutTarget: SimpleAppHomePage.layoutTarget, assets: SimpleAppHomePage.assets, modules: SimpleAppHomePage.modules, regions: SimpleAppHomePage.regions, props: (req, res) => SimpleAppHomePage.resolveData ? SimpleAppHomePage.resolveData({ app: req?.app || res?.app || null, request: req, params: req?.params || {}, query: req?.query || {}, signal: req?.signal || null }) : {} });
}
