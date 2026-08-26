'use strict';

function header(path) {
  return `'use strict';\n\n// ${path}\n`;
}

export function architectureTemplates(options = {}) {
  const basePath = options.basePath || '/app';
  return {
    'config/frontend.js': configTemplate(),
    'resources/assets/js/app/index.js': appIndexTemplate(),
    'resources/assets/js/app/Application.js': applicationTemplate(),
    'resources/assets/js/app/bootstrap.js': bootstrapTemplate(),
    'resources/assets/js/app/config.js': browserConfigTemplate(basePath),
    'resources/assets/js/app/manifest.js': manifestTemplate(),
    'resources/assets/js/app/routes/web.js': routesTemplate(basePath),
    'resources/assets/js/app/router/index.js': routerTemplate(),
    'resources/assets/js/app/store/index.js': storeTemplate(),
    'resources/assets/js/app/controllers/HomeController.js': controllerTemplate({ className: 'HomeController', viewName: 'home.index', modelClass: null }),
    'resources/assets/js/app/views/index.js': viewRegistryTemplate(),
    'resources/assets/js/app/views/home/index.js': viewTemplate({ className: 'Home', kebabName: 'home' }),
    'resources/assets/js/app/components/index.js': componentsIndexTemplate(),
    'resources/assets/js/app/features/index.js': featuresIndexTemplate(),
    'resources/assets/js/app/services/HttpService.js': httpServiceTemplate(),
    'resources/assets/js/app/shared/errors.js': errorsTemplate(),
    'resources/assets/js/app/testing/createFrontendTestApp.js': testAppTemplate(),
    'resources/views/frontend/index.rnv': shellViewTemplate(),
    'resources/assets/css/frontend.css': frontendCssTemplate(),
    'routes/frontend.js': serverRouteTemplate(basePath),
    'tests/frontend/frontend-smoke.test.js': smokeTestTemplate(),
  };
}

export function artifactTemplate(kind, name, options = {}) {
  const data = { ...name, ...options };
  switch (kind) {
    case 'controller': return controllerTemplate(data);
    case 'model': return modelTemplate(data);
    case 'store': return namedStoreTemplate(data);
    case 'router': return namedRouterTemplate(data);
    case 'route': return routeModuleTemplate(data);
    case 'view': return viewTemplate(data);
    case 'page': return pageTemplate(data);
    case 'layout': return layoutTemplate(data);
    case 'component': return componentTemplate(data, options.style || 'reactive');
    case 'create-component': return componentTemplate(data, 'create');
    case 'functional-component': return componentTemplate(data, 'functional');
    case 'web-component': return componentTemplate(data, 'web');
    case 'island': return islandTemplate(data);
    case 'resource': return resourceTemplate(data);
    case 'service': return serviceTemplate(data);
    case 'repository': return repositoryTemplate(data);
    case 'middleware': return middlewareTemplate(data);
    case 'policy': return policyTemplate(data);
    case 'form': return formTemplate(data);
    case 'transport': return transportTemplate(data);
    case 'plugin': return pluginTemplate(data);
    case 'test': return artifactTestTemplate(data);
    case 'companion': return companionTemplate(data);
    case 'realtime-component': return realtimeComponentTemplate(data, options.realtime || 'live');
    default: throw new Error(`Unsupported frontend artifact kind: ${kind}`);
  }
}

