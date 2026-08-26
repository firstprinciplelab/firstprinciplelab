import { SdspaLifecycleError } from '../support/errors.js';
import { withTimeout } from '../support/async.js';

export class IntegrationManager {
  constructor(options = {}) {
    this.assetRuntime = options.assetRuntime;
    this.document = options.document || document;
    this.integrations = new Map();
    this.active = null;
    this.sequence = 0;
    this.metrics = { moduleMounts: 0, moduleUnmounts: 0, integrationActivations: 0, integrationDeactivations: 0, failures: 0 };
    this._registerBuiltins();
  }

  register(name, adapter) {
    if (!name || !adapter) throw new TypeError('SDSPA integration requires a name and adapter.');
    this.integrations.set(String(name), adapter);
    return this;
  }

  async prepare(page, options = {}) {
    const modules = orderModules(page.modules || []);
    const namespaces = new Map();
    for (const descriptor of modules) {
      try {
        const namespace = await this.assetRuntime.importModule(descriptor.specifier, { timeoutMs: descriptor.timeoutMs, signal: options.signal });
        namespaces.set(descriptor.id, namespace);
      } catch (error) {
        if (descriptor.required !== false) throw new SdspaLifecycleError(`Required page module '${descriptor.specifier}' failed to import.`, {
          cause: error,
          code: 'SDSPA_PAGE_MODULE_IMPORT_FAILED',
          navigationId: page.navigationId,
          details: { id: descriptor.id, specifier: descriptor.specifier },
        });
      }
    }
    return { page, modules, namespaces, preparedAt: performance.now() };
  }

  async deactivate(active = this.active, context = {}) {
    if (!active || active.deactivated) return active;
    active.deactivated = true;
    const errors = [];
    for (const record of [...active.modules].reverse()) {
      if (record.unmounted) continue;
      record.unmounted = true;
      try {
        if (typeof record.cleanup === 'function') await record.cleanup({ ...context, page: active.page });
        else if (record.cleanup && typeof record.cleanup.dispose === 'function') await record.cleanup.dispose({ ...context, page: active.page });
        else if (record.unmount) await withTimeout(record.unmount({ ...record.context, ...context, page: active.page }), record.descriptor.timeoutMs, { code: 'SDSPA_PAGE_MODULE_UNMOUNT_TIMEOUT' });
        this.metrics.moduleUnmounts++;
      } catch (error) { errors.push(error); }
    }
    for (const record of [...active.integrations].reverse()) {
      if (record.deactivated) continue;
      record.deactivated = true;
      try {
        if (typeof record.cleanup === 'function') await record.cleanup(context);
        else if (record.adapter?.deactivate) await record.adapter.deactivate({ ...context, page: active.page, state: record.state });
        this.metrics.integrationDeactivations++;
      } catch (error) { errors.push(error); }
    }
    if (this.active === active) this.active = null;
    if (errors.length) {
      const failure = new SdspaLifecycleError('One or more SDSPA page teardown hooks failed.', { code: 'SDSPA_PAGE_UNMOUNT_FAILED', details: { errors: errors.map(serializeError) } });
      failure.errors = errors;
      throw failure;
    }
    return active;
  }

  async activate(page, prepared, context = {}) {
    const active = {
      id: `activation-${++this.sequence}`,
      page,
      modules: [],
      integrations: [],
      activatedAt: performance.now(),
      deactivated: false,
    };
    try {
      for (const descriptor of prepared.modules) {
        const namespace = prepared.namespaces.get(descriptor.id);
        if (!namespace) continue;
        const mount = resolveHook(namespace, descriptor.mount, 'mount');
        const unmount = resolveHook(namespace, descriptor.unmount, 'unmount');
        const moduleContext = this._context(page, descriptor, context);
        let cleanup = null;
        if (mount) {
          cleanup = await withTimeout(mount(moduleContext), descriptor.timeoutMs, { code: 'SDSPA_PAGE_MODULE_MOUNT_TIMEOUT' });
          this.metrics.moduleMounts++;
        }
        active.modules.push({ descriptor, namespace, mount, unmount, cleanup, context: moduleContext, unmounted: false });
      }
      for (const [name, adapter] of this.integrations) {
        if (typeof adapter.shouldActivate === 'function' && !await adapter.shouldActivate({ page, ...context })) continue;
        const state = adapter.activate ? await adapter.activate({ page, ...context }) : null;
        active.integrations.push({ name, adapter, state, cleanup: typeof state === 'function' ? state : null, deactivated: false });
        this.metrics.integrationActivations++;
      }
      this.active = active;
      return active;
    } catch (error) {
      this.metrics.failures++;
      try { await this.deactivate(active, context); } catch {}
      throw error instanceof SdspaLifecycleError ? error : new SdspaLifecycleError('SDSPA page activation failed.', {
        cause: error,
        code: 'SDSPA_PAGE_ACTIVATION_FAILED',
        navigationId: page.navigationId,
      });
    }
  }

