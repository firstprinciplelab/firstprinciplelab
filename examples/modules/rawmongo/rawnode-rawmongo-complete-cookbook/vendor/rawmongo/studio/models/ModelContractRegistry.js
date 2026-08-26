'use strict';
export class ModelContractRegistry { constructor(options = {}) { this.registry = options.registry; } list() { return this.registry.list('model'); } get(name) { return this.registry.get(name, 'model'); } require(name) { return this.registry.require(name, 'model'); } }
export default ModelContractRegistry;