export function artifactPath(kind, name, options = {}) {
  const nested = name.namespacePath ? `${name.namespacePath}/` : '';
  switch (kind) {
    case 'controller': return `resources/assets/js/app/controllers/${nested}${name.className}Controller.js`;
    case 'model': return `resources/assets/js/app/models/${nested}${name.className}.js`;
    case 'store': return `resources/assets/js/app/stores/${nested}${name.camelName}Store.js`;
    case 'router': return `resources/assets/js/app/router/${nested}${name.camelName}Router.js`;
    case 'route': return `resources/assets/js/app/routes/${nested}${name.kebabName}.js`;
    case 'view': return `resources/assets/js/app/views/${nested}${name.kebabName}.js`;
    case 'page': return `resources/assets/js/app/pages/${nested}${name.className}Page.js`;
    case 'layout': return `resources/views/layouts/${nested}${name.kebabName}.rnv`;
    case 'component': {
      const style = options.style || 'reactive';
      return `resources/assets/js/app/components/${style}/${nested}${name.className}.js`;
    }
    case 'create-component': return `resources/assets/js/app/components/create/${nested}${name.className}.js`;
    case 'functional-component': return `resources/assets/js/app/components/functional/${nested}${name.className}.js`;
    case 'web-component': return `resources/assets/js/app/components/web/${nested}${name.className}.js`;
    case 'island': return `resources/assets/js/app/islands/${nested}${name.className}.js`;
    case 'resource': return `resources/assets/js/app/resources/${nested}${name.camelName}Resource.js`;
    case 'service': return `resources/assets/js/app/services/${nested}${name.className}Service.js`;
    case 'repository': return `resources/assets/js/app/repositories/${nested}${name.className}Repository.js`;
    case 'middleware': return `resources/assets/js/app/middleware/${nested}${name.camelName}.js`;
    case 'policy': return `resources/assets/js/app/policies/${nested}${name.className}Policy.js`;
    case 'form': return `resources/assets/js/app/forms/${nested}${name.className}Form.js`;
    case 'transport': return `resources/assets/js/app/transports/${nested}${name.className}Transport.js`;
    case 'plugin': return `resources/assets/js/app/plugins/${nested}${name.className}Plugin.js`;
    case 'test': return `tests/frontend/${nested}${name.kebabName}.test.js`;
    case 'companion': return `resources/assets/js/app/components/companions/${nested}${name.className}Companion.js`;
    case 'realtime-component': return `resources/assets/js/app/components/realtime/${nested}${name.className}.js`;
    default: throw new Error(`Unsupported frontend artifact kind: ${kind}`);
  }
}

function configTemplate() {
  return header('config/frontend.js') + `export default Object.freeze({\n  enabled: true,\n  profile: process.env.FRONTEND_PROFILE || 'production',\n  basePath: process.env.FRONTEND_BASE_PATH || '/app',\n  entry: '/assets/js/app/index.js',\n  outlet: '#app',\n  manifest: '/assets/js/app/manifest.js',\n  strictImports: process.env.FRONTEND_STRICT_IMPORTS !== 'false',\n  diagnostics: process.env.FRONTEND_DIAGNOSTICS === 'true',\n  limits: Object.freeze({\n    routes: Number(process.env.FRONTEND_MAX_ROUTES || 4096),\n    components: Number(process.env.FRONTEND_MAX_COMPONENTS || 4096),\n    manifestBytes: Number(process.env.FRONTEND_MAX_MANIFEST_BYTES || 1048576),\n  }),\n});\n`;
}

function appIndexTemplate() {
  return header('resources/assets/js/app/index.js') + `import { createFrontendApplication } from './Application.js';\n\nconst BOOT_KEY = Symbol.for('rawnode.frontend.application');\n\nif (!globalThis[BOOT_KEY]) {\n  globalThis[BOOT_KEY] = createFrontendApplication();\n}\n\nexport const frontend = globalThis[BOOT_KEY];\n\nawait frontend.boot();\n\nexport default frontend;\n`;
}

