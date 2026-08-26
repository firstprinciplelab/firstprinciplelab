'use strict';
export class CacheWarmerRegistry {
  constructor(registry) { this.registry = registry; }
  list() { return this.registry.list('warmer'); }
  find(name) { return this.registry.find(name, 'warmer'); }
  require(name) { return this.registry.require(name, 'warmer'); }
}
export default CacheWarmerRegistry;
