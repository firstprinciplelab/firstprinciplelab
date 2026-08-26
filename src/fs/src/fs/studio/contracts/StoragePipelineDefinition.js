'use strict';

import { array, deepFreeze, isPlainObject } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StoragePipelineDefinition {
  constructor(input = {}) {
    if (!isPlainObject(input)) throw new StorageStudioConfigurationError('Storage pipeline must be an object.');
    this.name = String(input.name || 'default');
    this.beforeWrite = Object.freeze(array(input.beforeWrite));
    this.afterWrite = Object.freeze(array(input.afterWrite));
    this.beforePublish = Object.freeze(array(input.beforePublish));
    this.afterPublish = Object.freeze(array(input.afterPublish));
    this.onFailure = Object.freeze(array(input.onFailure));
    this.options = deepFreeze({ ...(input.options || {}) });
    Object.freeze(this);
  }

  static create(input = {}) { return input instanceof this ? input : new this(input); }
  toJSON() { return { name: this.name, beforeWrite: this.beforeWrite, afterWrite: this.afterWrite, beforePublish: this.beforePublish, afterPublish: this.afterPublish, onFailure: this.onFailure, options: this.options }; }
}

export default StoragePipelineDefinition;
