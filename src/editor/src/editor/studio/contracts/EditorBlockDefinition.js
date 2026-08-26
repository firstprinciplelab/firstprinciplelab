'use strict';

import { deepFreeze } from '../support/index.js';
import { EditorStudioValidationError } from '../errors/EditorStudioError.js';

export class EditorBlockDefinition {
  constructor(options = {}) {
    const type = String(options.type || options.name || '').trim();
    if (!/^[a-z][a-zA-Z0-9_-]*$/.test(type)) throw new EditorStudioValidationError(`Invalid editor block type [${type}].`);
    this.type = type;
    this.version = Number.isSafeInteger(Number(options.version)) ? Number(options.version) : 1;
    this.group = String(options.group || 'content');
    this.capabilities = Object.freeze(Array.from(new Set((options.capabilities || []).map(String))));
    this.attrs = deepFreeze({ ...(options.attrs || {}) });
    this.client = deepFreeze({ ...(options.client || {}) });
    this.renderers = deepFreeze({ ...(options.renderers || {}) });
    this.migration = options.migration || null;
    Object.freeze(this);
  }
  static create(options) { return options instanceof EditorBlockDefinition ? options : new EditorBlockDefinition(typeof options === 'string' ? { type: options } : options); }
  toJSON() { return { type: this.type, version: this.version, group: this.group, capabilities: this.capabilities, attrs: this.attrs, client: this.client, renderers: this.renderers, migration: this.migration ? true : false }; }
}
export default EditorBlockDefinition;
