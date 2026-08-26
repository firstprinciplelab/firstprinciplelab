'use strict';

// app/Http/Controllers/Docs/HomeController.js

import { dotenv } from '#dotenv';
import { createHomeSidebar } from '#configs/docs/menus/home.js';

dotenv.cascadeConfigSync();

const DOCS_VERSION = '1.x';
const DOCS_BASE_PATH = `/docs/${DOCS_VERSION}`;
const DOCS_LAYOUT = 'layouts/docs';
const DOCS_LAYOUT_VERSION = '1';
const DOCS_LAYOUT_KEY = 'rawnode.docs.vuexy.vertical';

const HOME_SIDEBAR = createHomeSidebar({
  version: DOCS_VERSION,
  basePath: DOCS_BASE_PATH,
  githubUrl: 'https://github.com/rawnode',
  websiteUrl: 'https://rawnodejs.com',
  communityUrl: 'https://github.com/rawnode/discussions',
});

export default class HomeController {
  static properties = ['config'];

  constructor(config) {
    this.config = config;
  }

  async index(req, res) {
    return await res.docs(
      'docs.index',
      {
        docsVersion: DOCS_VERSION,
        docsBase: DOCS_BASE_PATH,
        docsBasePath: DOCS_BASE_PATH,
        docsSearchUrl: '/docs/search',

        /*
         * Give RawNode View an unambiguous registry identity for the
         * documentation root. The resolver replaces docsSection with the
         * resolved framework section object before rendering the layout.
         */
        docsSection: 'framework',
        docPath: 'index',
        docsCurrentDocKey: 'index',
        docsCurrentPath: DOCS_BASE_PATH,

        /*
         * Explicit route-level fallback. The canonical registry also exposes
         * this tree through sections.framework.nav and menus.home.
         */
        docsNavTree: HOME_SIDEBAR,

        docsOverrides: {
          chrome: {
            logo: {
              text: '',
              badge: 'RawNode Framework',
              icon: 'tabler-brand-nodejs',
              tone: 'primary',
              href: DOCS_BASE_PATH,
            },

            sectionSummary: {
              enabled: false,
            },
          },
        },

        previousTitle: null,
        previousUrl: null,
        nextTitle: 'Introduction',
        nextUrl: `${DOCS_BASE_PATH}/introduction`,
      },
      {
        layout: DOCS_LAYOUT,

        sdspa: true,
        target: '#app',
        layoutTarget: '#rn-docs-layout',

        layoutVersion: DOCS_LAYOUT_VERSION,
        layoutKey: DOCS_LAYOUT_KEY,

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
