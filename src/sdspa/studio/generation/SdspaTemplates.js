'use strict';

import { kebab, pascal } from '../support/index.js';

/**
 * Schema version of the application-facing page generator contract.
 * Increment only when generated artifacts change semantically.
 */
export const SDSPA_STUDIO_PAGE_GENERATOR_SCHEMA = 5;

function js(value) {
  return JSON.stringify(String(value ?? ''));
}

function titleFromName(value) {
  return pascal(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .trim();
}

function className(name, options = {}) {
  return String(options.className || pascal(name));
}

function identity(name, options = {}) {
  return String(options.id || kebab(name));
}

export function inferSdspaLayoutTarget(layout, fallback = '#rn-layout') {
  const normalized = String(layout || '')
    .trim()
    .replaceAll('\\\\', '/')
    .toLowerCase();

  const docsLayouts = new Set([
    'layouts.docs',
    'layouts/docs',
    'layouts.sdspa.docs',
    'layouts/sdspa/docs',
    'layouts.live.docs',
    'layouts/live/docs',
  ]);

  return docsLayouts.has(normalized)
    ? '#rn-docs-layout'
    : String(fallback || '#rn-layout');
}

function concreteStoryUrl(value, fallback) {
  const supplied = String(value || fallback || '/').trim() || '/';

  return supplied
    .replace(/:([A-Za-z_][A-Za-z0-9_]*)\\?/g, '$1-example')
    .replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, '$1-example')
    .replace(/\\{([A-Za-z_][A-Za-z0-9_]*)\\??\\}/g, '$1-example');
}

export function applicationTemplate(name, options = {}) {
  const ClassName = className(name, options);
  const key = identity(name, options);
  const preset = options.preset || 'blank';
  const basePath = options.basePath || `/${key.replaceAll('.', '/')}`;
  const homePageId = String(options.homePageId || `${key}.home`);
  const layoutId = String(options.layoutId || key);
  const homeModuleId = String(options.homeModuleId || `${key}.home`);
  const modules = options.withModule === false ? [] : [homeModuleId];

  return `'use strict';

import { SdspaApplicationDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Application extends SdspaApplicationDefinition {
  static id = ${js(key)};
  static version = '1.0.0';
  static basePath = ${js(basePath)};
  static preset = ${js(preset)};
  static pages = ${JSON.stringify([homePageId])};
  static layouts = ${JSON.stringify([layoutId])};
  static regions = [];
  static modules = ${JSON.stringify(modules)};
  static integrations = ${JSON.stringify(options.integrations || [])};
  static middleware = ['web'];
  static security = { sameOrigin: true };
}
`;
}

export function pageTemplate(name, options = {}) {
  const ClassName = className(name, options);
  const key = kebab(name);
  const route = options.path || `/${key}`;
  const view = options.view || `sdspa.pages.${key}`;
  const layout = options.layout || 'layouts.sdspa.app';
  const format = options.format || (options.markdown ? 'markdown' : 'rnv');
  const target = options.target || '#app';
  const layoutTarget = options.layoutTarget || inferSdspaLayoutTarget(layout);
  const pageId = options.id || key;
  const title = options.title || titleFromName(options.leafClassName || ClassName) || ClassName;
  const withModule = options.withModule !== false
    && options.withoutModule !== true
    && options.browserModule !== false;
  const ModuleBase = String(options.moduleClassNameBase || options.moduleName || ClassName);
  const ModuleClass = String(options.moduleClassName || `${pascal(ModuleBase)}Module`);
  const moduleImport = options.moduleImport
    || `#app/Sdspa/Modules/${ModuleClass}.js`;
  const moduleImportBlock = withModule
    ? `\nimport ${ModuleClass} from ${js(moduleImport)};\n`
    : '';
  const moduleList = withModule
    ? `[\n    ${ModuleClass},\n  ]`
    : '[]';

  return `'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';${moduleImportBlock}
export default class ${ClassName} extends SdspaPageDefinition {
  static id = ${js(pageId)};
  static version = '1.0.0';
  static path = ${js(route)};
  static methods = ['GET'];
  static view = ${js(view)};
  static format = ${js(format)};
  static layout = ${js(layout)};
  static target = ${js(target)};
  static layoutTarget = ${js(layoutTarget)};
  static middleware = ['web'];
  static assets = [];
  static modules = ${moduleList};
  static regions = [];
  static morph = ${options.morph !== false};
  static preserveScroll = ${options.preserveScroll !== false};
  static titleStrategy = 'server';
  static cache = { enabled: true, private: false, ttlMs: 30_000 };
  static prefetch = { enabled: true, mode: 'intent' };
  static security = {
    sameOrigin: true,
    allowInlineScripts: false,
    allowedModulePrefixes: ['#', '/assets/js/'],
  };
  static variables = {
    title: { type: 'string', required: false, maxBytes: 256, default: ${js(title)} },
    content: { type: 'string', required: false, maxBytes: 1_048_576, default: '' },
  };

  static async data({ request, params, signal }) {
    signal?.throwIfAborted?.();

    return {
      title: ${js(title)},
      content: '',
      params,
      requestId: request?.id || request?.requestId || null,
    };
  }

  static title({ data }) {
    return data?.title || ${js(title)};
  }
}
`;
}

