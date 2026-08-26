'use strict';

import { DuplicateRouteNameError, RouteConfigurationError } from './errors/RouteError.js';
import { normalizeName } from '../support/safe.js';

export class RouteNameRegistry {
  constructor(options = {}) {
    this.protocol = options.protocol || null;
    this.names = new Map();
    this.frozen = false;
  }

  register(route, value, previous = null) {
    if (this.frozen) throw new RouteConfigurationError('Route-name registry is frozen.', { protocol: this.protocol });
    const name = normalizeName(value, { label: 'route name', maxLength: 256 });
    if (!/^[A-Za-z0-9_.:-]+$/.test(name)) throw new RouteConfigurationError(`Invalid route name '${name}'.`, { protocol: this.protocol });
    if (previous && this.names.get(previous) === route) this.names.delete(previous);
    const existing = this.names.get(name);
    if (existing && existing !== route) {
      throw new DuplicateRouteNameError(`Duplicate ${this.protocol || 'protocol'} route name '${name}'.`, { protocol: this.protocol, route: name });
    }
    this.names.set(name, route);
    return name;
  }

  get(name) { return this.names.get(String(name)) || null; }
  has(name) { return this.names.has(String(name)); }
  freeze() { this.frozen = true; return this; }
  list() { return Array.from(this.names.keys()).sort(); }
}

export default RouteNameRegistry;


