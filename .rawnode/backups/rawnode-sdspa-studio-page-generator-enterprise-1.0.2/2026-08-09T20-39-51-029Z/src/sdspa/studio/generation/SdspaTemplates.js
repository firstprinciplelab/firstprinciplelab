'use strict';
import { kebab, pascal } from '../support/index.js';

export function applicationTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const preset = options.preset || 'blank'; const basePath = options.basePath || `/${key}`;
  return `'use strict';

import { SdspaApplicationDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Application extends SdspaApplicationDefinition {
  static id = '${key}';
  static version = '1.0.0';
  static basePath = '${basePath}';
  static preset = '${preset}';
  static pages = ['${key}.home'];
  static layouts = ['${key}'];
  static regions = [];
  static modules = ['${key}-home'];
  static integrations = ${JSON.stringify(options.integrations || [])};
  static middleware = ['web'];
  static security = { sameOrigin: true };
}
`;
}

export function pageTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const route = options.path || `/${key}`; const view = options.view || `sdspa.pages.${key}`; const layout = options.layout || 'layouts.sdspa.app'; const format = options.format || (options.markdown ? 'markdown' : 'rnv');
  return `'use strict';

import { SdspaPageDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName} extends SdspaPageDefinition {
  static id = '${options.id || key}';
  static version = '1.0.0';
  static path = '${route}';
  static methods = ['GET'];
  static view = '${view}';
  static format = '${format}';
  static layout = '${layout}';
  static target = '#app';
  static layoutTarget = '#rn-layout';
  static middleware = ['web'];
  static assets = [];
  static modules = ['${key}'];
  static regions = [];
  static morph = ${options.morph !== false};
  static preserveScroll = ${options.preserveScroll !== false};
  static titleStrategy = 'server';
  static cache = { enabled: true, private: false, ttlMs: 30000 };
  static prefetch = { enabled: true, mode: 'intent' };
  static security = { sameOrigin: true, allowInlineScripts: false, allowedModulePrefixes: ['#', '/assets/js/'] };
  static variables = {
    title: { type: 'string', required: false, maxBytes: 256, default: '${ClassName}' },
    content: { type: 'string', required: false, maxBytes: 1048576, default: '' },
  };

  static async data({ app, request, params, signal }) {
    signal?.throwIfAborted?.();
    return { title: '${ClassName}', content: '', params, requestId: request?.id || null };
  }

  static title({ data }) { return data?.title || '${ClassName}'; }
}
`;
}

export function layoutDefinitionTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name);
  return `'use strict';

import { SdspaLayoutDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Layout extends SdspaLayoutDefinition {
  static id = '${key}';
  static version = '1.0.0';
  static view = 'layouts.sdspa.${key}';
  static target = '#rn-layout';
  static pageTarget = '#app';
  static compatibilityKey = '${key}:v1';
  static assets = [];
  static modules = [];
  static regions = [];
  static security = { sameOrigin: true, allowInlineScripts: false };
}
`;
}

export function regionTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const selector = options.selector || `#${key}`;
  return `'use strict';

import { SdspaRegionDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName} extends SdspaRegionDefinition {
  static id = '${key}';
  static selector = '${selector}';
  static mode = '${options.mode || 'morph'}';
  static required = ${options.required === true};
  static persistent = ${options.persistent !== false};
  static owner = 'sdspa:region:${key}';
}
`;
}

export function moduleDefinitionTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name);
  return `'use strict';

import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Module extends SdspaModuleDefinition {
  static id = '${key}';
  static specifier = '#sdspa-app/modules/${key}';
  static mount = 'mount';
  static unmount = 'unmount';
  static dependencies = [];
  static required = true;
  static timeoutMs = 15000;
  static owner = 'sdspa:page';
}
`;
}

export function browserModuleTemplate(name) {
  const key = kebab(name);
  return `'use strict';

export async function mount(context = {}) {
  const { root, signal, navigationId, state } = context;
  if (!root) throw new Error('SDSPA page target is unavailable.');
  const controller = new AbortController();
  signal?.addEventListener?.('abort', () => controller.abort(signal.reason), { once: true });
  root.dataset.sdspaPage = '${key}';
  root.dataset.sdspaNavigationId = String(navigationId || '');
  const onClick = (event) => {
    const trigger = event.target?.closest?.('[data-sdspa-action]');
    if (!trigger) return;
    root.dispatchEvent(new CustomEvent('sdspa:page:action', { detail: { action: trigger.dataset.sdspaAction, state }, bubbles: true }));
  };
  root.addEventListener('click', onClick, { signal: controller.signal });
  return () => {
    controller.abort();
    delete root.dataset.sdspaPage;
    delete root.dataset.sdspaNavigationId;
  };
}

export async function unmount(context = {}) {
  context.root?.setAttribute?.('aria-busy', 'true');
}
`;
}

export function assetTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const url = options.url || `/assets/${key}.css`;
  return `'use strict';

import { SdspaAssetDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Asset extends SdspaAssetDefinition {
  static id = '${key}';
  static type = '${options.assetType || 'style'}';
  static url = '${url}';
  static scope = '${options.scope || 'page'}';
  static owner = 'sdspa:page';
  static dependencies = [];
  static required = true;
}
`;
}

