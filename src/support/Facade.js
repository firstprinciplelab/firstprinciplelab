'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';
import { inspect } from 'node:util';
import {
  FacadeApplicationUnavailableError,
  FacadeContractError,
  FacadeFakeError,
  FacadeResolutionError,
  FacadeRootNotFoundError,
} from './errors/SupportError.js';
import { defaultFacadeRegistry } from './registries/FacadeRegistry.js';
import { isMissingResolutionError, safeResolveAsync } from './safe.js';

const FACADE_META = Symbol.for('rawnode.support.facade.meta');
const INSPECT = Symbol.for('nodejs.util.inspect.custom');
const applicationContext = new AsyncLocalStorage();
const runtimes = new WeakMap();
const applicationOverrides = new WeakMap();
const applicationRoots = new WeakMap();
const boundMethods = new WeakMap();
let globalApplication = null;
const applicationOrder = [];

function facadeMeta(target) {
  return target?.[FACADE_META] || defaultFacadeRegistry.get(target) || null;
}
function facadeKey(target) { return facadeMeta(target)?.name || target?.facadeName || target?.name || 'Facade'; }
function store() { return applicationContext.getStore() || null; }
function runtimeFor(app) { return app && (runtimes.get(app) || null); }
function mapFor(weakMap, app) { let map = weakMap.get(app); if (!map) { map = new Map(); weakMap.set(app, map); } return map; }
function rememberApplication(app) {
  if (!app || (typeof app !== 'object' && typeof app !== 'function')) return;
  for (let index = applicationOrder.length - 1; index >= 0; index--) {
    const current = applicationOrder[index]?.deref?.();
    if (!current || current === app) applicationOrder.splice(index, 1);
  }
  applicationOrder.push(new WeakRef(app));
}
function forgetApplication(app = undefined) {
  if (app === undefined) { applicationOrder.length = 0; return null; }
  for (let index = applicationOrder.length - 1; index >= 0; index--) {
    const current = applicationOrder[index]?.deref?.();
    if (!current || current === app) applicationOrder.splice(index, 1);
  }
  for (let index = applicationOrder.length - 1; index >= 0; index--) {
    const current = applicationOrder[index]?.deref?.();
    if (current) return current;
    applicationOrder.splice(index, 1);
  }
  return null;
}
function globalFallbackAllowed(app) {
  return runtimeFor(app)?.configuration?.profile?.facade?.globalApplicationFallback !== false;
}

function resolveWith(application, accessor) {
  let lastError = null;
  for (const target of [application, application?.container]) {
    if (!target) continue;
    for (const method of ['tryResolve', 'resolve', 'make', 'get']) {
      if (typeof target[method] !== 'function') continue;
      try {
        const value = target[method](accessor);
        if (value !== undefined && value !== null) return { value, accessor };
      } catch (error) {
        lastError = error;
        if (!isMissingResolutionError(error)) throw error;
      }
    }
  }
  return { value: null, accessor, error: lastError };
}

async function resolveWithAsync(application, accessor, options = {}) {
  try {
    const value = await safeResolveAsync(application, accessor, null, options);
    return { value, accessor };
  } catch (error) {
    return { value: null, accessor, error };
  }
}

function validateRoot(root, descriptor) {
  if (!root || !descriptor?.requiredMethods?.length) return root;
  const missing = descriptor.requiredMethods.filter((method) => typeof root?.[method] !== 'function');
  if (missing.length) {
    throw new FacadeContractError(`Facade root '${descriptor.name}' does not satisfy its declared contract.`, {
      code: 'SUPPORT_FACADE_ROOT_CONTRACT_INVALID',
      details: { facade: descriptor.name, missing },
    });
  }
  return root;
}

function cachedBound(root, property, value, enabled = true) {
  if (!enabled) return value.bind(root);
  let methods = boundMethods.get(root);
  if (!methods) { methods = new Map(); boundMethods.set(root, methods); }
  const current = methods.get(property);
  if (current?.source === value) return current.bound;
  const bound = value.bind(root);
  methods.set(property, { source: value, bound });
  return bound;
}

