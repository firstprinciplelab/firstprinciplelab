'use strict';

export class ViewComponentRegistry {
  constructor(registry) {
    this.registry = registry;
  }

  all() {
    return this.registry.all(
      'component',
    );
  }

  get(id) {
    return this.registry.get(
      id,
      'component',
    );
  }

  require(id) {
    return this.registry.require(
      id,
      'component',
    );
  }
}

export default ViewComponentRegistry;
