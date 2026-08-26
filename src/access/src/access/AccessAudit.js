'use strict';

import { modelId, modelType, sanitizeObject } from './support/normalize.js';

export class AccessAudit {
  constructor({ app = null, db = null, events = null, logger = console, config = {} } = {}) {
    this.app = app;
    this.db = db;
    this.events = events;
    this.logger = logger || console;
    this.config = config || {};
    this.enabled = this.config.enabled !== false;
    this.collection = this.config.collection || this.config.collections?.audit || 'access_audit';
    this.store = this.config.store || 'events';
  }

  async record(action, payload = {}, context = null) {
    if (!this.enabled || this.store === 'none') return null;
    const entry = this._entry(action, payload, context);

    if (this.store === 'events' || this.store === 'both') {
      await this._dispatch(action, entry);
    }

    if (this.store === 'mongo' || this.store === 'both') {
      await this._insert(entry);
    }

    return entry;
  }

  async decision(decision) {
    const event = decision?.allowed ? 'access:decision:allowed' : 'access:decision:denied';
    return this.record(event, { decision: decision?.toJSON?.() || decision }, decision?.context || null);
  }

  _entry(action, payload, context) {
    const actor = context?.actor || context?.user || payload?.actor || null;
    return sanitizeObject({
      action,
      actor_id: payload.actor_id ?? modelId(actor),
      actor_type: payload.actor_type ?? (actor ? modelType(actor) : null),
      target_id: payload.target_id ?? modelId(payload.target),
      target_type: payload.target_type ?? (payload.target ? modelType(payload.target) : null),
      old_value: payload.old_value ?? null,
      new_value: payload.new_value ?? null,
      tenant_id: context?.tenantId ?? payload.tenant_id ?? null,
      team_id: context?.teamId ?? payload.team_id ?? null,
      request_id: context?.requestId ?? payload.request_id ?? null,
      ip: context?.ip ?? payload.ip ?? null,
      user_agent: context?.userAgent ?? payload.user_agent ?? null,
      metadata: payload.metadata || payload.meta || {},
      created_at: new Date(),
    });
  }

  async _dispatch(action, entry) {
    try {
      const events = this.events || this.app?.resolve?.('events');
      if (events && typeof events.dispatch === 'function') await events.dispatch(action, entry);
    } catch (err) {
      this.logger?.warn?.('[access:audit] event dispatch failed', err?.message || err);
    }
  }

  async _insert(entry) {
    try {
      const db = typeof this.db === 'function' ? this.db() : (this.db || this.app?.resolve?.('db') || this.app?.resolve?.('database') || null);
      const collection = db?.collection?.(this.collection);
      if (collection?.insertOne) await collection.insertOne(entry);
      else if (collection?.insert) await collection.insert(entry);
    } catch (err) {
      this.logger?.warn?.('[access:audit] insert failed', err?.message || err);
    }
  }
}

export default AccessAudit;
