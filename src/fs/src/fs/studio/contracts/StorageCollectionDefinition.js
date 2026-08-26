'use strict';

import { array, deepFreeze, isPlainObject, kebab } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StorageCollectionDefinition {
  constructor(input = {}) {
    if (!isPlainObject(input)) throw new StorageStudioConfigurationError('Storage collection definition must be an object.');
    this.name = kebab(input.name || input.id || '');
    if (!this.name) throw new StorageStudioConfigurationError('Storage collection name is required.');
    this.assets = Object.freeze(array(input.assets).map(String));
    this.disk = input.disk ? String(input.disk) : null;
    this.prefix = input.prefix ? String(input.prefix) : null;
    this.visibility = input.visibility || null;
    this.tags = Object.freeze(array(input.tags).map(String));
    this.options = deepFreeze({ ...(input.options || {}) });
    Object.freeze(this);
  }

  static create(input = {}) { return input instanceof this ? input : new this(input); }
  toJSON() { return { name: this.name, assets: this.assets, disk: this.disk, prefix: this.prefix, visibility: this.visibility, tags: this.tags, options: this.options }; }
}

export default StorageCollectionDefinition;
