'use strict';

// app/Http/Controllers/Docs/HomeController.js

import { dotenv } from '#dotenv';
dotenv.cascadeConfigSync();


import { createHomeSidebar } from '#configs/docs/menus/home.js';

const HOME_SIDEBAR = createHomeSidebar({
  version: '1.x',
  basePath: '/docs/1.x',
  githubUrl: 'https://github.com/rawnode',
  websiteUrl: 'https://rawnodejs.com',
  communityUrl: 'https://github.com/rawnode/discussions',
});


/**
 * HTTP Controller scaffold.
 *
 * Router example:
 *   import HomeController from "#controllers/Docs/HomeController.js"
 *   router.get('/your-path', [HomeController, 'index']);
 */
export default class HomeController {

  static properties = ['config'];
  constructor(config) {
    this.config = config;
  }



  async index(req, res, next) {
    return res.docs(
    'docs.index',
    {
      docsVersion: '1.x',
      docsBase: '/docs/1.x',
      docsSearchUrl: '/docs/search',
      docsCurrentPath: '/',
      docsNavTree: HOME_SIDEBAR,

      docsOverrides: {
        sidebar: {
          // Force this route to render the explicit tree above instead of a
          // section-specific navigation component from config/docs.js.
          nav: false,
        },

        chrome: {
          logo: {
            text: '',
            badge: 'RawNode Framework',
            icon: 'tabler-brand-nodejs',
            tone: 'primary',
            href: '/',
          },

          sectionSummary: {
            enabled: false,
          },
        },
      },

      previousTitle: null,
      previousUrl: null,
      nextTitle: 'Introduction',
      nextUrl: '/docs/1.x/introduction',
    },
        {
      layout: 'layouts/docs',

      sdspa: true,
      target: '#app',
      layoutTarget: '#rn-docs-layout',

      layoutVersion: '1',
      layoutKey: 'rawnode.docs.vuexy.vertical',

      toc: true,
      tocDepth: 3,

      morph: false,
      preserveScroll: true,
      titleStrategy: 'server',

      components: true,
    },
  );
  }

}
