'use strict';

export class PhoneMessage {
  constructor(data = {}) {
    this.id = data.id;
    this.to = data.to;
    this.from = data.from || null;
    this.body = data.body;
    this.mediaUrls = Object.freeze([...(data.mediaUrls || [])]);
    this.encoding = data.encoding;
    this.segments = data.segments;
    this.units = data.units;
    this.provider = data.provider || null;
    this.fallbackProviders = Object.freeze([...(data.fallbackProviders || [])]);
    this.callbackUrl = data.callbackUrl || null;
    this.idempotencyKey = data.idempotencyKey || null;
    this.clientReference = data.clientReference || null;
    this.tenantId = data.tenantId || null;
    this.userId = data.userId || null;
    this.locale = data.locale || null;
    this.template = data.template || null;
    this.priority = Number(data.priority || 0);
    this.scheduleTime = data.scheduleTime || null;
    this.expiresAt = data.expiresAt || null;
    this.tags = Object.freeze([...(data.tags || [])]);
    this.metadata = Object.freeze({ ...(data.metadata || {}) });
    this.providerOptions = Object.freeze({ ...(data.providerOptions || {}) });
    this.createdAt = data.createdAt || new Date();
    Object.freeze(this);
  }

  toJSON() {
    return {
      id: this.id, to: this.to, from: this.from, body: this.body, mediaUrls: this.mediaUrls,
      encoding: this.encoding, segments: this.segments, provider: this.provider,
      fallbackProviders: this.fallbackProviders, callbackUrl: this.callbackUrl,
      idempotencyKey: this.idempotencyKey, clientReference: this.clientReference,
      tenantId: this.tenantId, userId: this.userId, locale: this.locale, template: this.template,
      priority: this.priority, scheduleTime: this.scheduleTime, expiresAt: this.expiresAt,
      tags: this.tags, metadata: this.metadata, providerOptions: this.providerOptions,
      createdAt: this.createdAt,
    };
  }
}

export default PhoneMessage;
