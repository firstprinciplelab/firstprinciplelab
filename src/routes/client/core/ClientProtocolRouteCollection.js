'use strict';

import { clientRouteError } from './errors/ClientProtocolRouteError.js';

export class ClientProtocolRouteCollection {
  constructor(protocol) {
    this.protocol = protocol;
    this.routes = [];
    this.byName = new Map();
    this.incomingExact = new Map();
    this.incomingDynamic = [];
    this.lifecycle = new Map();
  }

  add(route) {
    const name = route.nameOrSignature;
    if (this.byName.has(name)) {
      const existing = this.byName.get(name);
      if (sameContract(existing, route)) return existing;
      throw clientRouteError(
        `Duplicate client route name '${name}'.`,
        'CLIENT_ROUTE_DUPLICATE',
        { protocol: this.protocol, route: name },
      );
    }
    this.routes.push(route);
    this.byName.set(name, route);

    if (route.direction === 'server-to-client') {
      const value = route.event || route.path;
      if (route.pattern.dynamic) this.incomingDynamic.push(route);
      else if (value) {
        if (!this.incomingExact.has(value)) this.incomingExact.set(value, []);
        this.incomingExact.get(value).push(route);
      }
    }
    if (route.direction === 'lifecycle' && route.lifecycle) {
      if (!this.lifecycle.has(route.lifecycle)) this.lifecycle.set(route.lifecycle, []);
      this.lifecycle.get(route.lifecycle).push(route);
    }
    return route;
  }

  reindex(route, previousName = null) {
    const nextName = route.nameOrSignature;
    if (previousName && this.byName.get(previousName) === route) this.byName.delete(previousName);
    const conflict = this.byName.get(nextName);
    if (conflict && conflict !== route) {
      throw clientRouteError(
        `Duplicate client route name '${nextName}'.`,
        'CLIENT_ROUTE_DUPLICATE',
        { protocol: this.protocol, route: nextName },
      );
    }
    this.byName.set(nextName, route);
    return route;
  }

  get(name) { return this.byName.get(String(name || '')) || null; }
  has(name) { return this.byName.has(String(name || '')); }

  matchIncoming(value) {
    const exact = this.incomingExact.get(String(value || '')) || [];
    if (exact.length) return exact.map((route) => ({ route, params: Object.create(null) }));
    const matches = [];
    for (const route of this.incomingDynamic) {
      const params = route.pattern.match(value);
      if (params) matches.push({ route, params });
    }
    return matches;
  }

  lifecycleRoutes(name) { return this.lifecycle.get(String(name || '')) || []; }
  list(filter = {}) {
    return this.routes.filter((route) => {
      if (filter.direction && route.direction !== filter.direction) return false;
      if (filter.kind && route.kind !== filter.kind) return false;
      return true;
    });
  }

  clear() {
    this.routes.length = 0;
    this.byName.clear();
    this.incomingExact.clear();
    this.incomingDynamic.length = 0;
    this.lifecycle.clear();
  }
}

function sameContract(a, b) {
  return a.direction === b.direction && a.kind === b.kind && a.event === b.event && a.path === b.path && a.method === b.method && a.lifecycle === b.lifecycle;
}

export default ClientProtocolRouteCollection;
