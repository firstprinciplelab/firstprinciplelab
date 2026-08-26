'use strict';

export class RouteRegistrar {
  constructor(router, attributes = {}) {
    this.router = router;
    this.attributes = normalize(attributes);
  }

  prefix(prefix) {
    return new RouteRegistrar(this.router, { ...this.attributes, prefix: joinPrefix(this.attributes.prefix, prefix) });
  }

  name(prefix) {
    return new RouteRegistrar(this.router, { ...this.attributes, name: joinName(this.attributes.name, prefix) });
  }

  middleware(...middleware) {
    return new RouteRegistrar(this.router, { ...this.attributes, middleware: this.attributes.middleware.concat(flat(middleware)) });
  }

  where(param, pattern) {
    return new RouteRegistrar(this.router, { ...this.attributes, where: { ...(this.attributes.where || {}), [param]: pattern } });
  }

  meta(key, value) {
    const meta = { ...(this.attributes.meta || {}) };
    if (key && typeof key === 'object') Object.assign(meta, key);
    else meta[key] = value;
    return new RouteRegistrar(this.router, { ...this.attributes, meta });
  }

  version(version) {
    const v = String(version || '').replace(/^\/+|\/+$/g, '');
    return this.prefix(v ? `/${v}` : '').meta('version', v);
  }

  group(callback) {
    return this.router.group(this.attributes, callback);
  }

  get(path, ...handlers) { return this._add('get', path, handlers); }
  post(path, ...handlers) { return this._add('post', path, handlers); }
  put(path, ...handlers) { return this._add('put', path, handlers); }
  patch(path, ...handlers) { return this._add('patch', path, handlers); }
  delete(path, ...handlers) { return this._add('delete', path, handlers); }
  options(path, ...handlers) { return this._add('options', path, handlers); }
  head(path, ...handlers) { return this._add('head', path, handlers); }
  all(path, ...handlers) { return this._add('all', path, handlers); }
  app(path, source, options = {}) { return this.group((r) => r.app(path, source, options)); }
  sdspa(path, source, options = {}) { return this.group((r) => r.sdspa(path, source, options)); }
  spa(path, source, options = {}) { return this.group((r) => r.spa(path, source, options)); }
  liveSpa(path, source, options = {}) { return this.group((r) => r.liveSpa(path, source, options)); }
  liveSdspa(path, source, options = {}) { return this.group((r) => r.liveSdspa(path, source, options)); }
  sdspaGroup(application, options, callback) {
    return this.group((router) => router.sdspaGroup(application, options, callback));
  }
  resource(name, controller, options = {}) { return this.group((r) => r.resource(name, controller, options)); }
  apiResource(name, controller, options = {}) { return this.group((r) => r.apiResource(name, controller, options)); }
  fallback(...handlers) { return this.group((r) => r.fallback(...handlers)); }

  _add(method, path, handlers) {
    return this.group((r) => r[method](path, ...handlers));
  }
}

function normalize(attrs) {
  return {
    prefix: attrs.prefix || '',
    name: attrs.name || attrs.as || '',
    middleware: flat(attrs.middleware || []),
    where: attrs.where || null,
    meta: attrs.meta || null,
  };
}

function flat(value) {
  const out = [];
  const stack = Array.isArray(value) ? value.slice() : [value];
  while (stack.length) {
    const item = stack.shift();
    if (Array.isArray(item)) stack.unshift(...item);
    else if (item != null) out.push(item);
  }
  return out;
}

function joinPrefix(a, b) {
  const left = String(a || '').replace(/\/+$/g, '');
  const right = String(b || '').replace(/^\/+|\/+$/g, '');
  if (!left && !right) return '';
  if (!left) return '/' + right;
  if (!right) return left;
  return left + '/' + right;
}

function joinName(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (!left) return right;
  if (!right) return left;
  return left.endsWith('.') || right.startsWith('.') ? left + right : left + '.' + right;
}
