'use strict';

import { createEditorId } from '../core/uid.js';
import { EditorOutboxRepository } from '../storage/EditorOutboxRepository.js';

function clone(value) {
  if (value == null) return value;
  return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
}

function identity(event = {}) {
  return `${event.tenantId ?? '_'}:${event.workspaceId ?? '_'}:${event.documentId ?? '_'}:${event.operationId ?? '_'}:${event.event ?? event.type ?? '_'}`;
}

export class MemoryEditorOutboxRepository extends EditorOutboxRepository {
  constructor() {
    super();
    this.events = new Map();
    this.identities = new Map();
  }

  async enqueue(event) {
    const key = identity(event);
    const existingId = this.identities.get(key);
    if (existingId && this.events.has(existingId)) return clone(this.events.get(existingId));
    const value = clone({
      id: event.id || createEditorId('outbox'),
      status: 'pending',
      attempts: 0,
      createdAt: new Date().toISOString(),
      nextAttemptAt: new Date().toISOString(),
      ...event,
    });
    this.events.set(value.id, value);
    this.identities.set(key, value.id);
    return clone(value);
  }

  async pending(options = {}) {
    const limit = Math.max(1, Number(options.limit) || 100);
    const now = Date.now();
    return clone(Array.from(this.events.values())
      .filter((event) => event.status === 'pending' && new Date(event.nextAttemptAt || 0).getTime() <= now)
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      .slice(0, limit));
  }

  async markPublished(id) {
    const event = this.events.get(String(id));
    if (!event) return null;
    event.status = 'published';
    event.publishedAt = new Date().toISOString();
    event.lastError = null;
    return clone(event);
  }

  async markFailed(id, error, options = {}) {
    const event = this.events.get(String(id));
    if (!event) return null;
    event.attempts = Number(event.attempts || 0) + 1;
    event.lastError = error?.message || String(error || 'unknown');
    event.status = event.attempts >= Number(options.maxAttempts || 10) ? 'dead' : 'pending';
    event.nextAttemptAt = new Date(Date.now() + 1_000 * (2 ** Math.min(event.attempts, 10))).toISOString();
    return clone(event);
  }

  async health() {
    return { ok: true, driver: 'memory', pending: Array.from(this.events.values()).filter((event) => event.status === 'pending').length };
  }
}
