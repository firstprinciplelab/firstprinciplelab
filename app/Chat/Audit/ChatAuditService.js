'use strict';

import { createHmac, createHash } from 'node:crypto';
import ChatAuditEntry from '#models/ChatAuditEntry.js';
import { cloneSafe, publicId, safeError, stableStringify } from '../Support/safe.js';

export default class ChatAuditService {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.required = options.required === true;
    this.key = options.key ? String(options.key) : null;
    this.retentionMs = Math.max(60_000, Number(options.retentionMs) || 90 * 86_400_000);
    this.logger = options.logger || console;
    this.stats = { recorded: 0, failures: 0 };
    this.lastError = null;
  }

  async record(event, context = {}) {
    if (!this.enabled) return null;
    const now = new Date();
    const entry = {
      id: publicId('audit'),
      event: String(event),
      actor_id: context.actor?.id ? String(context.actor.id) : null,
      actor_type: context.actor?.guest === true ? 'guest' : context.actor ? 'user' : 'system',
      room_slug: context.room ? String(context.room) : null,
      subject_type: context.subjectType || null,
      subject_id: context.subjectId ? String(context.subjectId) : null,
      request_id: context.requestId ? String(context.requestId) : null,
      route_name: context.routeName ? String(context.routeName) : null,
      outcome: context.outcome || 'success',
      metadata: cloneSafe(context.metadata || {}),
      expires_at: new Date(now.getTime() + this.retentionMs),
    };
    entry.integrity_hash = this._hash(entry);
    try {
      const model = await ChatAuditEntry.create(entry);
      this.stats.recorded++;
      return model;
    } catch (error) {
      this.stats.failures++;
      this.lastError = safeError(error);
      this.logger?.warn?.('[ChatAuditService] Audit write failed.', this.lastError);
      if (this.required) throw error;
      return null;
    }
  }

  snapshot() { return Object.freeze({ enabled: this.enabled, required: this.required, keyed: Boolean(this.key), retentionMs: this.retentionMs, stats: { ...this.stats }, lastError: this.lastError }); }
  _hash(value) { const payload = stableStringify(value); return this.key ? createHmac('sha256', this.key).update(payload).digest('hex') : createHash('sha256').update(payload).digest('hex'); }
}
