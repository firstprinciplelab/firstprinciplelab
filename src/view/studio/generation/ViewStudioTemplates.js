'use strict';

function className(
  name,
  suffix = '',
) {
  return (
    String(name)
      .replace(
        /[^A-Za-z0-9]+/g,
        ' ',
      )
      .trim()
      .split(/\s+/)
      .map(
        (part) => (
          part[0]?.toUpperCase()
          + part.slice(1)
        ),
      )
      .join('')
    + suffix
  );
}

function slug(name) {
  return String(name)
    .replace(
      /([a-z0-9])([A-Z])/g,
      '$1-$2',
    )
    .replace(
      /[^A-Za-z0-9]+/g,
      '-',
    )
    .replace(
      /^-+|-+$/g,
      '',
    )
    .toLowerCase();
}

export function viewTemplate(
  name,
  options = {},
) {
  const cls =
    className(
      name,
      'View',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  const view =
    options.view
    || `pages.${slug(name)}`;

  return `'use strict';

import {
  ViewDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewDefinition {

  static id = '${id}';
  static version = '1.0.0';
  static view = '${view}';
  static format = '${options.format || 'rnv'}';

  static variables = Object.freeze({
    title: Object.freeze({
      type: 'string',
      required: false,
      maxBytes: 256,
      default: ${JSON.stringify(name)},
    }),
  });

  static cache = Object.freeze({
    enabled: true,
    ttlMs: 0,
    private: false,
  });

  static security = Object.freeze({
    sameOrigin: true,
    trustedHtmlOnly: true,
    allowRaw: false,
    allowInlineScripts: false,
  });
}
`;
}

export function layoutTemplate(
  name,
  options = {},
) {
  const cls =
    className(
      name,
      'Layout',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  const view =
    options.view
    || `layouts.${slug(name)}`;

  return `'use strict';

import {
  ViewLayoutDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewLayoutDefinition {

  static id = '${id}';
  static version = '1.0.0';
  static view = '${view}';

  static target = '#rn-layout';
  static pageTarget = '#app';

  static regions = Object.freeze([]);
  static assets = Object.freeze([]);
  static modules = Object.freeze([]);

  static compatibilityKey =
    '${id}:v1';

  static security = Object.freeze({
    sameOrigin: true,
    trustedHtmlOnly: true,
    allowInlineScripts: false,
  });
}
`;
}

export function componentTemplate(
  name,
  options = {},
) {
  const cls =
    className(
      name,
      'Component',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  const tagName =
    options.tagName
    || `rn-${slug(name)}`;

  const view =
    options.view
    || `components.${slug(name)}`;

  return `'use strict';

import {
  ViewComponentDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewComponentDefinition {

  static id = '${id}';
  static version = '1.0.0';
  static view = '${view}';
  static tagName = '${tagName}';

  static props = Object.freeze({
    title: Object.freeze({
      type: 'string',
      required: false,
      maxBytes: 256,
      default: '',
    }),
  });

  static slots = Object.freeze([
    'default',
  ]);

  static universal =
    ${options.universal === true};

  static security = Object.freeze({
    sameOrigin: true,
    trustedHtmlOnly: true,
    allowRaw: false,
    allowInlineScripts: false,
  });
}
`;
}

export function partialTemplate(
  name,
  options = {},
) {
  const cls =
    className(
      name,
      'Partial',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  const view =
    options.view
    || `partials.${slug(name)}`;

  return `'use strict';

import {
  ViewPartialDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewPartialDefinition {

  static id = '${id}';
  static version = '1.0.0';
  static view = '${view}';
}
`;
}


export function macroTemplate(name) {
  const cls =
    className(
      name,
      'Macros',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  const macroName =
    slug(name)
      .replace(
        /-([a-z])/g,
        (_, letter) => (
          letter.toUpperCase()
        ),
      );

  return `'use strict';

import {
  ViewMacroDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewMacroDefinition {

  static id = '${id}';

  static macros = Object.freeze({
    ${macroName}: Object.freeze({
      arguments: Object.freeze([]),
      description: ${JSON.stringify(`View macro library for ${name}.`)},
    }),
  });
}
`;
}

export function helperTemplate(name) {
  const cls =
    className(
      name,
      'Helper',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  const helperName =
    slug(name)
      .replace(
        /-([a-z])/g,
        (_, letter) => (
          letter.toUpperCase()
        ),
      );

  return `'use strict';

import {
  ViewHelperDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewHelperDefinition {

  static id = '${id}';
  static name = '${helperName}';
  static pure = true;

  static handle(value) {
    return value;
  }
}
`;
}

export function filterTemplate(name) {
  const cls =
    className(
      name,
      'Filter',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  const helperName =
    slug(name)
      .replace(
        /-([a-z])/g,
        (_, letter) => (
          letter.toUpperCase()
        ),
      );

  return `'use strict';

import {
  ViewFilterDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewFilterDefinition {

  static id = '${id}';
  static name = '${helperName}';
  static pure = true;

  static handle(value) {
    return String(value ?? '');
  }
}
`;
}

export function directiveTemplate(name) {
  const cls =
    className(
      name,
      'Directive',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  const directiveName =
    slug(name)
      .replace(
        /-([a-z])/g,
        (_, letter) => (
          letter.toUpperCase()
        ),
      );

  return `'use strict';

import {
  ViewDirectiveDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewDirectiveDefinition {

  static id = '${id}';
  static name = '${directiveName}';

  static modes = Object.freeze([
    'ssr',
    'dom',
  ]);

  static compile(expression, context = {}) {
    return {
      expression,
      context,
    };
  }
}
`;
}

export function globalTemplate(name) {
  const cls =
    className(
      name,
      'Globals',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  return `'use strict';

import {
  ViewGlobalDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewGlobalDefinition {

  static id = '${id}';

  static values = Object.freeze({
    applicationName:
      process.env.APP_NAME
      || 'RawNode',
  });
}
`;
}

export function composerTemplate(name) {
  const cls =
    className(
      name,
      'Composer',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  return `'use strict';

import {
  ViewComposerDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewComposerDefinition {

  static id = '${id}';

  static views = Object.freeze([
    '*',
  ]);

  static async compose(view, context = {}) {
    context.signal?.throwIfAborted?.();

    return {
      view,
    };
  }
}
`;
}

export function creatorTemplate(name) {
  const cls =
    className(
      name,
      'Creator',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  return `'use strict';

import {
  ViewCreatorDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewCreatorDefinition {

  static id = '${id}';

  static views = Object.freeze([
    '*',
  ]);

  static async create(view, context = {}) {
    context.signal?.throwIfAborted?.();

    return {
      view,
    };
  }
}
`;
}

export function namespaceTemplate(name) {
  const cls =
    className(
      name,
      'Namespace',
    );

  const id =
    slug(name);

  return `'use strict';

import {
  ViewNamespaceDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewNamespaceDefinition {

  static id = '${id}';
  static name = '${id}';
  static root = 'resources/views/${id}';
}
`;
}

export function themeTemplate(name) {
  const cls =
    className(
      name,
      'Theme',
    );

  const id =
    slug(name);

  return `'use strict';

import {
  ViewThemeDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewThemeDefinition {

  static id = '${id}';
  static name = '${id}';
  static root = 'resources/views/themes/${id}';

  static variables = Object.freeze({
    scheme: 'auto',
  });
}
`;
}

export function tenantTemplate(name) {
  const cls =
    className(
      name,
      'TenantViews',
    );

  const id =
    slug(name);

  return `'use strict';

import {
  ViewTenantDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewTenantDefinition {

  static id = '${id}';
  static tenant = '${id}';
  static root = 'resources/views/tenants/${id}';
  static theme = null;
}
`;
}

export function markdownExtensionTemplate(
  name,
) {
  const cls =
    className(
      name,
      'MarkdownExtension',
    );

  const id =
    slug(name);

  return `'use strict';

import {
  ViewMarkdownExtensionDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewMarkdownExtensionDefinition {

  static id = '${id}';
  static name = '${id}';
  static priority = 0;

  static extension() {
    return {
      name: this.name,
    };
  }
}
`;
}

export function markdownTransformTemplate(
  name,
) {
  const cls =
    className(
      name,
      'MarkdownTransform',
    );

  const id =
    slug(name);

  return `'use strict';

import {
  ViewMarkdownTransformDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewMarkdownTransformDefinition {

  static id = '${id}';
  static name = '${id}';
  static priority = 0;

  static async transform(document, context = {}) {
    context.signal?.throwIfAborted?.();

    return document;
  }
}
`;
}

export function universalTemplate(
  name,
  options = {},
) {
  const cls =
    className(
      name,
      'UniversalView',
    );

  const id =
    slug(name)
      .replaceAll('-', '.');

  const view =
    options.view
    || `pages.${slug(name)}`;

  return `'use strict';

import {
  UniversalViewDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends UniversalViewDefinition {

  static id = '${id}';
  static view = '${view}';

  static islands = Object.freeze([]);
  static companions = Object.freeze([]);
  static capabilities = Object.freeze([]);

  static publicState = Object.freeze({});
}
`;
}

export function islandTemplate(name) {
  const cls =
    className(
      name,
      'Island',
    );

  const id =
    slug(name);

  return `'use strict';

import {
  ViewIslandDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewIslandDefinition {

  static id = '${id}';
  static module =
    '#view-app/islands/${id}';

  static exportName = 'mount';
  static required = false;
}
`;
}

export function companionTemplate(name) {
  const cls =
    className(
      name,
      'Companion',
    );

  const id =
    slug(name);

  return `'use strict';

import {
  ViewCompanionDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewCompanionDefinition {

  static id = '${id}';
  static module =
    '#view-app/companions/${id}';

  static exportName = 'activate';
  static required = false;
}
`;
}

export function storyTemplate(
  name,
  state = 'default',
) {
  const cls =
    className(
      `${name}-${state}`,
      'ViewStory',
    );

  const subject =
    slug(name)
      .replaceAll('-', '.');

  const id =
    `${subject}:${slug(state)}`;

  return `'use strict';

import {
  ViewStoryDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewStoryDefinition {

  static id = '${id}';
  static subject = '${subject}';

  static state = Object.freeze({
    title: ${JSON.stringify(name)},
  });

  static expected = Object.freeze({
    status: 200,
  });
}
`;
}

export function integrationTemplate(name) {
  const cls =
    className(
      name,
      'ViewIntegration',
    );

  const id =
    slug(name);

  return `'use strict';

import {
  ViewIntegrationDefinition,
} from '#view/studio/index.js';

export default class ${cls}
  extends ViewIntegrationDefinition {

  static id = '${id}';
  static module = '${id}';
  static bindings = Object.freeze([]);
  static capabilities = Object.freeze([]);

  static async probe(context = {}) {
    context.signal?.throwIfAborted?.();

    return {
      available: false,
    };
  }
}
`;
}

export function testTemplate(name) {
  const cls =
    className(
      name,
      'View',
    );

  return `'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import ${cls}
  from '../../../app/View/Views/${cls}.js';

test('${cls} exposes a stable definition', () => {
  const contract = ${cls}.describe();

  assert.equal(contract.kind, 'view');
  assert.ok(contract.id);
});
`;
}

export function viewSourceTemplate(
  name,
  options = {},
) {
  const format =
    options.format || 'rnv';

  if (
    format === 'markdown'
    || format === 'docs'
  ) {
    return `---
title: ${name}
---

# ${name}

This page was generated by RawNode View Studio.
`;
  }

  return `<section
  class="rn-view"
  data-view="${slug(name)}"
>
  <h1>
    {{ title || ${JSON.stringify(name)} }}
  </h1>

  <p>
    This view was generated by RawNode View Studio.
  </p>
</section>
`;
}

export function layoutSourceTemplate(
  name,
) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta
    name="viewport"
    content="width=device-width,initial-scale=1"
  >
  <title>
    {{ title || ${JSON.stringify(name)} }}
  </title>
</head>
<body>
  <div id="rn-layout">
    <main id="app">
      {{{ slot || content || '' }}}
    </main>
  </div>
</body>
</html>
`;
}

export function componentSourceTemplate(
  name,
) {
  return `<section
  class="rn-component rn-component--${slug(name)}"
>
  @if(title)
    <h2>
      {{ title }}
    </h2>
  @endif

  {{{ slot || '' }}}
</section>
`;
}