function createSpy(root, options = {}) {
  if (!root || (typeof root !== 'object' && typeof root !== 'function')) throw new FacadeFakeError('Facade.spy() requires an object or function root.');
  const calls = [];
  const overrides = new Map();
  let proxy;
  proxy = new Proxy(root, {
    get(target, property, receiver) {
      if (property === '__rawnodeFacadeSpy') return true;
      if (property === 'calls') return calls;
      if (property === 'called') return (name) => calls.some((entry) => entry.method === String(name));
      if (property === 'callCount') return (name) => calls.filter((entry) => entry.method === String(name)).length;
      if (property === 'reset') return () => { calls.length = 0; overrides.clear(); return proxy; };
      if (overrides.has(property)) return overrides.get(property);
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') return value;
      return function facadeSpyMethod(...args) {
        const record = { method: String(property), args, at: Date.now(), result: undefined, error: null };
        calls.push(record);
        if (calls.length > (options.maxCalls || 10_000)) calls.shift();
        try {
          // Compatibility requires writes made through the spy to participate in
          // subsequent method calls. Methods that directly use private fields are
          // brand-sensitive, so auto mode invokes those against the original root.
          const source = Function.prototype.toString.call(value);
          const privateFieldSensitive = /#[A-Za-z_$][\w$]*/.test(source);
          const receiver = options.proxyThis === false || (options.proxyThis !== true && privateFieldSensitive)
            ? target
            : proxy;
          record.result = value.apply(receiver, args);
          if (record.result && typeof record.result.then === 'function') {
            return Promise.resolve(record.result).catch((error) => { record.error = error; throw error; });
          }
          return record.result;
        } catch (error) { record.error = error; throw error; }
      };
    },
    set(target, property, value) {
      if (options.passthroughWrites === true) return Reflect.set(target, property, value, target);
      overrides.set(property, value);
      return true;
    },
  });
  return proxy;
}

export class Facade {
  static app = null;

  static setApplication(app) {
    this.app = app;
    Facade.app = app;
    globalApplication = app;
    rememberApplication(app);
    return app;
  }

  static clearApplication(app = undefined) {
    const replacement = forgetApplication(app);
    if (app === undefined) {
      this.app = null;
      Facade.app = null;
      globalApplication = null;
    } else {
      if (this !== Facade && Object.prototype.hasOwnProperty.call(this, 'app') && this.app === app) this.app = null;
      if (Facade.app === app) Facade.app = replacement;
      if (globalApplication === app) globalApplication = replacement;
    }
    if (app && (typeof app === 'object' || typeof app === 'function')) {
      runtimes.delete(app);
      applicationOverrides.delete(app);
      applicationRoots.delete(app);
    }
    return true;
  }

  static attachRuntime(app, runtime) {
    if (!app || (typeof app !== 'object' && typeof app !== 'function')) throw new TypeError('Facade.attachRuntime(app, runtime) requires an application object.');
    runtimes.set(app, runtime || null);
    return runtime;
  }

  static detachRuntime(app) { if (app) runtimes.delete(app); }

  static getApplication() {
    const active = store()?.app || null;
    if (active) return active;
    const explicit = Object.prototype.hasOwnProperty.call(this, 'app') && this !== Facade ? this.app : null;
    const candidate = explicit || Facade.app || globalApplication || null;
    return candidate && globalFallbackAllowed(candidate) ? candidate : null;
  }

  static runWithApplication(app, callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('Facade.runWithApplication(app, callback) requires a function.');
    const parent = store();
    const context = {
      app,
      parent,
      metadata: Object.freeze({ ...(parent?.metadata || {}), ...(options.metadata || {}) }),
      overrides: options.inheritOverrides === false ? new Map() : new Map(parent?.overrides || []),
      roots: new Map(),
    };
    return applicationContext.run(context, callback);
  }

  static async runWithApplicationAsync(app, callback, options = {}) {
    return await this.runWithApplication(app, async () => await callback(), options);
  }

  static withApplication(app, callback, options = {}) { return this.runWithApplication(app, callback, options); }

