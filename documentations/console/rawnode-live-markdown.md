
Improve this prompt for the best possible outcome for our live module (rawnode-live) pushing it boundaries and taking it to a whole new level by making it production ready and enterprize grade, marking it a very powerful too to handle/use/parse markdown views (.mk) in addition to the already rawnode-view (.rnv)  it has: You the way the way our view and http routes (Response) has markdown and such as it is used in this controller method:   
```js
'use strict';


// app/Http/Controllers/Docs/RawMongo/RawMongoController.js

import {
  RAWMONGO_SUBMODULES,
  rawMongoSubmodule,
} from '#configs/docs/menus/rawmongo/catalog.js';

import {
  createRawMongoSidebar,
} from '#configs/docs/menus/rawmongo/index.js';

function clean(value) {
  return String(value ?? '').trim();
}

function docsVersion() {
  return clean(process.env.DOCS_VERSION || '1.x') || '1.x';
}

function docsRoot(version = docsVersion()) {
  return clean(process.env.DOCS_BASE_PATH || `/docs/${version}`) || `/docs/${version}`;
}

function rawMongoBase(version = docsVersion()) {
  return `${docsRoot(version).replace(/\/+$/g, '')}/rawmongo`;
}

function requestPath(req, fallback) {
  const source = clean(req?.path || req?.pathname || req?.url || fallback);
  const pathname = source.split('?')[0] || fallback || '/';
  return pathname.replace(/\/{2,}/g, '/');
}

function completeRawMongoSidebar(version = docsVersion()) {
  const root = docsRoot(version);
  const base = rawMongoBase(version);

  return createRawMongoSidebar({
    version,
    docsRoot: root,
    basePath: base,

    // The RawMongo landing page is the canonical primitive catalogue. It must
    // show every module even when publication flags exist for other contexts.
    showAll: true,
    respectEnvironment: false,
    hiddenModules: [],
    disabledModules: [],
  });
}

export default class RawMongoController {
  index(req, res) {
    const version = docsVersion();
    const root = docsRoot(version);
    const base = rawMongoBase(version);
    const sidebar = completeRawMongoSidebar(version);

    return res.docs(
      'docs.rawmongo.index',
      {
        docsVersion: version,
        docsBase: root,
        docsBasePath: root,

        docsNode: 'framework.rawmongo',
        docsContext: 'framework.rawmongo',
        docsSection: 'rawmongo',
        docPath: 'rawmongo',
        docsCurrentPath: requestPath(req, base),

        // Explicit root catalogue. The layout must render this exact tree,
        // rather than a stale section-specific sidebar component.
        docsNavTree: sidebar,
        docsUseSectionNavComponent: false,
        docsSidebar: {
          nav: false,
        },
        docsOverrides: {
          sidebar: {
            nav: false,
          },
        },

        rawMongoSubmodules: RAWMONGO_SUBMODULES,
        rawMongoSidebarNodeCount: sidebar.length,
        rawMongoSubmoduleCount: RAWMONGO_SUBMODULES.length,
      },
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 3,
        morph: false,
        pageModules: ['docs'],
        sdspaRegions: ['#layout-menu'],
        components: true,
      },
    );
  }

  submodule(req, res) {
    const slug = clean(req?.params?.module).toLowerCase();
    const submodule = rawMongoSubmodule(slug);

    if (!submodule) {
      return res.status(404).render('errors.404', {
        message: 'RawMongo documentation module not found.',
      });
    }

    const version = docsVersion();
    const root = docsRoot(version);
    const base = rawMongoBase(version);

    return res.docs(
      `docs.rawmongo.${submodule.slug}.index`,
      {
        docsVersion: version,
        docsBase: root,
        docsBasePath: root,
        docsNode: `framework.rawmongo.${submodule.slug}`,
        docsContext: `framework.rawmongo.${submodule.slug}`,
        docsSection: `rawmongo-${submodule.slug}`,
        docPath: `rawmongo/${submodule.slug}`,
        docsCurrentPath: requestPath(req, `${base}/${submodule.slug}`),
        rawMongoSubmodule: submodule,
      },
      {
        layout: 'layouts/docs',
        toc: true,
        tocDepth: 3,
        morph: false,
        pageModules: ['docs'],
        sdspaRegions: ['#layout-menu'],
        components: true,
      },
    );
  }
}

```

 the res.docs, etc. Is it possible to for our live module (rawnode-live) to also use markdown files (.md) in addition to the rawnode-view (.rnv) file? Can you push our live (rawnode-live) to also handle markdown making it production and enterprize? That would be a tremendous help to our system. 