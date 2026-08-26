'use strict';
import RawnodeReactiveHomePage from '#app/Sdspa/Pages/RawnodeReactiveHomePage.js';
export default function registerRawnodeReactiveHomePageSdspaRoute(router) {
  router.sdspa('/rawnode-reactive', RawnodeReactiveHomePage.view, { name: 'rawnode-reactive-home-page', format: RawnodeReactiveHomePage.format, layout: RawnodeReactiveHomePage.layout, target: RawnodeReactiveHomePage.target, layoutTarget: RawnodeReactiveHomePage.layoutTarget, assets: RawnodeReactiveHomePage.assets, modules: RawnodeReactiveHomePage.modules, regions: RawnodeReactiveHomePage.regions, props: (req, res) => RawnodeReactiveHomePage.resolveData ? RawnodeReactiveHomePage.resolveData({ app: req?.app || res?.app || null, request: req, params: req?.params || {}, query: req?.query || {}, signal: req?.signal || null }) : {} });
}
