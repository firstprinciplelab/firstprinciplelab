'use strict';

const APP_BUILD_ID =
  process.env.APP_BUILD_ID
  || process.env.RAWNODE_BUILD_ID
  || process.env.ASSET_VERSION
  || 'app-development';

const APP_LAYOUT = Object.freeze({
  name: 'layouts.app',
  target: '#app',
  layoutTarget: '#rn-layout',
  version: '1',
  key: 'rawnode.app.vuexy.vertical',
});

export default class DashboardController {
  async index(req, res) {
    return await res.render(
      'dashboard.index',
      {
        title: 'Analytics Dashboard',
        description:
          'RawNode Analytics dashboard rendered inside the persistent Vuexy shell.',
        appName: process.env.APP_NAME || 'RawNode',
        currentYear: new Date().getUTCFullYear(),
        appLayoutVersion: APP_LAYOUT.version,
        appLayoutKey: APP_LAYOUT.key,
        appBuildId: APP_BUILD_ID,
      },
      {
        layout: APP_LAYOUT.name,
        sdspa: true,
        target: APP_LAYOUT.target,
        layoutTarget: APP_LAYOUT.layoutTarget,
        layoutVersion: APP_LAYOUT.version,
        layoutKey: APP_LAYOUT.key,
        buildId: APP_BUILD_ID,
        morph: true,
        preserveScroll: true,
        titleStrategy: 'server',
        meta: Object.freeze({
          page: 'dashboard.analytics',
          assetSource: 'rendered-head',
        }),
      },
    );
  }
}
