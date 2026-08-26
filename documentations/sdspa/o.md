## Yes—with one important qualification

The current Studio command can generate the **page class, docs/Markdown view, browser module, module definition, route registrar, story, and test** for `DocumentationPage`.

Use:

```bash
node raw make:sdspa-page DocumentationPage \
  --path="/docs/:slug" \
  --layout="layouts.sdspa.documentation" \
  --format=docs \
  --story \
  --test \
  --dry-run \
  --diff
```

After reviewing the dry-run, apply it:

```bash
node raw make:sdspa-page DocumentationPage \
  --path="/docs/:slug" \
  --layout="layouts.sdspa.documentation" \
  --format=docs \
  --story \
  --test
```

You may replace:

```bash
--format=docs
```

with:

```bash
--docs
```

The command officially supports `--path`, `--layout`, `--format`, `--markdown`, `--docs`, `--story`, `--test`, `--all`, `--dry-run`, `--diff`, and `--force`. The `--docs` option resolves to the first-class `docs` view format.  

For RawNode’s official documentation, `docs` is more appropriate than generic `markdown`: the SDSPA View adapter treats `docs` as a documentation-oriented format backed by RawNode View’s `compileMarkdown()` or `renderDocs()` capability. 

---

# What the command creates

For `DocumentationPage`, the current generator creates:

```text
app/Sdspa/Pages/DocumentationPage.js

resources/views/sdspa/pages/documentation-page.md

app/Sdspa/Modules/DocumentationPageModule.js

resources/assets/js/sdspa/app/modules/documentation-page.js

routes/sdspa/documentation-page.js

resources/sdspa/stories/pages/documentation-page/default.js

tests/Sdspa/Pages/DocumentationPage.test.js
```

The page generator always creates the page, view, module definition, browser module, and route. The story and test are added because of `--story` and `--test`. 

It does **not** create these existing shared definitions:

```text
app/Sdspa/Layouts/DocumentationLayout.js
app/Sdspa/Regions/DocumentationSidebarRegion.js
```

Those are reused by the generated page.

---

# The command generates the skeleton, not your exact final class

The current command does not expose flags for all of these:

```text
custom page ID
custom view name
custom variables
custom data provider
custom title resolver
regions
empty modules array
morph=false
custom cache object
custom security object
```

For example, `DocumentationPage` is initially inferred as:

```text
ID:       documentation-page
View:     sdspa.pages.documentation-page
Module:   documentation-page
Region:   none
Morph:    true
```

Your desired definition needs:

```text
ID:       documentation.show
View:     your selected documentation view
Module:   none
Region:   documentation-sidebar
Morph:    false
```

Therefore, the exact workflow is:

```text
1. Generate the complete page scaffold.
2. Replace the generated page definition.
3. Remove the generated bare module declaration.
4. Correct or replace the generated route registrar.
5. Register the route before broader dynamic/fallback routes.
6. Validate the complete Studio graph.
```

---

# 1. Replace the generated page definition

Your current uploaded application already uses `layouts.sdspa.documentation` as the canonical documentation layout, not `layouts.sdspa.docs`. Its persistent target is `#rn-layout`, and its page outlet is `#app`. 

The following definition uses those current canonical values.

**File**: `app/Sdspa/Pages/DocumentationPage.js`

**Anchor**: Locate this exact block:

```js
'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';

export default class DocumentationPage extends SdspaPageDefinition {
  static id = 'documentation-page';
  static version = '1.0.0';
  static path = '/docs/:slug';
  static methods = ['GET'];
  static view = 'sdspa.pages.documentation-page';
  static format = 'docs';
  static layout = 'layouts.sdspa.documentation';
  static target = '#app';
  static layoutTarget = '#rn-layout';
  static middleware = ['web'];
  static assets = [];
  static modules = ['documentation-page'];
  static regions = [];
  static morph = true;
  static preserveScroll = true;
  static titleStrategy = 'server';
  static cache = { enabled: true, private: false, ttlMs: 30000 };
  static prefetch = { enabled: true, mode: 'intent' };
  static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ['#', '/assets/js/'] };
  static variables = {
    title: { type: 'string', required: false, maxBytes: 256, default: 'DocumentationPage' },
    content: { type: 'string', required: false, maxBytes: 1048576, default: '' },
  };

  static async data({ app, request, params, signal }) {
    signal?.throwIfAborted?.();
    return { title: 'DocumentationPage', content: '', params, requestId: request?.id || null };
  }

  static title({ data }) { return data?.title || 'DocumentationPage'; }
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

// app/Sdspa/Pages/DocumentationPage.js

import {
  SdspaPageDefinition,
} from '#sdspa/studio/index.js';

export default class DocumentationPage
  extends SdspaPageDefinition {

  static id =
    'documentation.show';

  static version =
    '1.0.0';

  static path =
    '/docs/:slug';

  static methods = [
    'GET',
  ];

  /*
   * This maps to:
   *
   * resources/views/sdspa/pages/documentation-page.md
   */
  static view =
    'sdspa.pages.documentation-page';

  /*
   * Use RawNode View's documentation-oriented Markdown pipeline.
   */
  static format =
    'docs';

  static layout =
    'layouts.sdspa.documentation';

  static target =
    '#app';

  static layoutTarget =
    '#rn-layout';

  static middleware = [
    'web',
  ];

  static assets = [];

  /*
   * No page-specific browser module is required for this page.
   */
  static modules = [];

  /*
   * Logical Studio region ID.
   *
   * DocumentationSidebarRegion maps this to #layout-menu.
   */
  static regions = [
    'documentation-sidebar',
  ];

  /*
   * Documentation articles should be cleanly replaced and then enhanced.
   */
  static morph =
    false;

  static preserveScroll =
    true;

  static titleStrategy =
    'server';

  static cache = {
    enabled: true,
    private: false,
    ttlMs: 30_000,
  };

  static prefetch = {
    enabled: true,
    mode: 'intent',
  };

  static security = {
    sameOrigin: true,
    allowInlineScripts: false,

    allowedModulePrefixes: [
      '#',
      '/assets/js/',
    ],
  };

  static variables = {
    title: {
      type: 'string',
      required: false,
      maxBytes: 256,
      default: 'Documentation',
    },

    content: {
      type: 'string',
      required: false,
      maxBytes: 1_048_576,
      default: '',
    },

    document: {
      type: 'object',
      required: false,
      maxBytes: 1_048_576,
      default: {},
    },
  };

  static async data({
    params,
    request,
    signal,
  }) {
    signal?.throwIfAborted?.();

    return {
      title:
        'Documentation',

      content:
        '',

      document:
        {},

      params,

      requestId:
        request?.id
        || null,
    };
  }

  static title({
    data,
  }) {
    return (
      data?.document?.title
      || data?.title
      || 'Documentation'
    );
  }
}
```

The normalized `SdspaPageDefinition` supplies inherited defaults for hydration, transition, focus, scroll, security, title strategy, and other lifecycle fields. It exposes instance methods such as `resolveData()`, `resolveTitle()`, and `resolveHead()` through `DocumentationPage.from(DocumentationPage)`. 

## Using your exact `sdspa.pages.example` view

Your requested class used:

```js
static view =
  'sdspa.pages.example';
```

That is valid only when this file exists:

```text
resources/views/sdspa/pages/example.md
```

To use that exact name:

**File**: `app/Sdspa/Pages/DocumentationPage.js`

**Anchor**: Locate this exact block:

```js
static view =
  'sdspa.pages.documentation-page';
```

**Action**: Replace it with:

**Payload**:

```js
static view =
  'sdspa.pages.example';
```

Then rename or create the corresponding Markdown source:

```text
resources/views/sdspa/pages/example.md
```

Keeping `sdspa.pages.documentation-page` requires no rename because it matches the file generated by the command.

---

# 2. Remove the generated bare module from the Markdown source

For `--format=docs`, the current generator produces front matter resembling:

```yaml
---
title: DocumentationPage
format: docs
modules: [documentation-page]
---
```

That `documentation-page` entry is a bare module identifier. Because your final class intentionally declares:

```js
static modules = [];
```

the Markdown source must not reintroduce it. The current Markdown template does generate that module front-matter field. 

**File**: `resources/views/sdspa/pages/documentation-page.md`

**Anchor**: Locate this exact block:

```md
---
title: DocumentationPage
format: docs
modules: [documentation-page]
---
```

**Action**: Replace it with:

**Payload**:

```md
---
title: Documentation
format: docs
---
```

You can then author the page:

**File**: `resources/views/sdspa/pages/documentation-page.md`

**Anchor**: Locate this exact block:

```md
# DocumentationPage

This page is rendered by RawNode View and navigated by RawNode SDSPA.
```

**Action**: Replace it with:

**Payload**:

```md
# {{ document.title || title || 'Documentation' }}

{{{ document.content || content || '' }}}
```

For a page whose article source is resolved dynamically by slug, `data()` would normally load or resolve the requested document and return it in `document`.

---

# 3. Correct the generated route registrar

The current generated route template attempts to call:

```js
DocumentationPage.resolveData(...)
```

directly on the class. However, `resolveData()`, `resolveTitle()`, and `resolveHead()` are methods of the normalized page-definition instance produced by:

```js
DocumentationPage.from(
  DocumentationPage,
);
```

The current source confirms both the generated static call and the actual instance-based definition API.  

**File**: `routes/sdspa/documentation-page.js`

**Anchor**: Locate this exact block:

```js
'use strict';
import DocumentationPage from '#app/Sdspa/Pages/DocumentationPage.js';
export default function registerDocumentationPageSdspaRoute(router) {
  router.sdspa('/docs/:slug', DocumentationPage.view, { name: 'documentation-page', format: DocumentationPage.format, layout: DocumentationPage.layout, target: DocumentationPage.target, layoutTarget: DocumentationPage.layoutTarget, assets: DocumentationPage.assets, modules: DocumentationPage.modules, regions: DocumentationPage.regions, props: (req, res) => DocumentationPage.resolveData ? DocumentationPage.resolveData({ app: req?.app || res?.app || null, request: req, params: req?.params || {}, query: req?.query || {}, signal: req?.signal || null }) : {} });
}
```

**Action**: Replace it with:

**Payload**:

```js
'use strict';

// routes/sdspa/documentation-page.js

import DocumentationPage
  from '#app/Sdspa/Pages/DocumentationPage.js';

const page =
  DocumentationPage.from(
    DocumentationPage,
  );

function pageContext(
  req,
  res,
  data = null,
) {
  return {
    app:
      req?.app
      || res?.app
      || null,

    request:
      req,

    response:
      res,

    params:
      req?.params
      || {},

    query:
      req?.query
      || {},

    signal:
      req?.signal
      || null,

    data,
  };
}

export default function registerDocumentationPageSdspaRoute(
  router,
) {
  const route =
    router.sdspa(
      page.path,
      page.view,
      {
        pageId:
          page.id,

        name:
          page.id,

        format:
          page.format,

        layout:
          page.layout,

        target:
          page.target,

        layoutTarget:
          page.layoutTarget,

        middleware:
          page.middleware,

        assets:
          page.assets,

        modules:
          page.modules,

        regions:
          page.regions,

        morph:
          page.morph,

        preserveScroll:
          page.preserveScroll,

        titleStrategy:
          page.titleStrategy,

        cache:
          page.cache,

        prefetch:
          page.prefetch,

        hydration:
          page.hydration,

        transition:
          page.transition,

        focus:
          page.focus,

        scroll:
          page.scroll,

        security:
          page.security,

        metadata: {
          sdspaPage:
            page.id,

          sdspaDefinitionVersion:
            page.version,
        },

        props: async (
          req,
          res,
        ) => {
          return await page.resolveData(
            pageContext(
              req,
              res,
            ),
          );
        },

        title: async (
          req,
          res,
          data,
        ) => {
          return await page.resolveTitle(
            pageContext(
              req,
              res,
              data,
            ),
          );
        },

        head: async (
          req,
          res,
          data,
        ) => {
          return await page.resolveHead(
            pageContext(
              req,
              res,
              data,
            ),
          );
        },
      },
    );

  route?.name?.(
    page.id,
  );

  return route;
}
```

