'use strict';
// app/Http/Controllers/Docs/RawMongoDocsController.js
import {
  DOCS_SHELL,
  docsRenderOptions,
} from '#app/Support/Sdspa/DocsShell.js';

function requestPath(req) {
  try {
    return new URL(
      String(req?.url || '/docs/1.x/rawmongo'),
      'http://rawnode.local',
    ).pathname;
  } catch {
    return '/docs/1.x/rawmongo';
  }
}

function sharedData(req, page = {}) {
  const currentPath = requestPath(req);

  return {
    appName:
      process.env.APP_NAME
      || 'RawNode',

    docsVersion:
      '1.x',

    docsBase:
      '/docs/1.x',

    docsBasePath:
      '/docs/1.x',

    docsCurrentPath:
      currentPath,

    docsCurrentDocKey:
      page.docPath,

    docPath:
      page.docPath,

    currentUrl:
      currentPath,

    docsLayoutVersion:
      DOCS_SHELL.version,

    docsBuildId:
      DOCS_SHELL.buildId,

    docsShellBuild:
      DOCS_SHELL.buildId,

    previousTitle:
      page.previousTitle || null,

    previousUrl:
      page.previousUrl || null,

    nextTitle:
      page.nextTitle || null,

    nextUrl:
      page.nextUrl || null,
  };
}

export default class RawMongoDocsController {
  async model(req, res) {
    return await res.docs(
      'docs.rawmongo.model.index',
      sharedData(req, {
        docPath:
          'rawmongo/model',

        previousTitle:
          'RawMongo Overview',

        previousUrl:
          '/docs/1.x/rawmongo',

        nextTitle:
          'RawMongo Collection',

        nextUrl:
          '/docs/1.x/rawmongo/collection',
      }),
      docsRenderOptions({
        title:
          'RawMongo Model',

        tocDepth: 4,

        metadata: {
          page:
            'docs.rawmongo.model',

          module:
            'rawmongo',

          section:
            'model',
        },
      }),
    );
  }

  async collection(req, res) {
    return await res.docs(
      'docs.rawmongo.collection.index',
      sharedData(req, {
        docPath:
          'rawmongo/collection',

        previousTitle:
          'RawMongo Model',

        previousUrl:
          '/docs/1.x/rawmongo/model',

        nextTitle:
          'Query Builder',

        nextUrl:
          '/docs/1.x/rawmongo/query-builder',
      }),
      docsRenderOptions({
        title:
          'RawMongo Collection',

        metadata: {
          page:
            'docs.rawmongo.collection',

          module:
            'rawmongo',

          section:
            'collection',
        },
      }),
    );
  }
}