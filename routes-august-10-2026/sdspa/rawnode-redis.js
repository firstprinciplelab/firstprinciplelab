'use strict';
import RawnodeRedis from '#app/Sdspa/Pages/RawnodeRedis.js';
export default function registerRawnodeRedisSdspaRoute(router) {
  router.sdspa('/rawnode-redis', RawnodeRedis.view, { name: 'rawnode-redis', format: RawnodeRedis.format, layout: RawnodeRedis.layout, target: RawnodeRedis.target, layoutTarget: RawnodeRedis.layoutTarget, assets: RawnodeRedis.assets, modules: RawnodeRedis.modules, regions: RawnodeRedis.regions, props: (req, res) => RawnodeRedis.resolveData ? RawnodeRedis.resolveData({ app: req?.app || res?.app || null, request: req, params: req?.params || {}, query: req?.query || {}, signal: req?.signal || null }) : {} });
}
