'use strict';

// src/router/index.js

import { performance } from 'node:perf_hooks';
import { RouteTrie } from './trie.js';
import { PrefixTrie } from './prefix-trie.js';
import { RequestTimeoutError, ConfigurationError } from '../errors/HttpError.js';

const METHODS = Object.freeze(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']);
const ALLOW_ORDER = Object.freeze(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const NEXT_ROUTE = 'route';
const NEXT_ROUTER = 'router';
const UUID_PATTERN = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}';

function normalizeMountPath(value) {
  if (value == null || value === '') return '/';
  let path = String(value);
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/{2,}/g, '/');
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return path;
}

function joinPath(prefix, path) {
  const left = normalizeMountPath(prefix || '/');
  const right = normalizeMountPath(path || '/');
  if (left === '/') return right;
  if (right === '/') return left;
  return `${left}${right}`;
}

function isPromiseLike(value) {
  return value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
}

function isRouterLike(value) {
  return typeof value === 'function' && typeof value.handle === 'function';
}

function flattenHandlers(values, output = []) {
  for (const value of values) {
    if (Array.isArray(value) && !(value.length === 2 && (typeof value[1] === 'string' || typeof value[1] === 'symbol'))) flattenHandlers(value, output);
    else if (value != null) output.push(value);
  }
  return output;
}

function handlerArity(handler) {
  if (typeof handler === 'function') return handler.length;
  if (handler && typeof handler.handle === 'function') return handler.handle.length;
  if (handler && typeof handler === 'object' && handler.error === true) return 4;
  if (Array.isArray(handler) && handler.length === 2) {
    const fn = handler[0]?.[handler[1]];
    return typeof fn === 'function' ? fn.length : 0;
  }
  return 0;
}

function mergeParams(parent, child) {
  const base = parent && typeof parent === 'object' ? parent : null;
  const out = Object.create(base);
  for (const key of Object.keys(child || {})) out[key] = child[key];
  return out;
}

function compileConstraint(rule) {
  if (typeof rule === 'function') return rule;
  if (rule instanceof RegExp) {
    const flags = rule.flags.replace(/[gy]/g, '');
    const expression = new RegExp(rule.source, flags);
    return (value) => expression.test(String(value));
  }
  const expression = new RegExp(`^(?:${String(rule)})$`);
  return (value) => expression.test(String(value));
}

function compileDomain(pattern) {
  if (!pattern) return null;

  if (pattern instanceof RegExp) {
    const flags = pattern.flags.replace(/[gy]/g, '');
    const expression = new RegExp(pattern.source, flags);
    return (host) => expression.test(String(host || '')) ? Object.create(null) : null;
  }

  if (typeof pattern === 'function') {
    return (host, req) => {
      const result = pattern(host, req);
      if (isPromiseLike(result)) return result;
      if (!result) return null;
      return result === true ? Object.create(null) : result;
    };
  }

  const source = String(pattern).trim().toLowerCase();
  if (!source) return null;
  const labels = source.split('.');
  const keys = [];
  const parts = [];

  for (let index = 0; index < labels.length; index++) {
    const label = labels[index];
    if (label === '*' && index === 0) {
      parts.push('(?:[^.]+\\.)+');
      continue;
    }
    const parameter = /^\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(label);
    if (parameter) {
      keys.push(parameter[1]);
      parts.push('([^.]+)');
    } else {
      parts.push(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    }
    if (index < labels.length - 1) parts.push('\\.');
  }

  const expression = new RegExp(`^${parts.join('')}$`, 'i');
  return (host) => {
    const match = expression.exec(String(host || '').toLowerCase());
    if (!match) return null;
    const params = Object.create(null);
    for (let index = 0; index < keys.length; index++) params[keys[index]] = decodeURIComponent(match[index + 1]);
    return params;
  };
}


function buildUrl(pathPattern, params = {}, query = undefined) {
  let usedWildcard = false;
  const path = String(pathPattern).replace(/:([A-Za-z0-9_]+)/g, (_match, key) => {
    if (!Object.prototype.hasOwnProperty.call(params, key)) throw new ConfigurationError(`Missing route parameter [${key}]`, { code: 'ROUTE_PARAMETER_MISSING' });
    return encodeURIComponent(String(params[key]));
  }).replace(/\*/g, () => {
    const value = params[0] ?? params['0'] ?? params.wildcard;
    if (value == null) throw new ConfigurationError('Missing wildcard route parameter [0]', { code: 'ROUTE_PARAMETER_MISSING' });
    usedWildcard = true;
    return String(value).split('/').map(encodeURIComponent).join('/');
  });

  const remaining = { ...params };
  for (const key of Object.keys(params)) if (pathPattern.includes(`:${key}`)) delete remaining[key];
  if (usedWildcard) { delete remaining[0]; delete remaining['0']; delete remaining.wildcard; }
  const values = query === undefined ? remaining : query;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values || {})) {
    if (value == null) continue;
    if (Array.isArray(value)) for (const item of value) search.append(key, String(item));
    else search.set(key, String(value));
  }
  const suffix = search.toString();
  return suffix ? `${path}?${suffix}` : path;
}

