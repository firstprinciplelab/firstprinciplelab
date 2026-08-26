'use strict';

import { deepFreeze, isPlainObject, kebab } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StorageVariantDefinition {
  constructor(input = {}) {
    if (typeof input === 'string') input = { name: input };
    if (!isPlainObject(input)) throw new StorageStudioConfigurationError('Storage variant definition must be an object.');
    const name = kebab(input.name || input.id || '');
    if (!name) throw new StorageStudioConfigurationError('Storage variant name is required.');
    this.name = name;
    this.required = input.required === true;
    this.processor = input.processor ? String(input.processor) : null;
    this.contentType = input.contentType ? String(input.contentType).toLowerCase() : null;
    this.extension = input.extension ? String(input.extension).replace(/^\./, '').toLowerCase() : null;
    this.options = deepFreeze({ ...(input.options || {}) });
    this.visibility = input.visibility || null;
    this.retention = input.retention || null;
    Object.freeze(this);
  }

  static create(input = {}) { return input instanceof this ? input : new this(input); }
  toJSON() { return { name: this.name, required: this.required, processor: this.processor, contentType: this.contentType, extension: this.extension, options: this.options, visibility: this.visibility, retention: this.retention }; }
}

export default StorageVariantDefinition;