function applicationTemplate() {
  return header('resources/assets/js/app/Application.js') + `import { createReactiveRuntime } from '#reactive';\nimport { createStore } from '#mvc';\nimport { createAppRouter } from './router/index.js';\nimport { frontendConfig } from './config.js';\nimport { registerViews } from './views/index.js';\nimport { registerComponents } from './components/index.js';\nimport { registerFeatures } from './features/index.js';\n\nexport function createFrontendApplication(options = {}) {\n  let state = 'created';\n  let bootPromise = null;\n  let closePromise = null;\n  let runtime = null;\n  let store = null;\n  let router = null;\n\n  return Object.freeze({\n    get state() { return state; },\n    get runtime() { return runtime; },\n    get store() { return store; },\n    get router() { return router; },\n\n    async boot() {\n      if (state === 'ready') return this;\n      if (bootPromise) return bootPromise;\n      if (state === 'closing' || state === 'closed') throw new Error('Frontend application is closing or closed.');\n\n      bootPromise = (async () => {\n        state = 'booting';\n        runtime = createReactiveRuntime({\n          profile: options.profile || frontendConfig.profile,\n          buildId: document.documentElement.dataset.buildId || 'development',\n          environment: document.documentElement.dataset.environment || frontendConfig.environment,\n        });\n        store = createStore({\n          app: Object.freeze({ bootedAt: Date.now() }),\n          ui: Object.freeze({ pending: false }),\n        });\n        await runtime.boot();\n        registerViews(runtime);\n        await registerComponents(runtime);\n        await registerFeatures({ runtime, store });\n        router = createAppRouter({ runtime, store });\n        await router.start();\n        state = 'ready';\n        globalThis.dispatchEvent?.(new CustomEvent('rawnode:frontend:ready'));\n        return this;\n      })().catch(async (error) => {\n        state = 'failed';\n        await this.close(error).catch(() => {});\n        throw error;\n      });\n      return bootPromise;\n    },\n\n    async close(reason = 'application close') {\n      if (state === 'closed') return;\n      if (closePromise) return closePromise;\n      closePromise = (async () => {\n        state = 'closing';\n        await router?.close?.(reason);\n        await store?.close?.(reason);\n        await runtime?.close?.(reason);\n        router = null; store = null; runtime = null;\n        state = 'closed';\n      })();\n      return closePromise;\n    },\n\n    snapshot() {\n      return Object.freeze({\n        state,\n        runtime: runtime?.snapshot?.() || null,\n        router: router?.snapshot?.() || null,\n        store: store?.snapshot?.() || null,\n      });\n    },\n  });\n}\n`;
}

function bootstrapTemplate() {
  return header('resources/assets/js/app/bootstrap.js') + `export { frontend as default, frontend } from './index.js';\n`;
}

function browserConfigTemplate(basePath) {
  return header('resources/assets/js/app/config.js') + `export const frontendConfig = Object.freeze({\n  profile: document.documentElement.dataset.environment === 'production' ? 'production' : 'development',\n  environment: document.documentElement.dataset.environment || 'development',\n  basePath: document.documentElement.dataset.frontendBase || '${basePath}',\n  outlet: '#app',\n  navigationTimeoutMs: 15000,\n});\n`;
}

function manifestTemplate() {
  return header('resources/assets/js/app/manifest.js') + `export const frontendManifest = Object.freeze({\n  version: 1,\n  buildId: 'development',\n  generatedAt: null,\n  routes: Object.freeze([]),\n  components: Object.freeze([]),\n  features: Object.freeze([]),\n});\n\nexport default frontendManifest;\n`;
}

function routesTemplate(basePath) {
  return header('resources/assets/js/app/routes/web.js') + `import { Route } from '#mvc';\nimport HomeController from '../controllers/HomeController.js';\n\nexport function defineWebRoutes() {\n  return [\n    Route.controller('${basePath}', HomeController, 'index', { name: 'frontend.home' }),\n  ];\n}\n\nexport default defineWebRoutes;\n`;
}

function routerTemplate() {
  return header('resources/assets/js/app/router/index.js') + `import { Router } from '#mvc';\nimport { defineWebRoutes } from '../routes/web.js';\n\nexport function createAppRouter({ runtime, store } = {}) {\n  return new Router({\n    routes: defineWebRoutes(),\n    outlet: '#app',\n    runtime,\n    store,\n    interceptLinks: true,\n    interceptForms: true,\n    navigationTimeoutMs: 15000,\n  });\n}\n`;
}