  static runWithFacades(overrides, callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('Facade.runWithFacades(overrides, callback) requires a callback.');
    const app = options.app || this.getApplication();
    if (!app) throw new FacadeApplicationUnavailableError();
    const parent = store();
    const map = new Map(parent?.overrides || []);
    for (const [key, value] of Object.entries(overrides || {})) map.set(String(key), { value, fake: options.fake !== false });
    return applicationContext.run({ app, parent, metadata: Object.freeze({ ...(parent?.metadata || {}), ...(options.metadata || {}) }), overrides: map, roots: new Map() }, callback);
  }

  static getAccessor() { throw new FacadeContractError('Facade does not implement getAccessor method.'); }
  static getAccessors() {
    const descriptor = facadeMeta(this);
    if (descriptor?.accessors?.length) return [...descriptor.accessors];
    const accessor = this.getAccessor();
    return Array.isArray(accessor) ? accessor : [accessor];
  }
  static accessor() { return this.getAccessors()[0]; }
  static accessors() { return this.getAccessors(); }
  static descriptor() { return facadeMeta(this); }

  static resolveFacadeInstance(options = {}) {
    const application = options.app || this.getApplication();
    if (!application) throw new FacadeApplicationUnavailableError({ details: { facade: facadeKey(this) } });
    const key = facadeKey(this);
    const active = store();
    const contextual = active?.overrides?.get(key);
    if (contextual) return contextual.value;
    const scoped = applicationOverrides.get(application)?.get(key);
    if (scoped) return scoped.value;

    const descriptor = facadeMeta(this);
    const runtime = runtimeFor(application);
    const cachePolicy = options.cache || descriptor?.cache || 'none';
    const contextCache = active?.roots;
    const appCache = mapFor(applicationRoots, application);
    if (cachePolicy === 'context' && contextCache?.has(key)) return contextCache.get(key);
    if (cachePolicy === 'application' && appCache.has(key)) return appCache.get(key);

    const accessors = this.getAccessors();
    let lastError = null;
    for (const accessor of accessors) {
      try {
        const resolved = resolveWith(application, accessor);
        lastError = resolved.error || lastError;
        if (resolved.value == null) continue;
        const root = validateRoot(resolved.value, descriptor);
        if (cachePolicy === 'context') contextCache?.set(key, root);
        if (cachePolicy === 'application') appCache.set(key, root);
        runtime?.metrics?.increment?.('facade_resolutions_total', { facade: key, accessor: String(accessor), result: accessor === accessors[0] ? 'primary' : 'fallback' });
        if (accessor !== accessors[0]) runtime?.recorder?.record?.('facade:fallback', { facade: key, accessor: String(accessor), primary: String(accessors[0]) });
        return root;
      } catch (error) {
        lastError = error;
        if (!isMissingResolutionError(error)) {
          runtime?.metrics?.increment?.('facade_resolution_errors_total', { facade: key });
          throw new FacadeResolutionError(`Facade '${key}' failed while resolving accessor '${String(accessor)}'.`, { cause: error, details: { facade: key, accessor: String(accessor) } });
        }
      }
    }
    runtime?.metrics?.increment?.('facade_missing_total', { facade: key });
    throw new FacadeRootNotFoundError(accessors, { cause: lastError, details: { facade: key } });
  }

  static async resolveFacadeInstanceAsync(options = {}) {
    const application = options.app || this.getApplication();
    if (!application) throw new FacadeApplicationUnavailableError({ details: { facade: facadeKey(this) } });
    const key = facadeKey(this);
    const active = store();
    const contextual = active?.overrides?.get(key);
    if (contextual) return contextual.value;
    const scoped = applicationOverrides.get(application)?.get(key);
    if (scoped) return scoped.value;
    const descriptor = facadeMeta(this);
    const accessors = this.getAccessors();
    let lastError = null;
    for (const accessor of accessors) {
      const resolved = await resolveWithAsync(application, accessor, options);
      lastError = resolved.error || lastError;
      if (resolved.error && !isMissingResolutionError(resolved.error)) {
        throw new FacadeResolutionError(`Facade '${key}' failed while resolving accessor '${String(accessor)}'.`, {
          cause: resolved.error,
          details: { facade: key, accessor: String(accessor) },
        });
      }
      if (resolved.value != null) return validateRoot(resolved.value, descriptor);
    }
    throw new FacadeRootNotFoundError(accessors, { cause: lastError, details: { facade: key } });
  }