export function formTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name);
  return `'use strict';

import { SdspaFormDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName}Flow extends SdspaFormDefinition {
  static id = '${key}';
  static method = '${options.method || 'POST'}';
  static action = '${options.action || `/${key}`}';
  static page = '${options.page || key}';
  static intercept = true;
  static multipart = false;
  static variables = {
    query: { type: 'string', required: true, maxBytes: 2048 },
  };
}
`;
}

export function integrationTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const runtime = options.runtime || key.replace(/-sdspa-integration$/, '');
  return `'use strict';

import { SdspaIntegrationDefinition } from '#sdspa/studio/index.js';

export default class ${ClassName} extends SdspaIntegrationDefinition {
  static id = '${key}';
  static runtime = '${runtime}';
  static owner = '${runtime}';
  static module = '${options.module || `#sdspa-app/integrations/${key}`}';
  static dependencies = [];
  static activate = 'activate';
  static deactivate = 'deactivate';
  static required = false;
  static metadata = { navigationAuthority: false, stateDomains: [] };
}
`;
}

export function integrationBrowserTemplate(name, options = {}) {
  const runtime = options.runtime || kebab(name).replace(/-sdspa-integration$/, '');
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
  return `'use strict';
export default Object.freeze({
  subject: '${kebab(subject)}',
  name: '${kebab(story)}',
  url: '${options.url || `/${kebab(subject)}`}',
  method: 'GET',
  variables: { title: '${pascal(subject)}', content: 'Deterministic SDSPA story.' },
  state: {},
  expected: { status: 200 },
});
`;
}

export function viewTemplate(name, options = {}) {
  const key = kebab(name); const ClassName = pascal(name); const format = options.format || (options.markdown ? 'markdown' : 'rnv');
  if (format === 'markdown' || format === 'docs') return `---\ntitle: ${ClassName}\nformat: ${format}\nmodules: [${key}]\n---\n\n# ${ClassName}\n\nThis page is rendered by RawNode View and navigated by RawNode SDSPA.\n`;
  return `<article class="rn-sdspa-page" data-sdspa-page="${key}">\n  <header class="rn-sdspa-page__header">\n    <h1>{{ title || '${ClassName}' }}</h1>\n  </header>\n  <section class="rn-sdspa-page__content">{{{ content || '' }}}</section>\n</article>\n`;
}

export function layoutViewTemplate(name, options = {}) {
  const key = kebab(name); const ClassName = pascal(name);
  return `<!doctype html>\n<html lang="{{ locale || 'en' }}">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <meta name="rn-sdspa-layout" content="${key}" />\n  <title>{{ title || '${ClassName}' }}</title>\n  @importmap\n  <link rel="stylesheet" href="/assets/css/sdspa/application.css" />\n  <template id="__RAWNODE_SDSPA_HEAD__" data-rn-head>{{{ head || '' }}}</template>\n</head>\n<body>\n  <div id="rn-layout" data-rn-spa-persist data-sdspa-layout="${key}">\n    <nav id="sdspa-navigation" data-rn-spa-persist></nav>\n    <main id="app" data-rn-spa-target>{{{ slot || content || '' }}}</main>\n  </div>\n  <script id="__RAWNODE_SDSPA_CONFIG__" type="application/json">{{{ sdspaConfigJson || '{}' }}}</script>\n  <script type="module" src="/assets/js/rawnode-sdspa.js"></script>\n</body>\n</html>\n`;
}

export function routeTemplate(name, options = {}) {
  const ClassName = pascal(name); const key = kebab(name); const route = options.path || `/${key}`;
  return `'use strict';
import ${ClassName} from '#app/Sdspa/Pages/${ClassName}.js';
export default function register${ClassName}SdspaRoute(router) {
  router.sdspa('${route}', ${ClassName}.view, { name: '${key}', format: ${ClassName}.format, layout: ${ClassName}.layout, target: ${ClassName}.target, layoutTarget: ${ClassName}.layoutTarget, assets: ${ClassName}.assets, modules: ${ClassName}.modules, regions: ${ClassName}.regions, props: (req, res) => ${ClassName}.resolveData ? ${ClassName}.resolveData({ app: req?.app || res?.app || null, request: req, params: req?.params || {}, query: req?.query || {}, signal: req?.signal || null }) : {} });
}
`;
}

export function policyTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';\nexport default class ${ClassName} {\n  async navigate({ user }) { return Boolean(user); }\n  async view() { return true; }\n}\n`;
}
export function middlewareTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';\nexport default class ${ClassName} {\n  async handle(req, res, next) { return await next(); }\n}\n`;
}
export function listenerTemplate(name) {
  const ClassName = pascal(name);
  return `'use strict';\nexport default class ${ClassName} {\n  async handle(event, context = {}) { context.logger?.debug?.('[SDSPA] ${ClassName}', { event: event?.name || null }); }\n}\n`;
}
export function testTemplate(name) {
  const ClassName = pascal(name); const key = kebab(name);
  return `'use strict';\nimport test from 'node:test';\nimport assert from 'node:assert/strict';\nimport ${ClassName} from '../../../app/Sdspa/Pages/${ClassName}.js';\n\ntest('${key} SDSPA definition is deterministic', () => {\n  const page = new ${ClassName}();\n  assert.equal(page.id, '${key}');\n  assert.ok(page.view);\n  assert.ok(page.layout);\n});\n`;
}
