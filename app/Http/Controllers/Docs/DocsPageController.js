
'use strict';

import {
  DOCS_SHELL,
  docsRenderOptions,
} from '#app/Support/Sdspa/DocsShell.js';

const PAGES = new Map([
  [
    'installation',
    Object.freeze({
      view: 'docs.installation',
      docPath: 'installation',
      title: 'Installation',

      nextTitle: 'Configuration',
      nextUrl: '/docs/1.x/configuration',
    }),
  ],

  [
    'configuration',
    Object.freeze({
      view: 'docs.configuration',
      docPath: 'configuration',
      title: 'Configuration',

      previousTitle: 'Installation',
      previousUrl: '/docs/1.x/installation',
    }),
  ],

  [
    'deployment',
    Object.freeze({
      view: 'docs.deployment',
      docPath: 'deployment',
      title: 'Production Deployment',
    }),
  ],
]);

export default class DocsPageController {
  async show(req, res) {
    const slug = String(req.params?.slug || '').trim();
    const page = PAGES.get(slug);

    if (!page) {
      return await res
        .status(404)
        .docs(
          'docs.errors.not-found',
          {
            title: 'Documentation Page Not Found',

            docsVersion: '1.x',
            docsBase: '/docs/1.x',
            docsBasePath: '/docs/1.x',

            docsCurrentPath: `/docs/1.x/${slug}`,
            docsCurrentDocKey: 'errors/not-found',
            docPath: 'errors/not-found',

            docsLayoutVersion: DOCS_SHELL.version,
            docsBuildId: DOCS_SHELL.buildId,
            docsShellBuild: DOCS_SHELL.buildId,
          },
          docsRenderOptions({
            title: 'Documentation Page Not Found',
            status: 404,

            cache: {
              enabled: false,
            },
          }),
        );
    }

    const currentPath = `/docs/1.x/${slug}`;

    return await res.docs(
      page.view,
      {
        appName: 'RawNode',

        docsVersion: '1.x',
        docsBase: '/docs/1.x',
        docsBasePath: '/docs/1.x',

        docsCurrentPath: currentPath,
        docsCurrentDocKey: page.docPath,
        docPath: page.docPath,
        currentUrl: currentPath,

        docsLayoutVersion: DOCS_SHELL.version,
        docsBuildId: DOCS_SHELL.buildId,
        docsShellBuild: DOCS_SHELL.buildId,

        previousTitle: page.previousTitle || null,
        previousUrl: page.previousUrl || null,

        nextTitle: page.nextTitle || null,
        nextUrl: page.nextUrl || null,
      },
      docsRenderOptions({
        title: page.title,

        metadata: {
          page: `docs.${page.docPath}`,
        },
      }),
    );
  }
}

