'use strict';
import { kebab, pascal } from '../support/index.js';

export function applicationTemplate(name, options = {}) {
  const ClassName = pascal(name);
  const key = kebab(name);
  const preset = options.preset || 'blank';
  const basePath = options.basePath || `/${key}`;
  const shell = options.shell || key;
  return `'use strict';

import { SdspaApplicationDefinition } from '#sdspa';

export default class ${ClassName}Application extends SdspaApplicationDefinition {
  static id = '${key}';
  static basePath = '${basePath}';
  static shell = '${shell}';
  static preset = '${preset}';
}
`;
}

export function pageTemplate(name, options = {}) {
  const ClassName = pascal(name);
  const key = kebab(name.replace(/Page$/i, '')) || kebab(name);
  const route = options.path || `/${key}`;
  const view = options.view || `sdspa.pages.${key}`;
  const application = options.application ? `\n  static application = '${options.application}';` : '';
  const moduleId = options.moduleId || key;
  const modules = options.module === true || options.client === true
    ? `\n  static modules = ['${moduleId}'];`
    : '';
  const title = String(options.title || ClassName.replace(/Page$/, '')).replaceAll("'", "\\'");
  const dataMethod = options.data === false ? '' : `\n\n  static async data(context) {\n    context.throwIfAborted();\n    const { request, params, query, user, tenant } = context;\n    return { request, params, query, user, tenant };\n  }`;
  return `'use strict';

import { SdspaPageDefinition } from '#sdspa';

export default class ${ClassName} extends SdspaPageDefinition {${application}
  static path = '${route}';
  static view = '${view}';
  static title = '${title}';${modules}${dataMethod}
}
`;
}

export function layoutDefinitionTemplate(name, options = {}) {
  const ClassName = pascal(name);
  const key = kebab(name);
  const view = options.view || `layouts.sdspa.${key}`;
  return `'use strict';

import { SdspaShellDefinition } from '#sdspa';

export default class ${ClassName}Shell extends SdspaShellDefinition {
  static id = '${key}';
  static view = '${view}';
  static target = '#rn-layout';
  static pageTarget = '#app';
  static compatibilityKey = '${key}:v1';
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
  const key = kebab(name); const ClassName = pascal(name);
  if (options.markdown) return `---\ntitle: ${ClassName}\n---\n\n# ${ClassName}\n\nThis page is rendered by RawNode View and navigated by RawNode SDSPA.\n`;
  return `<article class="rn-sdspa-page" data-sdspa-page="${key}">\n  <header class="rn-sdspa-page__header">\n    <h1>{{ title || '${ClassName}' }}</h1>\n  </header>\n  <section class="rn-sdspa-page__content">{{{ content || '' }}}</section>\n</article>\n`;
}

export function layoutViewTemplate(name, options = {}) {
  const key = kebab(name);
  const ClassName = pascal(name);
  return `<!doctype html>\n<html\n  lang="{{ locale || 'en' }}"\n  data-rn-sdspa="enabled"\n  data-rn-sdspa-target="#app"\n  data-rn-sdspa-layout-target="#rn-layout">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>{{ title || '${ClassName}' }}</title>\n  @importmap\n  @yield('head')\n</head>\n<body>\n  <div\n    id="rn-layout"\n    data-rn-layout="layouts.sdspa.${key}"\n    data-rn-layout-version="1"\n    data-rn-layout-key="${key}:v1"\n    data-rn-sdspa-shell>\n    <nav id="sdspa-navigation" data-rn-sdspa-region="navigation">\n      @yield('navigation')\n    </nav>\n\n    <main\n      id="app"\n      data-rn-sdspa-target\n      data-rn-sdspa-region="content"\n      tabindex="-1">\n      @yield('content')\n      {!! slot || $slot || '' !!}\n    </main>\n  </div>\n</body>\n</html>\n`;
}

export function routeTemplate(name, options = {}) {
  const ClassName = pascal(name);
  const key = kebab(name.replace(/Page$/i, '')) || kebab(name);
  const route = options.path || `/${key}`;
  return `'use strict';

import ${ClassName} from '#app/Sdspa/Pages/${ClassName}.js';

export default function register${ClassName}SdspaRoute(router) {
  return router
    .sdspa('${route}', ${ClassName})
    .name('${options.routeName || key}');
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
  const ClassName = pascal(name);
  const key = kebab(name.replace(/Page$/i, '')) || kebab(name);
  return `'use strict';\n\nimport test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { SdspaPageDefinition } from '#sdspa';\nimport ${ClassName} from '../../../app/Sdspa/Pages/${ClassName}.js';\n\ntest('${key} SDSPA page declares only page-specific differences', () => {\n  const page = SdspaPageDefinition.from(${ClassName});\n  assert.equal(page.path, ${ClassName}.path);\n  assert.equal(page.view, ${ClassName}.view);\n  assert.equal(Object.hasOwn(page.declared, 'layout'), false);\n  assert.equal(Object.hasOwn(page.declared, 'target'), false);\n  assert.equal(Object.hasOwn(page.declared, 'layoutTarget'), false);\n});\n`;
}

