'use strict';

export default class HomeController {
  async index(req, res) {
    return res.render('home', {
      title: 'RawNode — Node.js Extended',
      description:
        'RawNode is a sovereign, zero-dependency, dual-nature application ' +
        'platform built directly from Node.js primitives, with independent ' +
        'server and browser MVC runtimes.',

      canonicalUrl: process.env.APP_URL || 'https://rawnodejs.com',
      homeUrl: '/',
      docsUrl: process.env.DOCS_URL || '/docs/1.x',
      docsSearchUrl: process.env.DOCS_SEARCH_URL || '/docs/search',
      quickStartUrl:
        process.env.DOCS_QUICK_START_URL || '/docs/1.x/quick-start',
      apiUrl: process.env.DOCS_API_URL || '/docs/1.x/api',

      foundationUrl: '/docs/1.x/foundation',
      httpUrl: '/docs/1.x/http',
      rawmongoUrl: '/docs/1.x/rawmongo',
      securityUrl: '/docs/1.x/security',
      realtimeUrl: '/docs/1.x/realtime',
      reactiveUrl: '/docs/1.x/reactive',
      viewUrl: '/docs/1.x/view',
      isomorphismUrl: '/docs/1.x/architecture/isomorphism',
      servicesUrl: '/docs/1.x/services',
      philosophyUrl: '/docs/1.x/core-philosophy',

      githubUrl:
        process.env.RAWNODE_GITHUB_URL || 'https://github.com/rawnode',
      contributeUrl:
        process.env.RAWNODE_CONTRIBUTE_URL || 'https://github.com/rawnode',
      releasesUrl:
        process.env.RAWNODE_RELEASES_URL ||
        'https://github.com/rawnode/releases',
      communityUrl:
        process.env.RAWNODE_COMMUNITY_URL ||
        'https://github.com/rawnode/discussions',

      stableVersion: process.env.RAWNODE_STABLE_VERSION || 'v1.x',
      nextVersion: process.env.RAWNODE_NEXT_VERSION || 'Next',

      docsSkin: process.env.DOCS_SKIN || 'node-emerald',
      homeAssetVersion: process.env.HOME_ASSET_VERSION || '2',
      themeColorDark: '#0c121c',
      themeColorLight: '#f4f7f5',
    });
  }
}
