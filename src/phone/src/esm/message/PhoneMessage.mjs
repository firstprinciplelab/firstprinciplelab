
'use strict';

import { createId, normalizeArray, safeClone } from '../support/utilities.mjs';

export class PhoneMessage {
  constructor(input = {}) {
    this.id = input.id || createId('phone');
    this.to = Object.freeze(normalizeArray(input.to).map(String));
    this.from = input.from == null ? null : String(input.from);
    this.body = String(input.body ?? input.message ?? input.text ?? '');
    this.mediaUrls = Object.freeze(normalizeArray(input.mediaUrls || input.media).map(String));
    this.isUnicode = input.isUnicode === true;
    this.encoding = input.encoding || (this.isUnicode ? 'ucs2' : 'gsm7');
    this.segments = Number(input.segments || 1);
    this.provider = input.provider ? String(input.provider).toLowerCase() : null;
    this.fallbackProviders = Object.freeze(normalizeArray(input.fallbackProviders).map((value) => String(value).toLowerCase()));
    this.callbackUrl = input.callbackUrl || input.statusCallback || null;
    this.idempotencyKey = input.idempotencyKey || null;
    this.clientReference = input.clientReference || input.reference || this.id;
    this.tenantId = input.tenantId || null;
    this.userId = input.userId || null;
    this.locale = input.locale || null;
    this.template = input.template || null;
    this.templateData = Object.freeze(safeClone(input.templateData || {}));
    this.priority = Number.isFinite(Number(input.priority)) ? Number(input.priority) : 0;
    this.scheduleAt = input.scheduleAt || input.scheduleTime || null;
    this.expiresAt = input.expiresAt || null;
    this.tags = Object.freeze(normalizeArray(input.tags).map(String));
    this.metadata = Object.freeze(safeClone(input.metadata || {}));
    this.providerOptions = Object.freeze(safeClone(input.providerOptions || {}));
    this.createdAt = input.createdAt ? new Date(input.createdAt) : new Date();
    Object.freeze(this);
  }

  toJSON() {
    return {
      id: this.id, to: [...this.to], from: this.from, body: this.body, mediaUrls: [...this.mediaUrls],
      isUnicode: this.isUnicode, encoding: this.encoding, segments: this.segments, provider: this.provider,
      fallbackProviders: [...this.fallbackProviders], callbackUrl: this.callbackUrl,
      idempotencyKey: this.idempotencyKey, clientReference: this.clientReference,
      tenantId: this.tenantId, userId: this.userId, locale: this.locale,
      template: this.template, templateData: safeClone(this.templateData), priority: this.priority,
      scheduleAt: this.scheduleAt, expiresAt: this.expiresAt, tags: [...this.tags],
      metadata: safeClone(this.metadata), providerOptions: safeClone(this.providerOptions),
      createdAt: this.createdAt.toISOString(),
    };
  }
}

export default PhoneMessage;
