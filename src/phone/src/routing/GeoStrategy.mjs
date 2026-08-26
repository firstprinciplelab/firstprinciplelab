'use strict';
export class GeoStrategy {
  constructor(options = {}) { this.routes = options.routes || {}; this.fallback = options.fallback || []; }
  route(candidates, context = {}) {
    const destination = String(context.message?.to || '');
    let preferred = [];
    for (const [prefix, providers] of Object.entries(this.routes)) if (destination.startsWith(prefix) && prefix.length >= (preferred.prefixLength || 0)) { preferred = [...providers]; preferred.prefixLength = prefix.length; }
    const set = new Set(candidates);
    return [...preferred.filter((name) => set.has(name)), ...candidates.filter((name) => !preferred.includes(name))];
  }
}
export default GeoStrategy;
