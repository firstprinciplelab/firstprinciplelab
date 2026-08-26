'use strict';

export class EditorReplayPlanner {
  constructor(options = {}) { this.engineResolver = options.engineResolver || (() => null); this.maxOperations = Number(options.maxOperations) || 1000; }
  async plan(documentId, fromVersion, options = {}) {
    const engine = options.engine || this.engineResolver?.();
    if (!engine?.operationsSince) throw new Error('Editor engine does not expose operationsSince().');
    const limit = Math.min(Number(options.limit) || this.maxOperations, this.maxOperations);
    const operations = await engine.operationsSince(documentId, Number(fromVersion || 0), { ...(options.context || {}), limit });
    const latestVersion = operations.reduce((maximum, operation) => Math.max(maximum, Number(operation.version || operation.resultVersion || 0)), Number(fromVersion || 0));
    return Object.freeze({ ok: true, documentId: String(documentId), fromVersion: Number(fromVersion || 0), latestVersion, count: operations.length, truncated: operations.length >= limit, operations: Object.freeze(operations) });
  }
}
export default EditorReplayPlanner;