class MiddlewareLayer {
  constructor({ order, path, fn, child, router }) {
    this.kind = 'mw';
    this.order = order;
    this.path = path;
    this.fn = fn || null;
    this.child = child || null;
    this.router = router;
    this.isRouter = !!child;
    this.mergeParams = !!child?._mergeParams;
    this.isErrorHandler = !child && handlerArity(fn) === 4;
  }
}

export class RouteLayer {
  constructor({ order, method, path, handlers, router, group = null }) {
    this.kind = 'route';
    this.order = order;
    this.method = method;
    this.path = path;
    this.handlers = handlers;
    this.middlewareStack = group?.middleware ? group.middleware.slice() : [];
    this.router = router;
    this.name = group?.name || null;
    this.meta = { ...(group?.meta || {}) };
    this.constraints = new Map(group?.where ? Object.entries(group.where) : []);
    this.domainConstraint = group?.domain ? compileDomain(group.domain) : null;
    this.domainPattern = group?.domain || null;
    this.versionValue = group?.version || null;
    this.timeoutMs = group?.timeoutMs || 0;
    this.tags = new Set(group?.tags || []);
    this.excludedMiddleware = new Set();
    this._compiledConstraints = null;
    this._compiledPipeline = null;
  }

  addMiddleware(...handlers) {
    this.middlewareStack.push(...flattenHandlers(handlers));
    this._compiledPipeline = null;
    return this;
  }

  where(name, rule) {
    this.constraints.set(String(name), rule);
    this._compiledConstraints = null;
    return this;
  }

  matchDetails(req, params) {
    let domainParams = null;
    if (this.domainConstraint) {
      const domainResult = this.domainConstraint(req.hostname || req.headers?.host || '', req);
      if (isPromiseLike(domainResult)) {
        this.router._diagnose({ type: 'async-domain-constraint', route: this.path });
        return { accepted: false, domainParams: null };
      }
      if (!domainResult) return { accepted: false, domainParams: null };
      domainParams = domainResult;
    }

    if (this.versionValue != null) {
      const requested = req.get?.('accept-version') || req.headers?.['accept-version'] || req.query?.version;
      if (requested == null && req.app?.settings?.['strict versions'] === true) {
        return { accepted: false, domainParams };
      }
      if (requested != null && String(requested) !== String(this.versionValue)) {
        return { accepted: false, domainParams };
      }
    }

    if (this.constraints.size) {
      if (!this._compiledConstraints) {
        this._compiledConstraints = Array.from(this.constraints, ([name, rule]) => [name, compileConstraint(rule)]);
      }
      for (const [name, test] of this._compiledConstraints) {
        const result = test(params?.[name], req, params);
        if (isPromiseLike(result)) {
          this.router._diagnose({ type: 'async-route-constraint', route: this.path, parameter: name });
          return { accepted: false, domainParams };
        }
        if (!result) return { accepted: false, domainParams };
      }
    }

    return { accepted: true, domainParams };
  }

  matches(req, params) {
    return this.matchDetails(req, params).accepted;
  }

  compile() {
    if (this.constraints.size && !this._compiledConstraints) {
      this._compiledConstraints = Array.from(this.constraints, ([name, rule]) => [name, compileConstraint(rule)]);
    }
    this._compiledPipeline = this.middlewareStack
      .filter((handler) => !this.excludedMiddleware.has(handler) && !this.excludedMiddleware.has(String(handler)))
      .concat(this.handlers);
    return this;
  }


  toJSON() {
    return {
      method: this.method,
      path: this.path,
      name: this.name,
      order: this.order,
      middleware: this.middlewareStack.map((entry) => typeof entry === 'function' ? (entry.name || 'anonymous') : String(entry)),
      constraints: Object.fromEntries(this.constraints),
      domain: this.domainPattern,
      version: this.versionValue,
      timeoutMs: this.timeoutMs,
      meta: { ...this.meta },
      tags: Array.from(this.tags),
    };
  }

