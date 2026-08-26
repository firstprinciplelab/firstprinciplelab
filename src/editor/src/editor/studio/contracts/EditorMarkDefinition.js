'use strict';

import { deepFreeze } from '../support/index.js';
import { EditorStudioValidationError } from '../errors/EditorStudioError.js';

export class EditorMarkDefinition {
  constructor(options = {}) {
    const type = String(options.type || options.name || '').trim();
    if (!/^[a-z][a-zA-Z0-9_-]*$/.test(type)) throw new EditorStudioValidationError(`Invalid editor mark type [${type}].`);
    this.type = type;
    this.priority = Number.isFinite(Number(options.priority)) ? Number(options.priority) : 100;
    this.inclusive = options.inclusive !== false;
    this.attrs = deepFreeze({ ...(options.attrs || {}) });
    this.client = deepFreeze({ ...(options.client || {}) });
    this.renderers = deepFreeze({ ...(options.renderers || {}) });
    Object.freeze(this);
  }
  static create(options) { return options instanceof EditorMarkDefinition ? options : new EditorMarkDefinition(typeof options === 'string' ? { type: options } : options); }
  toJSON() { return { type: this.type, priority: this.priority, inclusive: this.inclusive, attrs: this.attrs, client: this.client, renderers: this.renderers }; }
}
export default EditorMarkDefinition;