---

# 4. Register the generated route

There are two valid arrangements.

## Arrangement A: use the dedicated generated registrar

Register it before the wildcard fallback and after more-specific documentation routes such as `/docs/search`.

**File**: `routes/web.js`

**Anchor**: Locate this exact block:

```js
import { Router } from '#Router';
```

**Action**: Insert after it:

**Payload**:

```js
import registerDocumentationPageSdspaRoute
  from './sdspa/documentation-page.js';
```

**File**: `routes/web.js`

**Anchor**: Locate this exact block:

```js
/* -------------------------------------------------------------------------- */
/* Fallback                                                                   */
/* -------------------------------------------------------------------------- */
```

**Action**: Insert before it:

**Payload**:

```js
registerDocumentationPageSdspaRoute(
  Router,
);
```

## Arrangement B: use the existing documentation registrar

Your current documentation registrar already defines:

```js
router.get(
  '/docs/:slug',
  DocumentationPage,
  {
    sdspa: true,
    name: 'documentation.show',
  },
);
```

and correctly registers `/docs/search` before `/docs/:slug`. 

When that registrar remains authoritative, **do not also register** `routes/sdspa/documentation-page.js`, because that would create two handlers for the same path.

Use one of these:

```text
routes/sdspa/documentation.js
```

or:

```text
routes/sdspa/documentation-page.js
```

not both for `/docs/:slug`.

---

# 5. Relate it to `DocumentationApplication`

Your current application definition already lists:

```js
static pages = [
  'documentation.index',
  'documentation.show',
  'documentation.search',
];
```

Therefore, changing the generated page ID to:

```js
static id =
  'documentation.show';
```

makes it match the existing application graph immediately. The same application also owns the `documentation` layout and `documentation-sidebar` region. 

No application-definition edit is required when that current class remains unchanged.

---

# 6. What to do with the generated module files

Because the page now declares:

```js
static modules = [];
```

these generated files are unused:

```text
app/Sdspa/Modules/DocumentationPageModule.js
resources/assets/js/sdspa/app/modules/documentation-page.js
```

They may be deleted, or left in place as unreferenced Studio artifacts.

Deleting them is cleaner when the page has no client-specific lifecycle behavior.

When the page later needs browser behavior, retain them and import the concrete definition rather than using a bare string:

```js
import DocumentationPageModule
  from '#app/Sdspa/Modules/DocumentationPageModule.js';

static modules = [
  DocumentationPageModule,
];
```

Its `specifier` must be a valid browser-importable URL such as:

```js
static specifier =
  '/assets/js/sdspa/app/modules/documentation-page.js';
```

or an import-map specifier that is genuinely defined.

---

# 7. Validate the result

Check syntax:

```bash
node --check \
  app/Sdspa/Pages/DocumentationPage.js

node --check \
  routes/sdspa/documentation-page.js
```

Inspect the discovered page:

```bash
node raw sdspa:pages \
  --refresh
```

Validate all definitions and references:

```bash
node raw sdspa:validate \
  --all \
  --strict \
  --refresh
```

Run the Studio doctor:

```bash
node raw sdspa:studio:doctor \
  --refresh
```

Clear compiled View state after renaming a view:

```bash
node raw view:clear
```

Then start RawNode:

```bash
node raw serve
```

Test:

```text
http://localhost:3000/docs/getting-started
```

The route parameter should be available as:

```js
params.slug
```

inside `DocumentationPage.data()`.

# Exact answer

Yes, the canonical command is:

```bash
node raw make:sdspa-page DocumentationPage \
  --path="/docs/:slug" \
  --layout="layouts.sdspa.documentation" \
  --format=docs \
  --story \
  --test
```

It creates the complete scaffold, but the current command does **not** have enough flags to express your exact custom ID, region, empty module list, `morph: false`, `document` variable, data provider, and title resolver in one invocation. Those application-specific parts belong in the generated `DocumentationPage` class, which is precisely why that reusable application-owned class is created.