function storeTemplate() {
  return header('resources/assets/js/app/store/index.js') + `import { createStore } from '#mvc';\n\nexport function createAppStore(initialState = {}) {\n  return createStore({\n    app: { name: 'RawNode Frontend', ...initialState.app },\n    auth: { user: null, ...initialState.auth },\n    ui: { pending: false, sidebarOpen: true, ...initialState.ui },\n  });\n}\n`;
}

function controllerTemplate(data) {
  const className = data.className?.endsWith('Controller') ? data.className : `${data.className || 'Example'}Controller`;
  const viewName = data.viewName || `${data.dottedName || data.kebabName || 'example'}.index`;
  return header(`resources/assets/js/app/controllers/${className}.js`) + `import { Controller } from '#mvc';\n\nexport default class ${className} extends Controller {\n  async index(context = {}) {\n    const { signal } = context;\n    if (signal?.aborted) throw signal.reason;\n    return this.view('${viewName}', {\n      title: '${data.className || 'RawNode Frontend'}',\n      generatedAt: new Date().toISOString(),\n    });\n  }\n}\n`;
}

function modelTemplate(data) {
  return header(`resources/assets/js/app/models/${data.className}.js`) + `import { Model } from '#mvc';\n\nexport default class ${data.className} extends Model {\n  static endpoint = '/api/${data.kebabName}s';\n  static primaryKey = 'id';\n  static routeKeyName = 'id';\n  static fillable = ['name'];\n  static guarded = ['id'];\n  static hidden = [];\n  static casts = Object.freeze({ id: 'string', name: 'string' });\n\n  validate() {\n    const errors = Object.create(null);\n    if (!String(this.name || '').trim()) errors.name = ['The name field is required.'];\n    return errors;\n  }\n}\n`;
}

function namedStoreTemplate(data) {
  return header(`resources/assets/js/app/stores/${data.camelName}Store.js`) + `import { createStore } from '#mvc';\n\nexport function create${data.className}Store(initialState = {}) {\n  const store = createStore({\n    items: [],\n    selected: null,\n    loading: false,\n    error: null,\n    ...initialState,\n  });\n\n  return store;\n}\n\nexport default create${data.className}Store;\n`;
}

function namedRouterTemplate(data) {
  return header(`resources/assets/js/app/router/${data.camelName}Router.js`) + `import { Router } from '#mvc';\n\nexport function create${data.className}Router(options = {}) {\n  return new Router({\n    routes: options.routes || [],\n    outlet: options.outlet || '#app',\n    interceptLinks: true,\n    interceptForms: true,\n    ...options,\n  });\n}\n`;
}

function routeModuleTemplate(data) {
  return header(`resources/assets/js/app/routes/${data.kebabName}.js`) + `import { Route } from '#mvc';\n\nexport function define${data.className}Routes(dependencies = {}) {\n  const Controller = dependencies.Controller;\n  if (!Controller) throw new TypeError('${data.className} routes require a Controller dependency.');\n  return [\n    Route.controller('/${data.kebabName}', Controller, 'index', { name: '${data.kebabName}.index' }),\n  ];\n}\n`;
}

function viewRegistryTemplate() {
  return header('resources/assets/js/app/views/index.js') + `import renderHome from './home/index.js';\n\nconst views = new Map([['home.index', renderHome]]);\n\nexport function registerViews(runtime) {\n  runtime?.provide?.('frontend.views', views);\n  return views;\n}\n\nexport function resolveView(name) {\n  const view = views.get(String(name));\n  if (!view) throw new Error(\`Frontend view not registered: \${name}\`);\n  return view;\n}\n`;
}

function viewTemplate(data) {
  return header(`resources/assets/js/app/views/${data.kebabName}.js`) + `export default function render${data.className}(context = {}) {\n  const documentRef = context.document || globalThis.document;\n  const section = documentRef.createElement('section');\n  section.className = 'rn-frontend-view';\n  const heading = documentRef.createElement('h1');\n  heading.textContent = context.title || '${data.className}';\n  section.append(heading);\n  return section;\n}\n`;
}

