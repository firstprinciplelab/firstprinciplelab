'use strict';

import { RouteConcurrencyError } from './errors/RouteError.js';

export class RouteConcurrencyGate {
  constructor(limit = 0, options = {}) {
    this.limit = Math.max(0, Number(limit) || 0);
    this.active = 0;
    this.highWater = 0;
    this.rejected = 0;
    this.code = options.code || 'ROUTE_CONCURRENCY_EXCEEDED';
  }

  async run(callback, details = null) {
    if (this.limit > 0 && this.active >= this.limit) {
      this.rejected++;
      throw new RouteConcurrencyError('Route concurrency limit exceeded.', { code: this.code, details });
    }
    this.active++;
    this.highWater = Math.max(this.highWater, this.active);
    try { return await callback(); }
    finally { this.active = Math.max(0, this.active - 1); }
  }

  snapshot() { return { limit: this.limit, active: this.active, highWater: this.highWater, rejected: this.rejected }; }
}

export default RouteConcurrencyGate;


