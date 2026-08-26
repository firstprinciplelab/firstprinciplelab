'use strict';

import { csv, deepFreeze, isPlainObject } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StorageDriverDefinition {
  constructor(input = {}) {
    if (!isPlainObject(input)) throw new StorageStudioConfigurationError('Storage driver definition must be an object.');
    this.name = String(input.name || '').trim();
    if (!this.name) throw new StorageStudioConfigurationError('Storage driver name is required.');
    this.scheme = String(input.scheme || this.name).toLowerCase();
    this.readOnly = input.readOnly === true;
    this.capabilities = Object.freeze(csv(input.capabilities));
    this.configuration = deepFreeze({ ...(input.configuration || {}) });
    Object.freeze(this);
  }

  static create(input = {}) { return input instanceof this ? input : new this(input); }
  create() { throw new StorageStudioConfigurationError(`Storage driver [${this.name}] must implement create().`, { code: 'STORAGE_DRIVER_CREATE_UNIMPLEMENTED' }); }
  toJSON() { return { name: this.name, scheme: this.scheme, readOnly: this.readOnly, capabilities: this.capabilities, configuration: this.configuration }; }
}

export default StorageDriverDefinition;
