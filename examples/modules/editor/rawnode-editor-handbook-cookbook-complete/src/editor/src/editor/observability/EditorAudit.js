'use strict';

function safeId(value) {
  if (value == null) return null;
  return String(value).slice(0, 512);
}

export class EditorAudit {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.events = options.events || null;
    this.logger = options.logger || console;
    this.repository = options.repository || null;
    this.historyLimit = Math.max(0, Number(options.historyLimit) || 256);
    this.history = [];
  }

  async record(action, context = {}, resource = {}, details = {}) {
    if (!this.enabled) return null;
    const entry = Object.freeze({
      action: String(action),
      actorId: safeId(context.actorId),
      tenantId: safeId(context.tenantId),
      workspaceId: safeId(context.workspaceId),
      documentId: safeId(resource.id || resource.documentId),
      operationId: safeId(details.operationId),
      requestId: safeId(context.requestId),
      traceId: safeId(context.traceId),
      transport: safeId(context.transport),
      success: details.success !== false,
      code: safeId(details.code),
      version: Number.isFinite(Number(details.version)) ? Number(details.version) : null,
      createdAt: new Date().toISOString(),
    });

    if (this.historyLimit > 0) {
      this.history.push(entry);
      if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
    }
    try { await this.repository?.save?.(entry); } catch (error) { this.logger?.warn?.('[editor.audit] persistence failed', { error: error?.message }); }
    try {
      if (typeof this.events?.dispatchDeferred === 'function') this.events.dispatchDeferred('editor:audit', entry);
      else this.events?.dispatch?.('editor:audit', entry);
    } catch (error) { this.logger?.warn?.('[editor.audit] event failed', { error: error?.message }); }
    return entry;
  }

  snapshot() {
    return this.history.slice();
  }
}