  static getFacadeRoot(options = {}) { return this.resolveFacadeInstance(options); }
  static isResolved() { try { return this.resolveFacadeInstance() != null; } catch { return false; } }

  static swap(instance, options = {}) {
    const app = options.app || this.getApplication();
    if (!app) throw new FacadeApplicationUnavailableError();
    const key = facadeKey(this);
    const active = store();
    const record = { value: instance, fake: options.fake === true, installedAt: Date.now() };
    if (active && active.app === app) {
      const previous = active.overrides.get(key)?.value;
      active.overrides.set(key, record);
      runtimeFor(app)?.metrics?.increment?.('facade_swaps_total', { facade: key, scope: 'context' });
      return previous;
    }
    const profile = runtimeFor(app)?.configuration?.profile;
    if (profile?.facade?.fakeScope === 'context-only' && options.force !== true) {
      throw new FacadeFakeError(`Facade '${key}' can only be swapped inside an active facade context.`, { details: { facade: key } });
    }
    const map = mapFor(applicationOverrides, app);
    const previous = map.get(key)?.value;
    map.set(key, record);
    runtimeFor(app)?.metrics?.increment?.('facade_swaps_total', { facade: key, scope: 'application' });
    return previous;
  }

  static restore(options = {}) {
    const app = options.app || this.getApplication();
    if (!app) return false;
    const key = facadeKey(this);
    const active = store();
    if (active?.overrides?.has(key)) return active.overrides.delete(key);
    return applicationOverrides.get(app)?.delete(key) || false;
  }

  static fake(instance = undefined, options = {}) {
    const root = instance === undefined ? createSpy(this.resolveFacadeInstance(), options) : instance;
    this.swap(root, { ...options, fake: true });
    return root;
  }
  static spy(options = {}) { const proxy = createSpy(this.resolveFacadeInstance(), options); this.swap(proxy, { ...options, fake: true }); return proxy; }
  static isFake(options = {}) {
    const app = options.app || this.getApplication();
    if (!app) return false;
    const key = facadeKey(this);
    return store()?.overrides?.get(key)?.fake === true || applicationOverrides.get(app)?.get(key)?.fake === true;
  }
  static partialMock(overrides = {}, options = {}) {
    const root = this.resolveFacadeInstance();
    const proxy = new Proxy(root, { get(target, property) { return Object.prototype.hasOwnProperty.call(overrides, property) ? overrides[property] : Reflect.get(target, property, target); } });
    this.swap(proxy, { ...options, fake: true });
    return proxy;
  }
  static resolved(callback) { if (typeof callback !== 'function') throw new TypeError('Facade.resolved(callback) requires a callback.'); return callback(this.resolveFacadeInstance()); }
  static clearResolvedInstance(options = {}) {
    const app = options.app || this.getApplication();
    if (!app) return false;
    const key = facadeKey(this);
    const contextual = store()?.roots?.delete(key) || false;
    const application = applicationRoots.get(app)?.delete(key) || false;
    return contextual || application;
  }
  static clearResolvedInstances(options = {}) {
    store()?.roots?.clear();
    const app = options.app || this.getApplication();
    applicationRoots.get(app)?.clear();
    return true;
  }
  static diagnostics() {
    const app = this.getApplication();
    const key = facadeKey(this);
    const descriptor = facadeMeta(this);
    return Object.freeze({
      facade: key,
      accessors: Object.freeze(this.getAccessors()),
      application: app ? app.constructor?.name || 'Application' : null,
      contextual: store()?.app === app,
      fake: this.isFake({ app }),
      resolved: this.isResolved(),
      descriptor: descriptor ? { ...descriptor, target: descriptor.target?.name || null } : null,
    });
  }
}

