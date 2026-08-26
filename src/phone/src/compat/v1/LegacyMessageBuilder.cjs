'use strict';
class LegacyMessageBuilder {
  constructor(phone, seed = {}) { this.phone = phone; this.data = { ...seed }; }
  to(value) { this.data.to = value; return this; } from(value) { this.data.from = value; return this; }
  text(value) { this.data.message = value; return this; } body(value) { return this.text(value); }
  media(...values) { this.data.mediaUrls = values.flat(); return this; } via(value) { this.data.provider = value; return this; }
  fallback(...values) { this.data.fallbackProviders = values.flat(); return this; } unicode(value = true) { this.data.isUnicode = value; return this; }
  callback(value) { this.data.callbackUrl = value; return this; } idempotent(value) { this.data.idempotencyKey = value; return this; }
  reference(value) { this.data.clientReference = value; return this; } tenant(value) { this.data.tenantId = value; return this; }
  user(value) { this.data.userId = value; return this; } locale(value) { this.data.locale = value; return this; }
  priority(value) { this.data.priority = Number(value); return this; } tag(...values) { this.data.tags = [...(this.data.tags || []), ...values.flat()]; return this; }
  meta(value) { this.data.metadata = { ...(this.data.metadata || {}), ...(value || {}) }; return this; }
  options(value) { this.data.providerOptions = { ...(this.data.providerOptions || {}), ...(value || {}) }; return this; }
  at(value) { this.data.scheduleTime = value; return this; } expires(value) { this.data.expiresAt = value; return this; }
  send() { return this.phone.sendDetailed(this.data); } sendLegacy() { return this.phone.sendSMS(this.data); }
  queue() { return this.phone.queue(this.data); } later(value) { this.data.scheduleTime = value; return this.phone.queue(this.data); }
  inspect() { return { ...this.data }; }
}
module.exports = LegacyMessageBuilder;
