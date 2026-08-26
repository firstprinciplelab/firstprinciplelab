'use strict';

/** Module-side contributor adapter that keeps domain behavior in domain modules. */
export class ModuleHelperBridge {
  constructor(options = {}) {
    this.owner = String(options.owner || 'application');
    this.definitions = [];
  }

  define(name, handler, options = {}) {
    this.definitions.push({ ...options, name, handler, owner: options.owner || this.owner });
    return this;
  }

  defineMany(definitions = []) {
    for (const definition of definitions) this.definitions.push({ ...definition, owner: definition.owner || this.owner });
    return this;
  }

  contribute(runtime, options = {}) {
    return runtime.registerMany(this.definitions, options);
  }

  snapshot() {
    return Object.freeze({ owner: this.owner, helpers: Object.freeze(this.definitions.map((entry) => entry.name)) });
  }
}

export default ModuleHelperBridge;