const FacadeHandler = {
  get(target, property, receiver) {
    if (property === 'then' && !Reflect.has(target, property)) return undefined;
    if (property === Symbol.toStringTag && !Reflect.has(target, property)) return 'RawNodeFacade';
    if (property === INSPECT && !Reflect.has(target, property)) return () => `RawNodeFacade<${facadeKey(target)}>`;
    if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);
    const instance = target.resolveFacadeInstance();
    const value = Reflect.get(instance, property, instance);
    if (typeof value !== 'function') return value;
    const enabled = runtimeFor(target.getApplication())?.configuration?.get?.('facade.methodCache', true) !== false;
    return cachedBound(instance, property, value, enabled);
  },
  set(target, property, value, receiver) {
    if (Reflect.has(target, property)) return Reflect.set(target, property, value, receiver);
    const instance = target.resolveFacadeInstance();
    return Reflect.set(instance, property, value, instance);
  },
  has(target, property) {
    if (Reflect.has(target, property)) return true;
    if (property === 'then') return false;
    const instance = target.resolveFacadeInstance();
    return property in instance;
  },
  deleteProperty(target, property) {
    if (Reflect.has(target, property)) return false;
    return Reflect.deleteProperty(target.resolveFacadeInstance(), property);
  },
  ownKeys(target) {
    try { return [...new Set([...Reflect.ownKeys(target), ...Reflect.ownKeys(target.resolveFacadeInstance())])]; }
    catch { return Reflect.ownKeys(target); }
  },
  getOwnPropertyDescriptor(target, property) {
    const own = Reflect.getOwnPropertyDescriptor(target, property);
    if (own) return own;
    try {
      const descriptor = Reflect.getOwnPropertyDescriptor(target.resolveFacadeInstance(), property);
      return descriptor ? { ...descriptor, configurable: true } : undefined;
    } catch { return undefined; }
  },
};

export function createFacade(FacadeClass, options = {}) {
  if (typeof FacadeClass !== 'function' || !(FacadeClass.prototype instanceof Facade || FacadeClass === Facade)) {
    throw new FacadeContractError('createFacade() requires a Facade subclass.');
  }
  const name = String(options.name || FacadeClass.facadeName || FacadeClass.name.replace(/Facade$/, '') || 'Facade');
  const accessors = options.accessors || options.accessor || (() => {
    try { return FacadeClass.getAccessor(); } catch { return []; }
  })();
  Object.defineProperty(FacadeClass, FACADE_META, {
    configurable: false,
    enumerable: false,
    writable: false,
    value: Object.freeze({
      name,
      accessors: Object.freeze((Array.isArray(accessors) ? accessors : [accessors]).map(String).filter(Boolean)),
      owner: options.owner || 'support',
      cache: options.cache || 'none',
      requiredMethods: Object.freeze([...(options.requiredMethods || [])]),
      aliases: Object.freeze([...(options.aliases || [])]),
      metadata: Object.freeze({ ...(options.metadata || {}) }),
    }),
  });
  const proxy = new Proxy(FacadeClass, FacadeHandler);
  defaultFacadeRegistry.register(name, { ...FacadeClass[FACADE_META], target: proxy }, { replace: options.replace === true });
  return proxy;
}

export function defineFacade(name, accessors, options = {}) {
  class ServiceFacade extends Facade {
    static getAccessor() { return Array.isArray(accessors) ? accessors[0] : accessors; }
  }
  Object.defineProperty(ServiceFacade, 'name', { value: `${String(name)}Facade` });
  return createFacade(ServiceFacade, { ...options, name, accessors });
}

export const runWithFacadeApplication = (app, callback, options = {}) => Facade.runWithApplication(app, callback, options);
export const runWithFacades = (overrides, callback, options = {}) => Facade.runWithFacades(overrides, callback, options);
export const getFacadeApplication = () => Facade.getApplication();
export const FACADE_METADATA = FACADE_META;
export const inspectFacade = (facade) => inspect(facade);

export default Facade;