export function layoutDefinitionTemplate(name, options = {}) {
  const BaseClass = className(name, options);
  const LayoutClass = String(options.layoutClassName || `${BaseClass}Layout`);
  const key = identity(name, options);
  const view = String(options.view || `layouts.sdspa.${key}`);
  const target = String(options.target || '#rn-layout');
  const pageTarget = String(options.pageTarget || '#app');
  const compatibilityKey = String(options.compatibilityKey || `${key}:v1`);

  return `'use strict';

import { SdspaLayoutDefinition } from '#sdspa/studio/index.js';

export default class ${LayoutClass} extends SdspaLayoutDefinition {
  static id = ${js(key)};
  static version = '1.0.0';
  static view = ${js(view)};
  static target = ${js(target)};
  static pageTarget = ${js(pageTarget)};
  static compatibilityKey = ${js(compatibilityKey)};
  static assets = [];
  static modules = [];
  static regions = [];
  static security = { sameOrigin: true, allowInlineScripts: false };
}
`;
}

export function regionTemplate(name, options = {}) {
  const ClassName = className(name, options);
  const key = identity(name, options);
  const selector = options.selector || `#${String(options.qualifiedKebab || key).replaceAll('.', '-')}`;

  return `'use strict';

import { SdspaRegionDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName} extends SdspaRegionDefinition {
  static id = ${js(key)};
  static selector = ${js(selector)};
  static mode = ${js(options.mode || 'morph')};
  static required = ${options.required === true};
  static persistent = ${options.persistent !== false};
  static owner = ${js(`sdspa:region:${key}`)};
}
`;
}

export function moduleDefinitionTemplate(name, options = {}) {
  const BaseClass = className(name, options);
  const ModuleClass = String(options.moduleClassName || `${BaseClass}Module`);
  const key = String(options.moduleId || options.id || kebab(name));
  const specifier = options.moduleSpecifier
    || `/assets/js/sdspa/app/modules/${String(options.modulePath || kebab(name))}.js`;

  return `'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class ${ModuleClass} extends SdspaModuleDefinition {
  static id = ${js(key)};
  static specifier = ${js(specifier)};
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15_000;
  static owner = 'sdspa:page';
}
`;
}

export function browserModuleTemplate(name, options = {}) {
  const key = String(options.pageId || options.id || kebab(name));

  return `'use strict';

export async function mount(context = {}) {
  const {
    root,
    signal,
    navigationId,
    state,
  } = context;

  if (!root) {
    throw new Error('SDSPA page target is unavailable.');
  }

  const controller = new AbortController();

  if (signal?.aborted) {
    controller.abort(signal.reason);
  } else {
    signal?.addEventListener?.(
      'abort',
      () => controller.abort(signal.reason),
      { once: true },
    );
  }

  root.dataset.sdspaPage = ${js(key)};
  root.dataset.sdspaNavigationId = String(navigationId || '');

  const onClick = (event) => {
    const trigger = event.target?.closest?.('[data-sdspa-action]');
    if (!trigger || !root.contains(trigger)) return;

    root.dispatchEvent(
      new CustomEvent('sdspa:page:action', {
        detail: {
          action: trigger.dataset.sdspaAction,
          state,
        },
        bubbles: true,
      }),
    );
  };

  root.addEventListener(
    'click',
    onClick,
    { signal: controller.signal },
  );

  return async () => {
    controller.abort();
    delete root.dataset.sdspaPage;
    delete root.dataset.sdspaNavigationId;
    root.removeAttribute('aria-busy');
  };
}

export async function unmount(context = {}) {
  context.root?.removeAttribute?.('aria-busy');
}
`;
}