function pageTemplate(data) {
  return header(`resources/assets/js/app/pages/${data.className}Page.js`) + `export default Object.freeze({\n  name: '${data.dottedName}',\n  path: '/${data.pathName}',\n  async load({ signal } = {}) {\n    if (signal?.aborted) throw signal.reason;\n    return Object.freeze({ title: '${data.className}' });\n  },\n  head: Object.freeze({ title: '${data.className} — RawNode' }),\n});\n`;
}

function layoutTemplate(data) {
  return `<!doctype html>\n<html lang="{{ lang || 'en' }}">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>@yield('title', '${data.className}') | {{ appName || 'RawNode' }}</title>\n  @importmap\n  @stack('styles')\n</head>\n<body data-frontend-layout="${data.kebabName}">\n  <main id="app" data-router-outlet tabindex="-1">@yield('content')</main>\n  @stack('scripts')\n</body>\n</html>\n`;
}

function componentTemplate(data, style) {
  if (style === 'create') {
    return header(`resources/assets/js/app/components/create/${data.className}.js`) + `import { createComponent, html } from '#component';\n\nexport default createComponent({\n  name: '${data.className}',\n  props: { title: { default: '${data.className}' } },\n  setup(ctx) {\n    const count = ctx.signal(0);\n    return { state: { count }, methods: { increment: () => count.set((value) => value + 1) } };\n  },\n  template(ctx) {\n    return html(ctx)\`<section><h2>\${ctx.props.title}</h2><output>\${ctx.state.count}</output><button type="button" r-on:click=\${ctx.methods.increment}>Increment</button></section>\`;\n  },\n});\n`;
  }
  if (style === 'functional') {
    return header(`resources/assets/js/app/components/functional/${data.className}.js`) + `import { component, html } from '#component';\n\nexport default component('${data.className}', (props, ctx) => {\n  const count = ctx.signal(Number(props.count || 0));\n  return html\`<section><h2>${data.className}</h2><output>\${count}</output><button type="button" r-on:click=\${() => count.set((value) => value + 1)}>Increment</button></section>\`;\n});\n`;
  }
  if (style === 'web') {
    return header(`resources/assets/js/app/components/web/${data.className}.js`) + `import { defineWebComponent } from '#component';\nimport Component from '../reactive/${data.className}.js';\n\nexport const tagName = 'rn-${data.kebabName}';\n\nif (!customElements.get(tagName)) {\n  defineWebComponent(tagName, Component, { shadow: { mode: 'open' } });\n}\n\nexport default customElements.get(tagName);\n`;
  }
  return header(`resources/assets/js/app/components/reactive/${data.className}.js`) + `import { ReactiveComponent } from '#reactive/component/client';\n\nexport default class ${data.className} extends ReactiveComponent {\n  static key = '${data.kebabName}';\n  static props = Object.freeze({ title: { type: String, default: '${data.className}' } });\n  static actions = Object.freeze(['increment', 'reset']);\n\n  state() { return { count: 0 }; }\n  computedState() { return { doubled: () => this.state.count * 2 }; }\n  increment() { this.state.count += 1; }\n  reset() { this.state.count = 0; }\n\n  render() {\n    const documentRef = this.host.ownerDocument;\n    const section = documentRef.createElement('section');\n    const heading = documentRef.createElement('h2');\n    heading.setAttribute('r-bind:text', 'title');\n    const output = documentRef.createElement('output');\n    output.setAttribute('r-bind:text', 'count');\n    output.setAttribute('aria-live', 'polite');\n    const button = documentRef.createElement('button');\n    button.type = 'button'; button.textContent = 'Increment'; button.setAttribute('r-on:click', 'increment');\n    section.append(heading, output, button);\n    return section;\n  }\n}\n`;
}

function islandTemplate(data) {
  return header(`resources/assets/js/app/islands/${data.className}.js`) + `export async function hydrate(element, context = {}) {\n  const scope = context.runtime?.scope?.('island', { name: '${data.kebabName}' });\n  const controller = new AbortController();\n  const onClick = () => element.toggleAttribute('data-active');\n  element.addEventListener('click', onClick, { signal: controller.signal });\n  return async () => { controller.abort(); await scope?.close?.('island unmount'); };\n}\n`;
}