  dispatch(req, res, outerNext, paramKeys) {
    const router = this.router;
    const routeHandlers = this._compiledPipeline || this.middlewareStack
      .filter((handler) => !this.excludedMiddleware.has(handler) && !this.excludedMiddleware.has(String(handler)))
      .concat(this.handlers);
    const keys = router._params.size > 0 && paramKeys?.length ? paramKeys : null;
    let phase = keys ? 'params' : 'handlers';
    let paramKeyIndex = 0;
    let paramFunctionIndex = 0;
    let currentParamFunctions = null;
    let handlerIndex = 0;
    let currentError = null;
    let completed = false;
    let running = false;
    let timer = null;

    const clearTimer = () => {
      if (!timer) return;
      clearTimeout(timer);
      timer = null;
    };

    const finish = (value) => {
      if (completed) return router._diagnose({ type: 'double-route-completion', route: this.path, value });
      completed = true;
      clearTimer();
      res.off?.('finish', clearTimer);
      res.off?.('close', clearTimer);
      return outerNext(value);
    };

    const reportLate = (error, handler) => {
      router._diagnose({ type: 'late-handler-error', route: this.path, handler: handler?.name || 'anonymous', error });
      req.app?._onLateError?.(error, req, res);
    };

    const invoke = (handler, args, autoContinue) => {
      let called = false;
      let synchronous = true;
      let syncValue;
      const next = (value) => {
        if (called) {
          router._diagnose({ type: 'double-next', route: this.path, handler: handler?.name || String(handler) });
          return;
        }
        called = true;
        if (synchronous) syncValue = value;
        else advance(value);
      };

      let fn;
      try {
        fn = router._resolveCallable(handler, req, res);
        const returned = fn(...args(next));
        if (isPromiseLike(returned)) {
          returned.then(() => {
            if (autoContinue && !called) next();
          }, (error) => {
            if (called) reportLate(error, fn);
            else next(error);
          });
        } else if (autoContinue && !called) {
          called = true;
          syncValue = undefined;
        }
      } catch (error) {
        if (called) reportLate(error, fn || handler);
        else { called = true; syncValue = error; }
      }
      synchronous = false;
      return { continued: called, value: syncValue };
    };

    const advance = (value) => {
      if (completed) return router._diagnose({ type: 'next-after-completion', route: this.path, value });
      if (value === NEXT_ROUTE || value === NEXT_ROUTER) return finish(value);
      if (phase === 'params' && value) return finish(value);
      currentError = value || null;
      run();
    };

    const run = () => {
      if (running || completed) return;
      running = true;
      while (!completed) {
        if (phase === 'params') {
          while (paramKeyIndex < keys.length) {
            const name = keys[paramKeyIndex];
            if (!currentParamFunctions) {
              currentParamFunctions = router._params.get(name) || null;
              paramFunctionIndex = 0;
            }
            if (!currentParamFunctions?.length) {
              currentParamFunctions = null;
              paramKeyIndex++;
              continue;
            }
            if (paramFunctionIndex >= currentParamFunctions.length) {
              currentParamFunctions = null;
              paramKeyIndex++;
              continue;
            }
            const handler = currentParamFunctions[paramFunctionIndex++];
            const nameValue = req.params?.[name];
            const outcome = invoke(handler, (next) => [req, res, next, nameValue, name], true);
            if (outcome.continued) {
              if (outcome.value === NEXT_ROUTE || outcome.value === NEXT_ROUTER || outcome.value) {
                running = false;
                return advance(outcome.value);
              }
              continue;
            }
            running = false;
            return;
          }
          phase = 'handlers';
        }

        let selected = null;
        while (handlerIndex < routeHandlers.length) {
          const candidate = routeHandlers[handlerIndex++];
          const arity = handlerArity(candidate);
          if (currentError ? arity === 4 : arity !== 4) { selected = candidate; break; }
        }
        if (!selected) {
          running = false;
          return finish(currentError);
        }

        const errorForHandler = currentError;
        const outcome = invoke(
          selected,
          (next) => errorForHandler ? [errorForHandler, req, res, next] : [req, res, next],
          false,
        );
        if (outcome.continued) {
          if (outcome.value === NEXT_ROUTE || outcome.value === NEXT_ROUTER) {
            running = false;
            return finish(outcome.value);
          }
          currentError = outcome.value || null;
          continue;
        }
        running = false;
        return;
      }
      running = false;
    };

    req.route = this;
    req.routeName = this.name;
    if (req.context) {
      req.context.route = this;
      req.context.routeName = this.name;
    }
    if (this.timeoutMs > 0) {
      res.once?.('finish', clearTimer);
      res.once?.('close', clearTimer);
      timer = setTimeout(() => {
        if (completed || res.writableEnded || res.destroyed) return clearTimer();
        const error = new RequestTimeoutError(`Route timed out after ${this.timeoutMs}ms`, {
          code: 'ROUTE_TIMEOUT',
          details: { route: this.name || this.path, timeoutMs: this.timeoutMs },
        });
        req.context?.abort?.(error);
        finish(error);
      }, this.timeoutMs);
      timer.unref?.();
    }

    const preHandler = req.app?._hooks?.compile?.('preHandler');
    if (preHandler) {
      Promise.resolve(preHandler(req, res, this)).then((result) => {
        if (result === false || res.writableEnded) return clearTimer();
        run();
      }, finish);
    } else {
      run();
    }
  }
}

export function Router(options = {}) {
  const router = function router(req, res, next) { return router.handle(req, res, next); };
  router._order = 0;
  router._mwTrie = new PrefixTrie();
  router._routeTrie = new RouteTrie();
  router._params = new Map();
  router._routes = [];
  router._routeSignatures = new Map();
  router._manifest = null;
  router._names = new Map();
  router._groups = [];
  router._lastRoute = null;
  router._frozen = false;
  router._mergeParams = options.mergeParams === true;
  router._middlewareAliases = new Map();
  router._handlerResolver = options.handlerResolver || null;
  router._diagnosticHandler = options.onDiagnostic || null;
  router._routerDiagnostics = [];
  router._diagnosticLimit = Math.max(0, Number(options.diagnosticLimit || 256));
  Object.setPrototypeOf(router, routerProto);
  // Function objects have an own string `name` property, which would shadow
  // the fluent router.name(...) method. The property is configurable, so expose
  // the bound fluent method while preserving the callable router contract.
  Object.defineProperty(router, 'name', { value: routerProto.name.bind(router), configurable: true });
  return router;
}