export function assetTemplate(name, options = {}) {
  const BaseClass = className(name, options);
  const AssetClass = String(options.assetClassName || `${BaseClass}Asset`);
  const key = identity(name, options);
  const url = options.url || `/assets/${String(options.assetPath || key.replaceAll('.', '/'))}.css`;

  return `'use strict';

import { SdspaAssetDefinition } from '#sdspa/studio/index.js';

export default class ${AssetClass} extends SdspaAssetDefinition {
  static id = ${js(key)};
  static type = ${js(options.assetType || 'style')};
  static url = ${js(url)};
  static scope = ${js(options.scope || 'page')};
  static owner = 'sdspa:page';
  static dependencies = [];
  static required = true;
}
`;
}

export function formTemplate(name, options = {}) {
  const BaseClass = className(name, options);
  const FlowClass = String(options.flowClassName || `${BaseClass}Flow`);
  const key = identity(name, options);

  return `'use strict';

import { SdspaFormDefinition } from '#sdspa/studio/index.js';

export default class ${FlowClass} extends SdspaFormDefinition {
  static id = ${js(key)};
  static method = ${js(options.method || 'POST')};
  static action = ${js(options.action || `/${key.replaceAll('.', '/')}`)};
  static page = ${js(options.page || key)};
  static intercept = true;
  static multipart = false;
  static variables = {
    query: { type: 'string', required: true, maxBytes: 2048 },
  };
}
`;
}

export function integrationTemplate(name, options = {}) {
  const ClassName = className(name, options);
  const key = identity(name, options);
  const runtime = options.runtime || String(options.leafKebab || key).replace(/-sdspa-integration$/, '');
  const module = options.module
    || `#sdspa-app/integrations/${String(options.integrationPath || key.replaceAll('.', '/'))}`;

  return `'use strict';

import { SdspaIntegrationDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName} extends SdspaIntegrationDefinition {
  static id = ${js(key)};
  static runtime = ${js(runtime)};
  static owner = ${js(runtime)};
  static module = ${js(module)};
  static dependencies = [];
  static activate = 'activate';
  static deactivate = 'deactivate';
  static required = false;
  static metadata = { navigationAuthority: false, stateDomains: [] };
}
`;
}

export function integrationBrowserTemplate(name, options = {}) {
  const runtime = options.runtime || String(options.leafKebab || kebab(name)).replace(/-sdspa-integration$/, '');

  return `'use strict';

export async function activate(context = {}) {
  const runtime = globalThis.RawNode?.${runtime} || globalThis.rawnode?.${runtime} || null;
  if (typeof runtime?.mount === 'function') await runtime.mount(context);
  return async () => { if (typeof runtime?.unmount === 'function') await runtime.unmount(context); };
}

export async function deactivate(context = {}) {
  const runtime = globalThis.RawNode?.${runtime} || globalThis.rawnode?.${runtime} || null;
  if (typeof runtime?.unmount === 'function') await runtime.unmount(context);
}
`;
}

export function storyTemplate(subject, story = 'default', options = {}) {
  const subjectId = String(options.subjectId || options.id || kebab(subject));
  const url = concreteStoryUrl(
    options.url || options.path,
    `/${String(options.storyPath || kebab(subject))}`,
  );
  const title = options.title || titleFromName(options.leafClassName || subject) || pascal(subject);

  return `'use strict';

export default Object.freeze({
  subject: ${js(subjectId)},
  name: ${js(kebab(story))},
  url: ${js(url)},
  method: 'GET',
  variables: {
    title: ${js(title)},
    content: 'Deterministic SDSPA story.',
  },
  state: {},
  expected: { status: 200 },
});
`;
}

