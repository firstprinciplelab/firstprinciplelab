'use strict';

import {
  DOCS_SHELL,
  docsRenderOptions,
} from '#app/Support/Sdspa/DocsShell.js';

export default class SdspaDocsController {
  async lifecycle(req, res) {
    const currentPath =
      '/docs/1.x/sdspa/lifecycle';

    return await res.docs(
      'docs.sdspa.lifecycle',
      {
        appName:
          'RawNode',

        docsVersion:
          '1.x',

        docsBase:
          '/docs/1.x',

        docsBasePath:
          '/docs/1.x',

        docsCurrentPath:
          currentPath,

        docsCurrentDocKey:
          'sdspa/lifecycle',

        docPath:
          'sdspa/lifecycle',

        currentUrl:
          currentPath,

        docsLayoutVersion:
          DOCS_SHELL.version,

        docsBuildId:
          DOCS_SHELL.buildId,

        docsShellBuild:
          DOCS_SHELL.buildId,
      },
      docsRenderOptions({
        title:
          'RawNode SDSPA Lifecycle',

        /*
         * Loaded before the destination page is reported ready.
         */
        assets: [
          {
            id:
              'docs-sdspa-lifecycle-css',

            type:
              'style',

            url:
              '/assets/css/docs/sdspa/lifecycle.css',

            scope:
              'page',

            required:
              true,

            critical:
              true,

            blocking:
              true,

            preload:
              true,

            timeoutMs:
              10_000,

            unload:
              'when-unused',
          },
        ],

        /*
         * Imported before commit, mounted after #app contains the
         * destination article, and unmounted before leaving it.
         */
        modules: [
          {
            id:
              'docs-sdspa-lifecycle-page',

            specifier:
              '/assets/js/docs/sdspa/lifecycle.js',

            scope:
              'page',

            required:
              true,

            mount:
              'mount',

            unmount:
              'unmount',

            timeoutMs:
              15_000,

            props: {
              highlightPhases:
                true,
            },
          },
        ],

        cache: {
          enabled:
            true,

          ttlMs:
            60_000,

          private:
            false,
        },

        prefetch: {
          enabled:
            true,

          mode:
            'intent',
        },

        metadata: {
          page:
            'docs.sdspa.lifecycle',

          module:
            'sdspa',
        },
      }),
    );
  }
}