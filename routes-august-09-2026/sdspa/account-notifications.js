'use strict';
import AccountNotifications from '#app/Sdspa/Pages/AccountNotifications.js';
export default function registerAccountNotificationsSdspaRoute(router) {
  router.sdspa('/account-notifications', AccountNotifications.view, { name: 'account-notifications', format: AccountNotifications.format, layout: AccountNotifications.layout, target: AccountNotifications.target, layoutTarget: AccountNotifications.layoutTarget, assets: AccountNotifications.assets, modules: AccountNotifications.modules, regions: AccountNotifications.regions, props: (req, res) => AccountNotifications.resolveData ? AccountNotifications.resolveData({ app: req?.app || res?.app || null, request: req, params: req?.params || {}, query: req?.query || {}, signal: req?.signal || null }) : {} });
}
