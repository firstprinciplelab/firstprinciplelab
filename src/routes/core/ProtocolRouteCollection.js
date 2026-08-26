'use strict';

import { createHash } from 'node:crypto';
import RouteNameRegistry from './RouteNameRegistry.js';
import { DuplicateRouteError, RouteConfigurationError } from './errors/RouteError.js';
import { stableStringify } from '../support/safe.js';

export class ProtocolRouteCollection {
  constructor(protocol, options = {}) {
    this.protocol = String(protocol);
    this.duplicatePolicy = options.duplicatePolicy || 'error';
    this.routes = [];
    this.bySignature = new Map();
    this.names = new RouteNameRegistry({ protocol: this.protocol });
    this.frozen = false;
  }

  add(route) {
    if (this.frozen) throw new RouteConfigurationError(`${this.protocol} route collection is frozen.`, { protocol: this.protocol });
    const signature = route.signature();
    const existing = this.bySignature.get(signature);
    if (existing) {
      if (this.duplicatePolicy === 'replace') {
        const index = this.routes.indexOf(existing);
        if (index !== -1) this.routes[index] = route;
        this.bySignature.set(signature, route);
        route._collection = this;
        return route;
      }
      if (this.duplicatePolicy === 'ignore') return existing;
      throw new DuplicateRouteError(`Duplicate ${this.protocol} route '${signature}'.`, { protocol: this.protocol, route: signature });
    }
    route._collection = this;
    if (route.routeName) route.routeName = this.names.register(route, route.routeName, null);
    this.routes.push(route);
    this.bySignature.set(signature, route);
    return route;
  }

  get length() { return this.routes.length; }
  named(name) { return this.names.get(name); }
  list() { return this.routes.slice().sort((a, b) => a.order - b.order); }
  seal() { if (this.frozen) return this; for (const route of this.routes) route.seal(); this.names.freeze(); this.frozen = true; Object.freeze(this.routes); return this; }
  manifest() { return this.list().map((route) => route.manifest()); }
  fingerprint() { return createHash('sha256').update(stableStringify(this.manifest())).digest('hex'); }
}

export default ProtocolRouteCollection;


