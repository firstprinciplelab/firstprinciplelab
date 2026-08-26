'use strict';

export class EditorDocumentHandle {
  constructor(engine, documentId, context = {}) {
    this.engine = engine;
    this.documentId = String(documentId);
    this.context = Object.freeze({ ...context });
  }

  _with(patch) {
    return new EditorDocumentHandle(this.engine, this.documentId, { ...this.context, ...patch });
  }

  tenant(tenantId) { return this._with({ tenantId }); }
  workspace(workspaceId) { return this._with({ workspaceId }); }
  as(actor, actorId = actor?.id || actor?._id) { return this._with({ actor, user: actor, actorId }); }
  request(requestId) { return this._with({ requestId }); }
  expect(version) { return this._with({ expectedVersion: Number(version) }); }
  signal(signal) { return this._with({ signal }); }

  get(options = {}) { return this.engine.get(this.documentId, { ...options, context: { ...this.context, ...(options.context || {}) } }); }
  create(input = {}) { return this.engine.create({ ...input, id: this.documentId }, this.context); }
  apply(operation) { return this.engine.apply(this.documentId, operation, this.context); }
  save(document) { return this.engine.save({ ...document, id: this.documentId }, this.context); }
  delete() { return this.engine.delete(this.documentId, this.context); }
  html(options = {}) { return this.engine.renderHtml(this.documentId, { ...options, context: this.context }); }
  stream(options = {}) { return this.engine.renderHtmlStream(this.documentId, { ...options, context: this.context }); }
  text() { return this.engine.plainText(this.documentId, this.context); }
  history(options = {}) { return this.engine.history(this.documentId, { ...options, context: this.context }); }
  revisions(options = {}) { return this.engine.revisions(this.documentId, { ...options, context: this.context }); }
  revision(version) { return this.engine.revision(this.documentId, version, this.context); }
  restore(version) { return this.engine.restore(this.documentId, version, this.context); }
}

export class EditorManager {
  constructor(engine) {
    this.engine = engine;
  }

  document(id, context = {}) { return new EditorDocumentHandle(this.engine, id, context); }
  for(id, context = {}) { return this.document(id, context); }
  create(input, context = {}) { return this.engine.create(input, context); }
  health(options = {}) { return this.engine.health(options); }
  metrics() { return this.engine.metricsSnapshot(); }
}
