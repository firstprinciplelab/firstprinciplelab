'use strict';

export class EditorPublicationOperations {
  constructor(options = {}) { this.manager = options.manager; this.guard = options.guard; }
  plan(documentId, options = {}) { return this.guard.plan('publication:publish', { ...options, definition: options.definition }); }
  async publish(documentId, options = {}) { this.guard.assert('publication:publish', { ...options, definition: options.definition }); return this.manager.publish(documentId, options); }
  async unpublish(id, options = {}) { this.guard.assert('publication:unpublish', options); return this.manager.unpublish(id, options); }
  async rollback(id, options = {}) { this.guard.assert('publication:rollback', options); return this.manager.rollback(id, options); }
}
export default EditorPublicationOperations;
