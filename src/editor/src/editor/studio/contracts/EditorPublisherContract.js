'use strict';

import { deepFreeze } from '../support/index.js';

export class EditorPublisherContract {
  constructor(options = {}) {
    this.formats = Object.freeze(Array.from(new Set((options.formats || ['html', 'markdown', 'text', 'json']).map(String))));
    this.view = options.view || null;
    this.layout = options.layout || null;
    this.storage = options.storage || null;
    this.requireWorkflow = options.requireWorkflow !== false;
    this.integrity = options.integrity !== false;
    this.metadata = deepFreeze({ ...(options.metadata || {}) });
    Object.freeze(this);
  }
  static create(options = {}) { return options instanceof EditorPublisherContract ? options : new EditorPublisherContract(options); }
  async beforePublish(context) { return context; }
  async afterPublish(snapshot) { return snapshot; }
  toJSON() { return { formats: this.formats, view: this.view, layout: this.layout, storage: this.storage, requireWorkflow: this.requireWorkflow, integrity: this.integrity, metadata: this.metadata }; }
}
export default EditorPublisherContract;