function resourceTemplate(data) {
  return header(`resources/assets/js/app/resources/${data.camelName}Resource.js`) + `import { createResource } from '#reactive/data';\n\nexport function create${data.className}Resource({ http, scope } = {}) {\n  if (!http) throw new TypeError('${data.className}Resource requires an http client.');\n  return createResource(({ signal }) => http.get('/${data.kebabName}', { signal, parse: 'json' }), {\n    key: '${data.kebabName}:index',\n    scope,\n    initialValue: [],\n    ttlMs: 60000,\n    staleMs: 15000,\n  });\n}\n`;
}

function serviceTemplate(data) {
  return header(`resources/assets/js/app/services/${data.className}Service.js`) + `export default class ${data.className}Service {\n  constructor(dependencies = {}) { this.dependencies = Object.freeze({ ...dependencies }); }\n  async execute(input, { signal } = {}) {\n    if (signal?.aborted) throw signal.reason;\n    return Object.freeze({ ok: true, input });\n  }\n}\n`;
}

function repositoryTemplate(data) {
  return header(`resources/assets/js/app/repositories/${data.className}Repository.js`) + `export default class ${data.className}Repository {\n  constructor({ model }) { if (!model) throw new TypeError('A model is required.'); this.model = model; }\n  list(options = {}) { return this.model.list(options); }\n  find(id, options = {}) { return this.model.find(id, options); }\n  create(attributes, options = {}) { const item = this.model.make(attributes); return item.save(options); }\n}\n`;
}

function middlewareTemplate(data) {
  return header(`resources/assets/js/app/middleware/${data.camelName}.js`) + `export default async function ${data.camelName}(context, next) {\n  if (context.signal?.aborted) throw context.signal.reason;\n  return next();\n}\n`;
}

function policyTemplate(data) {
  return header(`resources/assets/js/app/policies/${data.className}Policy.js`) + `export default class ${data.className}Policy {\n  viewAny(user) { return Boolean(user); }\n  view(user, record) { return Boolean(user && record); }\n  create(user) { return Boolean(user); }\n  update(user, record) { return Boolean(user && record); }\n  delete(user, record) { return Boolean(user && record); }\n}\n`;
}

function formTemplate(data) {
  return header(`resources/assets/js/app/forms/${data.className}Form.js`) + `export class ${data.className}Form {\n  constructor(values = {}) { this.values = { ...values }; this.errors = Object.create(null); }\n  validate() { this.errors = Object.create(null); return Object.freeze({ ok: true, errors: this.errors }); }\n  toJSON() { return { ...this.values }; }\n}\nexport default ${data.className}Form;\n`;
}

function transportTemplate(data) {
  return header(`resources/assets/js/app/transports/${data.className}Transport.js`) + `export default class ${data.className}Transport {\n  constructor(options = {}) { this.options = Object.freeze({ ...options }); }\n  async connect({ signal } = {}) { if (signal?.aborted) throw signal.reason; return this; }\n  async publish(topic, payload, { signal } = {}) { if (signal?.aborted) throw signal.reason; return { topic, payload }; }\n  async close() {}\n}\n`;
}

function pluginTemplate(data) {
  return header(`resources/assets/js/app/plugins/${data.className}Plugin.js`) + `export default Object.freeze({\n  name: '${data.kebabName}',\n  async register({ provide }) { provide?.('${data.dottedName}', Object.freeze({ ready: true })); },\n  async start() {},\n  async stop() {},\n});\n`;
}

function artifactTestTemplate(data) {
  return header(`tests/frontend/${data.kebabName}.test.js`) + `import test from 'node:test';\nimport assert from 'node:assert/strict';\n\ntest('${data.className} frontend contract', () => {\n  assert.equal(typeof '${data.className}', 'string');\n});\n`;
}