  async restore(page, context = {}) {
    const prepared = await this.prepare(page, context);
    return await this.activate(page, prepared, { ...context, restoring: true });
  }

  _context(page, descriptor, context) {
    return {
      ...context,
      page,
      descriptor,
      root: this.document.querySelector(page.layout.pageTarget || '#app'),
      layoutRoot: this.document.querySelector(page.layout.target || '#rn-layout'),
      state: page.state || {},
      props: descriptor.props || {},
      navigationId: page.navigationId,
    };
  }

  _registerBuiltins() {
    this.register('reactive', createOptionalAdapter({
      globalNames: ['RawNodeReactive', 'rawnodeReactive'],
      specifiers: ['#reactive'],
      activateNames: ['activate', 'boot', 'scan', 'hydrate'],
      deactivateNames: ['deactivate', 'destroy', 'unmount'],
      owner: 'reactive',
    }));
    this.register('live', createOptionalAdapter({
      globalNames: ['RawNodeLive', 'rawnodeLive'],
      specifiers: ['#live'],
      activateNames: ['activatePage', 'activate', 'scan', 'boot'],
      deactivateNames: ['deactivatePage', 'deactivate'],
      beforeActivate(api) {
        try {
          api.disableSpaNavigation?.('sdspa');
          api.setNavigationOwner?.('sdspa');
          globalThis.__RAWNODE_LIVE_SPA_OWNER__ = 'sdspa';
        } catch {}
      },
      owner: 'live',
    }));
    this.register('editor', createOptionalAdapter({
      globalNames: ['RawNodeEditor', 'rawnodeEditor'],
      specifiers: ['#editor'],
      activateNames: ['activatePage', 'activate', 'scan'],
      deactivateNames: ['deactivatePage', 'deactivate'],
      owner: 'editor',
    }));
  }

  snapshot() {
    return {
      active: this.active ? { id: this.active.id, pageId: this.active.page.id, modules: this.active.modules.map((record) => record.descriptor.id), integrations: this.active.integrations.map((record) => record.name), deactivated: this.active.deactivated } : null,
      integrations: [...this.integrations.keys()],
      metrics: { ...this.metrics },
    };
  }
}

function resolveHook(namespace, requested, fallback) {
  if (requested === null || requested === false) return null;
  const name = requested || fallback;
  if (typeof namespace?.[name] === 'function') return namespace[name].bind(namespace);
  if (typeof namespace?.default?.[name] === 'function') return namespace.default[name].bind(namespace.default);
  if (name === 'mount' && typeof namespace?.default === 'function') return namespace.default;
  return null;
}

function orderModules(modules) {
  const byId = new Map(modules.map((module) => [module.id, module]));
  const output = [];
  const permanent = new Set();
  const temporary = new Set();
  const visit = (module) => {
    if (permanent.has(module.id)) return;
    if (temporary.has(module.id)) throw new SdspaLifecycleError(`Circular page-module dependency at '${module.id}'.`, { code: 'SDSPA_PAGE_MODULE_DEPENDENCY_CYCLE' });
    temporary.add(module.id);
    for (const dependency of module.dependencies || []) {
      const candidate = byId.get(dependency);
      if (!candidate) throw new SdspaLifecycleError(`Missing page-module dependency '${dependency}' for '${module.id}'.`, { code: 'SDSPA_PAGE_MODULE_DEPENDENCY_MISSING' });
      visit(candidate);
    }
    temporary.delete(module.id);
    permanent.add(module.id);
    output.push(module);
  };
  for (const module of modules) visit(module);
  return output;
}

function createOptionalAdapter(definition) {
  let apiPromise = null;
  const discover = async () => {
    if (apiPromise) return apiPromise;
    apiPromise = (async () => {
      for (const name of definition.globalNames || []) if (globalThis[name]) return globalThis[name];
      for (const specifier of definition.specifiers || []) {
        try { const module = await import(specifier); return module.default || module; } catch {}
      }
      return null;
    })();
    return apiPromise;
  };
  return {
    async shouldActivate({ page }) {
      if (page.meta?.integrations?.[definition.owner] === false) return false;
      return Boolean(await discover());
    },
    async activate(context) {
      const api = await discover();
      if (!api) return null;
      definition.beforeActivate?.(api, context);
      for (const name of definition.activateNames || []) {
        if (typeof api[name] === 'function') return await api[name](context.root, context);
      }
      return null;
    },
    async deactivate(context) {
      const api = await discover();
      if (!api) return;
      for (const name of definition.deactivateNames || []) if (typeof api[name] === 'function') return await api[name](context.root, context);
    },
  };
}

function serializeError(error) { return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) }; }

export default IntegrationManager;
