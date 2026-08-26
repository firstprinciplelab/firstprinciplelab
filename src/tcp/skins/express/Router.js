'use strict';

import Route from './Route.js';
import RouteCollection from './RouteCollection.js';

class Node {
  constructor() { this.children = new Map(); this.paramChildren = []; this.wildcardChild = null; this.routes = new Map(); }
}

export default class RadixRouter {
  constructor(options = {}) { this.root = new Node(); this.collection = new RouteCollection(); this.frozen = false; this.duplicatePolicy = options.duplicatePolicy || 'error'; }
  insert(method, path, ...handlers) {
    if (this.frozen) throw new Error('TCP_ROUTER_COMPILED');
    const list = handlers.flat(); if (!list.length) throw new TypeError('Route handler required');
    const route = new Route(method, path, list, this); let node = this.root;
    for (const segment of segments(route.path)) {
      if (segment.startsWith(':')) {
        const name = segment.slice(1); let entry = node.paramChildren.find((item) => item.name === name);
        if (!entry) { entry = { name, node: new Node() }; node.paramChildren.push(entry); }
        node = entry.node;
      } else if (segment.startsWith('*')) {
        const name = segment.slice(1) || '*'; if (!node.wildcardChild) node.wildcardChild = { name, node: new Node() }; node = node.wildcardChild.node;
      } else {
        if (!node.children.has(segment)) node.children.set(segment, new Node()); node = node.children.get(segment);
      }
    }
    const key = route.method;
    if (node.routes.has(key) && this.duplicatePolicy === 'error') throw new Error(`Duplicate TCP route: ${key} ${route.path}`);
    node.routes.set(key, route); this.collection.add(route); return route;
  }
  any(path, ...handlers) { return this.insert('ANY', path, ...handlers); }
  lookup(method, path) { const values = segments(path).map(decode); return this._match(this.root, values, 0, String(method).toUpperCase(), Object.create(null)); }
  _match(node, values, index, method, params) {
    if (index === values.length) {
      const route = node.routes.get(method) || node.routes.get('ANY');
      if (route && route.matches(params)) return { route, handler: route.handler, handlers: route.handlers, params: { ...params } };
      if (node.wildcardChild) {
        const nextParams = { ...params, [node.wildcardChild.name]: '' };
        const wildcardRoute = node.wildcardChild.node.routes.get(method) || node.wildcardChild.node.routes.get('ANY');
        if (wildcardRoute && wildcardRoute.matches(nextParams)) return { route: wildcardRoute, handler: wildcardRoute.handler, handlers: wildcardRoute.handlers, params: nextParams };
      }
      return null;
    }
    const segment = values[index];
    const staticNode = node.children.get(segment);
    if (staticNode) { const found = this._match(staticNode, values, index + 1, method, params); if (found) return found; }
    for (const entry of node.paramChildren) { const next = { ...params, [entry.name]: segment }; const found = this._match(entry.node, values, index + 1, method, next); if (found) return found; }
    if (node.wildcardChild) {
      const next = { ...params, [node.wildcardChild.name]: values.slice(index).join('/'), '*': values.slice(index).join('/') };
      const route = node.wildcardChild.node.routes.get(method) || node.wildcardChild.node.routes.get('ANY');
      if (route && route.matches(next)) return { route, handler: route.handler, handlers: route.handlers, params: next };
    }
    return null;
  }
  _registerName(route) { if (route.routeName) { const previous = this.collection.names.get(route.routeName); if (previous && previous !== route) throw new Error(`Duplicate TCP route name: ${route.routeName}`); this.collection.names.set(route.routeName, route); } }
  named(name) { return this.collection.named(name); }
  url(name, params = {}) { const route = this.named(name); if (!route) throw new Error(`Unknown TCP route name: ${name}`); return route.path.split('/').map((segment) => { if (segment.startsWith(':')) { const key = segment.slice(1); if (!(key in params)) throw new Error(`Missing route parameter: ${key}`); return encodeURIComponent(params[key]); } if (segment.startsWith('*')) { const key = segment.slice(1) || '*'; const value = params[key] ?? params['*']; if (value == null) throw new Error(`Missing wildcard parameter: ${key}`); return String(value).split('/').map(encodeURIComponent).join('/'); } return segment; }).join('/') || '/'; }
  compile() { this.frozen = true; Object.freeze(this.collection.routes); return this; }
  list() { return this.collection.list().map((route) => ({ method: route.method, path: route.path, name: route.routeName, middleware: route.middlewares.length, timeoutMs: route.timeoutMs, metadata: { ...route.metadata } })); }
}
function segments(path) { return String(path || '/').split('?')[0].split('/').filter(Boolean); }
function decode(value) { try { return decodeURIComponent(value); } catch { return value; } }
