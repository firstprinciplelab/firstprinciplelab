'use strict';

export class Route {
  constructor(method, path, handlers = [], router = null) {
    this.method = String(method).toUpperCase(); this.path = normalizePath(path); this.handlers = Array.isArray(handlers) ? handlers : [handlers]; this.router = router;
    this.middlewares = []; this.routeName = null; this.constraints = new Map(); this.timeoutMs = null; this.metadata = Object.create(null);
  }
  name(value) { this.routeName = String(value); this.router?._registerName(this); return this; }
  middleware(...values) { this.middlewares.push(...values.flat()); return this; }
  where(param, expression) { this.constraints.set(String(param), expression instanceof RegExp ? expression : new RegExp(String(expression))); return this; }
  timeout(ms) { this.timeoutMs = Math.max(1, Number(ms) || 1); return this; }
  meta(key, value) { if (arguments.length === 1 && key && typeof key === 'object') Object.assign(this.metadata, key); else this.metadata[key] = value; return this; }
  matches(params) { for (const [name, expression] of this.constraints) { expression.lastIndex = 0; if (!expression.test(String(params[name] ?? ''))) return false; } return true; }
  get handler() { return this.handlers[this.handlers.length - 1]; }
}
function normalizePath(path) { const value = `/${String(path || '/').replace(/^\/+|\/+$/g, '')}`; return value === '//' ? '/' : value; }
export default Route;