export const routerProto = {
  use(path, ...handlers) {
    this._assertMutable();
    if (typeof path === 'function' || isRouterLike(path) || (path && typeof path.handle === 'function')) {
      handlers.unshift(path);
      path = '/';
    }
    const group = this._currentGroup();
    const mountPath = joinPath(group?.prefix || '/', path);
    for (const handler of flattenHandlers(handlers)) {
      const child = isRouterLike(handler) ? handler : null;
      if (child && !child._app && this._app) child._app = this._app;
      this._mwTrie.add(mountPath, new MiddlewareLayer({ order: ++this._order, path: mountPath, fn: child ? null : handler, child, router: this }));
    }
    return this;
  },

  param(name, handler) {
    this._assertMutable();
    if (typeof handler !== 'function') throw new TypeError('router.param(name, handler) requires a function');
    const key = String(name);
    const list = this._params.get(key) || [];
    list.push(handler);
    this._params.set(key, list);
    return this;
  },

  route(path) {
    const router = this;
    const api = Object.create(null);
    for (const method of METHODS) {
      api[method.toLowerCase()] = (...handlers) => { router[method.toLowerCase()](path, ...handlers); return api; };
    }
    api.all = (...handlers) => { router.all(path, ...handlers); return api; };
    for (const method of ['name', 'middleware', 'withoutMiddleware', 'where', 'whereNumber', 'whereUuid', 'whereAlphaNumeric', 'domain', 'version', 'timeout', 'meta', 'tag']) {
      api[method] = (...args) => { router[method](...args); return api; };
    }
    return api;
  },

  all(path, ...handlers) { return this._addRoute('ALL', path, handlers); },
  get(path, ...handlers) { return this._addRoute('GET', path, handlers); },
  post(path, ...handlers) { return this._addRoute('POST', path, handlers); },
  put(path, ...handlers) { return this._addRoute('PUT', path, handlers); },
  patch(path, ...handlers) { return this._addRoute('PATCH', path, handlers); },
  delete(path, ...handlers) { return this._addRoute('DELETE', path, handlers); },
  options(path, ...handlers) { return this._addRoute('OPTIONS', path, handlers); },
  head(path, ...handlers) { return this._addRoute('HEAD', path, handlers); },

  _addRoute(method, path, handlers) {
    this._assertMutable();
    const group = this._currentGroup();
    const fullPath = joinPath(group?.prefix || '/', path);
    const flat = flattenHandlers(handlers);
    if (!flat.length) throw new TypeError(`Route ${method} ${fullPath} requires at least one handler`);
    const route = new RouteLayer({ order: ++this._order, method, path: fullPath, handlers: flat, router: this, group });
    this._routes.push(route);
    this._routeTrie.add(method, fullPath, route);
    this._lastRoute = route;
    this._manifest = null;
    if (route.name) this._registerRouteName(route.name, route);
    this._checkDuplicate(route);
    return this;
  },

  name(value) {
    const route = this._requireLastRoute('name');
    const group = this._currentGroup();
    const name = `${group?.namePrefix || ''}${String(value)}`;
    if (route.name && this._names.get(route.name) === route) this._names.delete(route.name);
    route.name = name;
    this._registerRouteName(name, route);
    return this;
  },

  middleware(...handlers) {
    this._requireLastRoute('middleware').addMiddleware(...handlers);
    return this;
  },

  withoutMiddleware(...handlers) {
    const route = this._requireLastRoute('withoutMiddleware');
    for (const handler of flattenHandlers(handlers)) {
      route.excludedMiddleware.add(handler);
      route.excludedMiddleware.add(String(handler));
    }
    route._compiledPipeline = null;
    return this;
  },

  where(name, rule) {
    const route = this._requireLastRoute('where');
    if (name && typeof name === 'object' && !(name instanceof RegExp)) {
      for (const [key, value] of Object.entries(name)) route.where(key, value);
    } else route.where(name, rule);
    return this;
  },
  whereNumber(name) { return this.where(name, '\\d+'); },
  whereUuid(name) { return this.where(name, UUID_PATTERN); },
  whereAlphaNumeric(name) { return this.where(name, '[A-Za-z0-9]+'); },

  domain(pattern) {
    const route = this._requireLastRoute('domain');
    route.domainPattern = pattern;
    route.domainConstraint = compileDomain(pattern);
    return this;
  },

  version(value) { this._requireLastRoute('version').versionValue = value; return this; },
  timeout(value) {
    const number = typeof value === 'string' && value.endsWith('s') ? Number.parseFloat(value) * 1000 : Number(value);
    this._requireLastRoute('timeout').timeoutMs = Math.max(0, Math.trunc(number || 0));
    return this;
  },
  meta(key, value) {
    const route = this._requireLastRoute('meta');
    if (key && typeof key === 'object') Object.assign(route.meta, key);
    else route.meta[String(key)] = value;
    return this;
  },
  tag(...values) { for (const value of values.flat()) this._requireLastRoute('tag').tags.add(String(value)); return this; },

  aliasMiddleware(name, handler) {
    this._assertMutable();
    if (typeof handler !== 'function' && !handler?.handle) throw new TypeError('Middleware alias must resolve to a function or handler object');
    this._middlewareAliases.set(String(name), handler);
    return this;
  },

  group(options, callback) {
    this._assertMutable();
    if (typeof options === 'function') { callback = options; options = {}; }
    if (typeof callback !== 'function') throw new TypeError('router.group(options, callback) requires a callback');
    const parent = this._currentGroup();
    const next = {
      prefix: joinPath(parent?.prefix || '/', options.prefix || '/'),
      namePrefix: `${parent?.namePrefix || ''}${options.name || options.as || ''}`,
      middleware: [...(parent?.middleware || []), ...flattenHandlers([options.middleware || []])],
      where: { ...(parent?.where || {}), ...(options.where || {}) },
      domain: options.domain ?? parent?.domain ?? null,
      version: options.version ?? parent?.version ?? null,
      timeoutMs: options.timeoutMs ?? options.timeout ?? parent?.timeoutMs ?? 0,
      meta: { ...(parent?.meta || {}), ...(options.meta || {}) },
      tags: [...(parent?.tags || []), ...(options.tags || [])],
    };
    this._groups.push(next);
    let result;
    try { result = callback(this); }
    catch (error) { this._groups.pop(); throw error; }
    if (isPromiseLike(result)) return result.finally(() => this._groups.pop()).then(() => this);
    this._groups.pop();
    return this;
  },

  prefix(prefix) { return new RouteGroupBuilder(this, { prefix }); },

  resource(uri, controller, options = {}) {
    const parameter = options.param || options.parameter || String(uri).split('/').filter(Boolean).pop()?.replace(/s$/, '') || 'id';
    const name = options.name || String(uri).replace(/^\//, '').replace(/\//g, '.');
    const only = options.only ? new Set(options.only) : null;
    const except = new Set(options.except || []);
    const allowed = (action) => (!only || only.has(action)) && !except.has(action);
    const handler = (method) => [controller, method];
    const routes = [];
    if (allowed('index')) routes.push(this.get(uri, handler('index')).name(`${name}.index`)._lastRoute);
    if (allowed('create')) routes.push(this.get(`${uri}/create`, handler('create')).name(`${name}.create`)._lastRoute);
    if (allowed('store')) routes.push(this.post(uri, handler('store')).name(`${name}.store`)._lastRoute);
    if (allowed('show')) routes.push(this.get(`${uri}/:${parameter}`, handler('show')).name(`${name}.show`)._lastRoute);
    if (allowed('edit')) routes.push(this.get(`${uri}/:${parameter}/edit`, handler('edit')).name(`${name}.edit`)._lastRoute);
    if (allowed('update')) {
      routes.push(this.put(`${uri}/:${parameter}`, handler('update')).name(`${name}.update`)._lastRoute);
      routes.push(this.patch(`${uri}/:${parameter}`, handler('update')).name(`${name}.update.patch`)._lastRoute);
    }
    if (allowed('destroy')) routes.push(this.delete(`${uri}/:${parameter}`, handler('destroy')).name(`${name}.destroy`)._lastRoute);
    return new ResourceRegistrar(this, routes);
  },

  apiResource(uri, controller, options = {}) {
    return this.resource(uri, controller, { ...options, except: [...new Set([...(options.except || []), 'create', 'edit'])] });
  },

  resources(definitions, options = {}) {
    const out = [];
    for (const [uri, controller] of Object.entries(definitions || {})) out.push(this.resource(uri, controller, options));
    return out;
  },

  redirect(from, to, status = 302) { return this.all(from, (_req, res) => res.redirect(status, to)); },
  view(path, viewName, data = {}) {
    return this.get(path, async (req, res, next) => {
      if (typeof res.render !== 'function') return next(new ConfigurationError('Response renderer is not configured', { code: 'VIEW_RENDERER_MISSING' }));
      return res.render(viewName, typeof data === 'function' ? await data(req) : data);
    });
  },
  fallback(...handlers) { return this.all('*', ...handlers); },

  routeByName(name) { return this._names.get(String(name)) || null; },
  url(name, params = {}, query = undefined) {
    const route = this.routeByName(name);
    if (!route) throw new ConfigurationError(`Named route [${name}] does not exist`, { code: 'ROUTE_NAME_NOT_FOUND' });
    return buildUrl(route.path, params, query);
  },

  routes() { return this._routes.slice(); },

  compileRoutes() {
    for (const route of this._routes) route.compile();
    const methodCounts = Object.create(null);
    for (const route of this._routes) methodCounts[route.method] = (methodCounts[route.method] || 0) + 1;
    this._manifest = deepFreezeManifest({
      schemaVersion: 1,
      routeCount: this._routes.length,
      namedRouteCount: this._names.size,
      methods: methodCounts,
      routes: this._routes.map((route) => route.toJSON()),
    });
    return this;
  },

  manifest() {
    if (!this._manifest) this.compileRoutes();
    return this._manifest;
  },

  /**
   * Return the methods that would match this request target after route
   * constraints (host, version, parameter rules) are applied. This powers
   * automatic OPTIONS and standards-compliant 405 responses in safe profiles.
   */
  allowedMethods(requestOrPath, request = null) {
    const req = requestOrPath && typeof requestOrPath === 'object'
      ? requestOrPath
      : (request || { headers: Object.create(null), query: Object.create(null), hostname: '' });
    const input = requestOrPath && typeof requestOrPath === 'object'
      ? (requestOrPath.url || requestOrPath.originalUrl || '/')
      : String(requestOrPath || '/');
    const queryIndex = input.indexOf('?');
    const pathname = (queryIndex === -1 ? input : input.slice(0, queryIndex)) || '/';
    const allowed = new Set();

    for (const method of METHODS) {
      const matches = this._routeTrie.matchAll(method, pathname);
      if (matches.some((match) => match.layer.matchDetails(req, match.params).accepted)) allowed.add(method);
    }
    if (allowed.has('GET')) allowed.add('HEAD');
    if (allowed.size > 0) allowed.add('OPTIONS');
    return ALLOW_ORDER.filter((method) => allowed.has(method));
  },

  printRoutes() {
    const rows = this._routes.map((route) => `${route.method.padEnd(7)} ${route.path.padEnd(40)} ${route.name || ''}`);
    return rows.join('\n');
  },

  explain(method, url) {
    const pathname = String(url || '/').split('?', 1)[0] || '/';
    const routes = this._routeTrie.matchAll(String(method || 'GET').toUpperCase(), pathname);
    const middleware = this._mwTrie.match(pathname);
    return {
      method: String(method || 'GET').toUpperCase(),
      pathname,
      middleware: middleware.map((match) => ({ order: match.layer.order, path: match.layer.path, matchLength: match.matchLen, params: match.params })),
      routes: routes.map((match) => {
        const details = match.layer.matchDetails({ headers: {}, query: {}, hostname: '' }, match.params);
        return { ...match.layer.toJSON(), params: match.params, accepted: details.accepted, domainParams: details.domainParams };
      }),
    };
  },

  freezeRoutes() {
    this.compileRoutes();
    this._frozen = true;
    for (const route of this._routes) Object.freeze(route.meta);
    return this;
  },
  unfreezeRoutes() { this._frozen = false; return this; },

  diagnostics() { return this._routerDiagnostics.slice(); },
  clearDiagnostics() { this._routerDiagnostics.length = 0; return this; },

  handle(req, res, out) {
    const method = String(req.method || 'GET').toUpperCase();
    const fullUrl = req.url || '/';
    const queryIndex = fullUrl.indexOf('?');
    const pathname = (queryIndex === -1 ? fullUrl : fullUrl.slice(0, queryIndex)) || '/';
    const suffix = queryIndex === -1 ? '' : fullUrl.slice(queryIndex);
    const measure = req.app?._metrics?.enabled === true;
    const matchStarted = measure ? performance.now() : 0;
    const middlewareMatches = this._mwTrie.match(pathname);
    const routeMatches = [];
    for (const match of this._routeTrie.matchAll(method, pathname)) {
      const details = match.layer.matchDetails(req, match.params);
      if (!details.accepted) continue;
      match.domainParams = details.domainParams;
      routeMatches.push(match);
    }
    if (measure) req.app._metrics.recordRouteMatch(performance.now() - matchStarted);
    return dispatchMerged(this, middlewareMatches, routeMatches, req, res, out, pathname, suffix);
  },

  _resolveCallable(handler, req, res) {
    let value = handler;
    if (value && typeof value === 'object' && !Array.isArray(value) && value.handler) value = value.handler;
    if (typeof value === 'string') {
      value = this._middlewareAliases.get(value) || this._app?._middlewareAliases?.get(value) || null;
      if (!value && typeof this._handlerResolver === 'function') value = this._handlerResolver(handler, req, res);
      if (!value && typeof req.app?.resolveHandler === 'function') value = req.app.resolveHandler(handler, req, res);
      if (!value) throw new ConfigurationError(`Unable to resolve handler [${handler}]`, { code: 'HANDLER_NOT_RESOLVED' });
    }
    if (Array.isArray(value) && value.length === 2) {
      let target = value[0];
      const method = value[1];
      if (typeof target === 'function' && /^class\s/.test(Function.prototype.toString.call(target))) {
        target = typeof req.app?.make === 'function' ? req.app.make(target) : new target(req.app);
      } else if (typeof target === 'string' && typeof req.app?.resolve === 'function') target = req.app.resolve(target);
      const fn = target?.[method];
      if (typeof fn !== 'function') throw new ConfigurationError(`Controller method [${String(method)}] is not callable`, { code: 'CONTROLLER_METHOD_NOT_FOUND' });
      return fn.bind(target);
    }
    if (value && typeof value.handle === 'function') return value.handle.bind(value);
    if (typeof value === 'function' && /^class\s/.test(Function.prototype.toString.call(value))) {
      const instance = typeof req.app?.make === 'function' ? req.app.make(value) : new value(req.app);
      if (typeof instance.handle !== 'function') throw new ConfigurationError(`Handler class [${value.name}] requires handle()`, { code: 'HANDLER_METHOD_MISSING' });
      return instance.handle.bind(instance);
    }
    if (typeof value !== 'function') throw new TypeError('Route or middleware handler must be callable');
    return value;
  },

  _currentGroup() { return this._groups[this._groups.length - 1] || null; },
  _requireLastRoute(method) {
    this._assertMutable();
    if (!this._lastRoute) throw new ConfigurationError(`router.${method}() must follow a route declaration`, { code: 'ROUTE_FLUENT_WITHOUT_ROUTE' });
    return this._lastRoute;
  },
  _registerRouteName(name, route) {
    const key = String(name);
    const existing = this._names.get(key);
    if (existing && existing !== route) {
      this._diagnose({ type: 'duplicate-route-name', name: key, existing: existing.path, route: route.path });
      if (this._app?.settings?.['strict route names']) throw new ConfigurationError(`Duplicate route name [${key}]`, { code: 'DUPLICATE_ROUTE_NAME' });
    }
    this._names.set(key, route);
  },
  _checkDuplicate(route) {
    const signature = `${route.method}\0${route.path}`;
    const duplicate = this._routeSignatures.get(signature);
    if (duplicate) {
      this._diagnose({ type: 'duplicate-route', method: route.method, path: route.path, orders: [duplicate.order, route.order] });
    } else {
      this._routeSignatures.set(signature, route);
    }
  },
  _assertMutable() {
    if (this._frozen) throw new ConfigurationError('Route registry is frozen', { code: 'ROUTES_FROZEN' });
  },
  _diagnose(entry) {
    const diagnostic = { at: Date.now(), ...entry };
    if (this._diagnosticLimit > 0) {
      this._routerDiagnostics.push(diagnostic);
      if (this._routerDiagnostics.length > this._diagnosticLimit) this._routerDiagnostics.shift();
    }
    if (this._diagnosticHandler) this._diagnosticHandler(diagnostic);
    else this._app?._diagnostics?.record?.(diagnostic);
    return diagnostic;
  },
};

class RouteGroupBuilder {
  constructor(router, options = {}) { this.router = router; this.options = { ...options }; }
  prefix(value) { this.options.prefix = joinPath(this.options.prefix || '/', value); return this; }
  name(value) { this.options.name = `${this.options.name || ''}${value}`; return this; }
  middleware(...handlers) { this.options.middleware = [...(this.options.middleware || []), ...flattenHandlers(handlers)]; return this; }
  where(value) { this.options.where = { ...(this.options.where || {}), ...(value || {}) }; return this; }
  domain(value) { this.options.domain = value; return this; }
  version(value) { this.options.version = value; return this; }
  timeout(value) { this.options.timeout = value; return this; }
  meta(value) { this.options.meta = { ...(this.options.meta || {}), ...(value || {}) }; return this; }
  group(callback) { return this.router.group(this.options, callback); }
}

class ResourceRegistrar {
  constructor(router, routes) { this.router = router; this.routes = routes; }
  middleware(...handlers) { this.router._assertMutable(); for (const route of this.routes) route.addMiddleware(...handlers); return this; }
  where(name, rule) { this.router._assertMutable(); for (const route of this.routes) route.where(name, rule); return this; }
  domain(value) { this.router._assertMutable(); for (const route of this.routes) { route.domainPattern = value; route.domainConstraint = compileDomain(value); } return this; }
  meta(value) { this.router._assertMutable(); for (const route of this.routes) Object.assign(route.meta, value); return this; }
}

function deepFreezeManifest(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreezeManifest(child, seen);
  return Object.freeze(value);
}

function dispatchMerged(router, middlewareMatches, routeMatches, req, res, out, pathname, suffix) {
  let middlewareIndex = 0;
  let routeIndex = 0;
  let currentError = null;
  let completed = false;
  let running = false;

  const done = (error) => {
    if (completed) return router._diagnose({ type: 'double-router-completion', error });
    completed = true;
    if (out) return out(error);
    if (error) {
      if (!res.headersSent && !res.writableEnded) { res.statusCode = error.statusCode || error.status || 500; res.end(); }
      else if (!res.writableEnded) res.destroy(error);
      return;
    }
    if (!res.headersSent && !res.writableEnded) { res.statusCode = 404; res.end(); }
  };

  const pickNext = () => {
    const middleware = middlewareIndex < middlewareMatches.length ? middlewareMatches[middlewareIndex] : null;
    const route = routeIndex < routeMatches.length ? routeMatches[routeIndex] : null;
    if (middleware && (!route || middleware.layer.order < route.layer.order)) { middlewareIndex++; return { kind: 'mw', value: middleware }; }
    if (route) { routeIndex++; return { kind: 'route', value: route }; }
    return null;
  };

  const invokeMiddleware = (match, error) => {
    const layer = match.layer;
    const originalUrl = req.url || '/';
    const originalParams = req.params;
    const originalBaseUrl = req.baseUrl || '';
    let restored = false;
    let called = false;
    let synchronous = true;
    let syncValue;

    const restore = () => {
      if (restored) return;
      restored = true;
      res.off?.('finish', restore);
      res.off?.('close', restore);
      req.url = originalUrl;
      req.params = originalParams;
      req.baseUrl = originalBaseUrl;
      req._parsedUrl = null;
    };

    // A terminal middleware normally does not call next(). Restore the mounted
    // request frame when the response completes so response hooks see the
    // original URL/baseUrl/params rather than a child-router view.
    res.once?.('finish', restore);
    res.once?.('close', restore);

    const advance = (value) => {
      if (called) return router._diagnose({ type: 'double-next', middleware: layer.path, handler: layer.fn?.name || 'mounted-router' });
      called = true;
      restore();
      if (synchronous) syncValue = value;
      else continueDispatch(value);
    };

    const matchLength = match.matchLen || 0;
    if (matchLength > 0) {
      const rest = pathname.slice(matchLength) || '/';
      req.url = `${rest}${suffix}`;
      req._parsedUrl = null;
    }
    if (match.params && (!layer.isRouter || layer.mergeParams)) req.params = originalParams == null ? match.params : mergeParams(originalParams, match.params);
    if (layer.isRouter) req.baseUrl = `${originalBaseUrl}${matchLength > 0 ? pathname.slice(0, matchLength) : ''}`;

    try {
      if (layer.isRouter) {
        layer.child.handle(req, res, advance);
      } else {
        const fn = router._resolveCallable(layer.fn, req, res);
        const returned = error ? fn(error, req, res, advance) : fn(req, res, advance);
        if (isPromiseLike(returned)) returned.catch((cause) => {
          if (called) {
            router._diagnose({ type: 'late-middleware-error', middleware: layer.path, error: cause });
            req.app?._onLateError?.(cause, req, res);
          } else advance(cause);
        });
      }
    } catch (cause) {
      if (called) {
        router._diagnose({ type: 'late-middleware-error', middleware: layer.path, error: cause });
        req.app?._onLateError?.(cause, req, res);
      } else advance(cause);
    }
    synchronous = false;
    return { continued: called, value: syncValue, restore };
  };

  const continueDispatch = (value) => {
    if (completed) return router._diagnose({ type: 'next-after-router-completion', value });
    if (value === NEXT_ROUTER) return done();
    if (value === NEXT_ROUTE) currentError = null;
    else currentError = value || null;
    run();
  };

  const run = () => {
    if (running || completed) return;
    running = true;
    while (!completed) {
      const candidate = pickNext();
      if (!candidate) { running = false; return done(currentError); }

      if (currentError) {
        if (candidate.kind !== 'mw' || !candidate.value.layer.isErrorHandler) continue;
        const outcome = invokeMiddleware(candidate.value, currentError);
        if (outcome.continued) { currentError = outcome.value || null; continue; }
        running = false;
        return;
      }

      if (candidate.kind === 'mw') {
        if (candidate.value.layer.isErrorHandler) continue;
        const outcome = invokeMiddleware(candidate.value, null);
        if (outcome.continued) {
          if (outcome.value === NEXT_ROUTER) { running = false; return done(); }
          currentError = outcome.value === NEXT_ROUTE ? null : (outcome.value || null);
          continue;
        }
        running = false;
        return;
      }

      const routeMatch = candidate.value;
      const originalParams = req.params;
      const originalDomainParams = req.domainParams;
      req.params = router._mergeParams && originalParams
        ? mergeParams(originalParams, routeMatch.params)
        : routeMatch.params;
      req.domainParams = routeMatch.domainParams || Object.create(null);
      let restored = false;
      const restore = () => {
        if (restored) return;
        restored = true;
        res.off?.('finish', restore);
        res.off?.('close', restore);
        req.params = originalParams;
        req.domainParams = originalDomainParams;
      };
      res.once?.('finish', restore);
      res.once?.('close', restore);
      let called = false;
      let synchronous = true;
      let syncValue;
      const routeNext = (value) => {
        if (called) return router._diagnose({ type: 'double-route-next', route: routeMatch.layer.path, value });
        called = true;
        restore();
        if (synchronous) syncValue = value;
        else continueDispatch(value);
      };
      try { routeMatch.layer.dispatch(req, res, routeNext, routeMatch.keys); }
      catch (error) { routeNext(error); }
      synchronous = false;
      if (called) {
        if (syncValue === NEXT_ROUTER) { running = false; return done(); }
        currentError = syncValue === NEXT_ROUTE ? null : (syncValue || null);
        continue;
      }
      running = false;
      return;
    }
    running = false;
  };

  run();
}

export { NEXT_ROUTE, NEXT_ROUTER, buildUrl };
