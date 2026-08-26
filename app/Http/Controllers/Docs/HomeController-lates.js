'use strict';

// app/Http/Controllers/Docs/HomeController.js

import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import {
  createHomeSidebar,
  RAWNODE_PRIMITIVE_MODULES,
} from '#configs/docs/menus/home.js';

function docsVersion() {
  return String(process.env.DOCS_VERSION || '1.x').trim() || '1.x';
}

function docsBase(version) {
  return (
    process.env.DOCS_BASE_PATH ||
    `/docs/${version}`
  ).replace(/\/+$/g, '');
}

/**
 * Official RawNode documentation home controller.
 */
export default class HomeController {
  static properties = ['config'];

  constructor(config = null) {
    this.config = config;
  }

  async index(req, res) {
    const version = docsVersion();
    const base = docsBase(version);

    const sidebar = createHomeSidebar({
      version,
      basePath: base,

      githubUrl:
        process.env.DOCS_GITHUB_URL ||
        'https://github.com/rawnode',

      websiteUrl:
        process.env.DOCS_WEBSITE_URL ||
        'https://rawnodejs.com',

      communityUrl:
        process.env.DOCS_COMMUNITY_URL ||
        'https://github.com/rawnode/discussions',

      // The official home menu is the canonical primitive directory.
      showAllPrimitiveModules: true,
      respectPrimitiveEnvironment: false,
      hiddenPrimitiveModules: [],
      disabledPrimitiveModules: [],
    });

    return res.docs(
      'docs.index',
      {
        docsVersion: version,
        docsBase: base,
        docsBasePath: base,
        docsSearchUrl:
          process.env.DOCS_SEARCH_URL ||
          '/docs/search',
        docsAssetVersion:
          process.env.DOCS_ASSET_VERSION ||
          '7',

        docsCurrentPath: base,
        docsNavTree: sidebar,

        // Expose the canonical catalogue to the Markdown/RNV home page so it
        // can render module cards from the same source as the sidebar.
        primitiveModules: RAWNODE_PRIMITIVE_MODULES,
        primitiveModuleCount: RAWNODE_PRIMITIVE_MODULES.length,

        docsUseSectionNavComponent: false,

        docsSidebar: {
          nav: false,
        },

        docsOverrides: {
          sidebar: {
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
        nextUrl: `${base}/introduction`,
      },
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 3,
        components: true,
      },
    );
  }
}
