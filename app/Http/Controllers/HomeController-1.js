'use strict';

export default class HomeController {
  async index(req, res) {
    return res.render('home', {
      title: 'RawNode — Primitive Node.js, Engineered Beyond',
      description:
        'Build high-performance HTTP, realtime, database, and multi-protocol applications directly on Node.js primitives.',

      canonicalUrl: process.env.APP_URL || 'https://rawnodejs.com',
      homeUrl: '/',
      docsUrl: process.env.DOCS_URL || '/docs/1.x',
      docsSearchUrl: process.env.DOCS_SEARCH_URL || '/docs/search',
      quickStartUrl: process.env.DOCS_QUICK_START_URL || '/docs/1.x/quick-start',
      apiUrl: process.env.DOCS_API_URL || '/docs/1.x/api',

      githubUrl: process.env.RAWNODE_GITHUB_URL || 'https://github.com/rawnode',
      contributeUrl: process.env.RAWNODE_CONTRIBUTE_URL || 'https://github.com/rawnode',
      releasesUrl: process.env.RAWNODE_RELEASES_URL || 'https://github.com/rawnode/releases',
      communityUrl: process.env.RAWNODE_COMMUNITY_URL || 'https://github.com/rawnode/discussions',

      stableVersion: process.env.RAWNODE_STABLE_VERSION || 'v1.x',
      nextVersion: process.env.RAWNODE_NEXT_VERSION || 'Next',

      docsSkin: process.env.DOCS_SKIN || 'node-emerald',
      homeAssetVersion: process.env.HOME_ASSET_VERSION || '1',
      themeColorDark: '#0c121c',
      themeColorLight: '#f4f7f5',
    });
  }
}