function companionTemplate(data) {
  return header(`resources/assets/js/app/components/companions/${data.className}Companion.js`) + `import { LiveCompanionComponent } from '#reactive/live';\n\nexport default class ${data.className}Companion extends LiveCompanionComponent {\n  static key = '${data.kebabName}-companion';\n  static serverComponent = '${data.kebabName}';\n  static serverActions = Object.freeze([]);\n  state() { return { pending: false, error: null }; }\n}\n`;
}

function realtimeComponentTemplate(data, realtime) {
  const transport = realtime === 'ws' ? 'RawSocketTransport' : 'LiveSignalTransport';
  return header(`resources/assets/js/app/components/realtime/${data.className}.js`) + `import { RealtimeComponent, ${transport} } from '#reactive/realtime';\n\nexport default class ${data.className} extends RealtimeComponent {\n  static key = '${data.kebabName}';\n  createTransport() { return new ${transport}({ channel: '${data.kebabName}' }); }\n  state() { return { connected: false, messages: [] }; }\n}\n`;
}

function componentsIndexTemplate() {
  return header('resources/assets/js/app/components/index.js') + `import { bootReactiveComponents, reactiveComponents } from '#reactive/component/client';\n\nexport async function registerComponents() {\n  await bootReactiveComponents({ root: document, observe: true });\n  return reactiveComponents;\n}\n`;
}

function featuresIndexTemplate() {
  return header('resources/assets/js/app/features/index.js') + `const loaders = new Map();\n\nexport function defineFeature(name, loader) {\n  if (loaders.has(name)) throw new Error(\`Frontend feature already registered: \${name}\`);\n  loaders.set(name, loader);\n}\n\nexport async function registerFeatures(context = {}) {\n  for (const [name, loader] of loaders) {\n    const feature = await loader();\n    await feature?.register?.({ ...context, name });\n  }\n}\n`;
}

function httpServiceTemplate() {
  return header('resources/assets/js/app/services/HttpService.js') + `import { HttpClient } from '#reactive/data';\n\nexport function createHttpService(options = {}) {\n  return new HttpClient(options.baseUrl || '/api', { timeoutMs: 10000, retries: 2, ...options });\n}\n`;
}

function errorsTemplate() {
  return header('resources/assets/js/app/shared/errors.js') + `export class FrontendApplicationError extends Error {\n  constructor(message, { code = 'RAWNODE_FRONTEND_ERROR', cause, details = {} } = {}) {\n    super(message, { cause }); this.name = 'FrontendApplicationError'; this.code = code; this.details = details;\n  }\n}\n`;
}

function testAppTemplate() {
  return header('resources/assets/js/app/testing/createFrontendTestApp.js') + `export async function createFrontendTestApp(factory) {\n  const application = factory();\n  await application.boot();\n  return { application, async close() { await application.close('test complete'); } };\n}\n`;
}

function shellViewTemplate() {
  return `@extends('layouts.app')\n\n@section('title', 'RawNode Frontend')\n\n@section('content')\n  <main id="app" data-router-outlet tabindex="-1">\n    <noscript>RawNode Frontend requires JavaScript for client-side MVC navigation.</noscript>\n  </main>\n@endsection\n\n@section('pagescript')\n  <script type="module" src="{{ asset('js/app/index.js') }}"></script>\n@endsection\n`;
}

function frontendCssTemplate() {
  return `.rn-frontend-view { display: grid; gap: 1rem; }\n[data-router-outlet][aria-busy="true"] { cursor: progress; }\n`;
}

function serverRouteTemplate(basePath) {
  return header('routes/frontend.js') + `import Router from '../src/routes/http/Router.js';\n\nRouter.get('${basePath}', (_req, res) => res.render('frontend.index'));\nRouter.get('${basePath}/*path', (_req, res) => res.render('frontend.index'));\n`;
}

function smokeTestTemplate() {
  return header('tests/frontend/frontend-smoke.test.js') + `import test from 'node:test';\nimport assert from 'node:assert/strict';\n\ntest('frontend architecture smoke contract', () => {\n  assert.equal(typeof globalThis, 'object');\n});\n`;
}