export function viewTemplate(name, options = {}) {
  const key = String(options.id || kebab(name));
  const ClassName = className(name, options);
  const title = options.title || titleFromName(options.leafClassName || ClassName) || ClassName;
  const format = options.format || (options.markdown ? 'markdown' : 'rnv');

  if (format === 'markdown' || format === 'docs') {
    return `---\ntitle: ${title}\nformat: ${format}\n---\n\n# ${title}\n\nThis page is rendered by RawNode View and navigated by RawNode SDSPA.\n`;
  }

  return `<article class="rn-sdspa-page" data-sdspa-page="${key}">\n  <header class="rn-sdspa-page__header">\n    <h1>{{ title || ${js(title)} }}</h1>\n  </header>\n  <section class="rn-sdspa-page__content">\n    {{ content || '' }}\n  </section>\n</article>\n`;
}

export function layoutViewTemplate(name, options = {}) {
  const key = String(options.id || kebab(name));
  const ClassName = className(name, options);
  const title = options.title || titleFromName(options.leafClassName || ClassName) || ClassName;

  return `<!doctype html>\n<html lang="{{ locale || 'en' }}">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <meta name="rn-sdspa-layout" content="${key}" />\n  <title>{{ title || ${js(title)} }}</title>\n  @importmap\n  <link rel="stylesheet" href="/assets/css/sdspa/application.css" />\n  <template id="__RAWNODE_SDSPA_HEAD__" data-rn-head>{!! head || '' !!}</template>\n</head>\n<body>\n  <div id="rn-layout" data-rn-spa-persist data-rn-sdspa-shell data-sdspa-layout="${key}">\n    <nav id="sdspa-navigation" data-rn-spa-persist></nav>\n    <main id="app" data-rn-spa-target data-rn-sdspa-target>{!! slot || content || '' !!}</main>\n  </div>\n  <script id="__RAWNODE_SDSPA_CONFIG__" type="application/json">{!! sdspaConfigJson || '{}' !!}</script>\n  <script type="module" src="/assets/js/rawnode-sdspa.js"></script>\n</body>\n</html>\n`;
}

export function routeTemplate(name, options = {}) {
  const ClassName = className(name, options);
  const pageImport = String(options.pageImport || `#app/Sdspa/Pages/${ClassName}.js`);
  const registerName = String(options.routeFunctionName || `register${ClassName}SdspaRoute`);

  return `'use strict';

import ${ClassName} from ${js(pageImport)};
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function ${registerName}(router) {
  return registerSdspaPage(router, ${ClassName});
}
`;
}

export function policyTemplate(name, options = {}) {
  const ClassName = className(name, options);
  return `'use strict';\nexport default class ${ClassName} {\n  async navigate({ user }) { return Boolean(user); }\n  async view() { return true; }\n}\n`;
}

export function middlewareTemplate(name, options = {}) {
  const ClassName = className(name, options);
  return `'use strict';\nexport default class ${ClassName} {\n  async handle(req, res, next) { return await next(); }\n}\n`;
}

export function listenerTemplate(name, options = {}) {
  const ClassName = className(name, options);
  return `'use strict';\nexport default class ${ClassName} {\n  async handle(event, context = {}) { context.logger?.debug?.('[SDSPA] ${ClassName}', { event: event?.name || null }); }\n}\n`;
}

export function testTemplate(name, options = {}) {
  const ClassName = className(name, options);
  const key = String(options.id || kebab(name));
  const pageImport = String(options.pageImport || `../../../app/Sdspa/Pages/${ClassName}.js`);

  return `'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import ${ClassName} from ${js(pageImport)};

test('${key} SDSPA definition is deterministic', () => {
  const page = ${ClassName}.from(${ClassName});

  assert.equal(page.id, ${js(key)});
  assert.ok(page.view);
  assert.ok(page.layout);
  assert.match(page.target, /^#/);
  assert.match(page.layoutTarget, /^#/);
  assert.ok(Array.isArray(page.modules));
});
`;
}
