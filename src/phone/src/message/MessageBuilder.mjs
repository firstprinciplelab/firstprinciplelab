'use strict';

export class MessageBuilder {
  constructor(phone, seed = {}) { this.phone = phone; this.data = { ...seed }; }
  to(value) { this.data.to = value; return this; }
  from(value) { this.data.from = value; return this; }
  text(value) { this.data.message = value; return this; }
  body(value) { return this.text(value); }
  media(...urls) { this.data.mediaUrls = urls.flat(); return this; }
  via(provider) { this.data.provider = provider; return this; }
  fallback(...providers) { this.data.fallbackProviders = providers.flat(); return this; }
  unicode(value = true) { this.data.isUnicode = value; return this; }
  callback(url) { this.data.callbackUrl = url; return this; }
  idempotent(key) { this.data.idempotencyKey = key; return this; }
  reference(value) { this.data.clientReference = value; return this; }
  tenant(value) { this.data.tenantId = value; return this; }
  user(value) { this.data.userId = value; return this; }
  locale(value) { this.data.locale = value; return this; }
  template(name, data = {}) { this.data.template = name; this.data.templateData = data; return this; }
  priority(value) { this.data.priority = Number(value); return this; }
  tag(...values) { this.data.tags = [...(this.data.tags || []), ...values.flat()]; return this; }
  meta(value) { this.data.metadata = { ...(this.data.metadata || {}), ...(value || {}) }; return this; }
  options(value) { this.data.providerOptions = { ...(this.data.providerOptions || {}), ...(value || {}) }; return this; }
  at(value) { this.data.scheduleTime = value; return this; }
  expires(value) { this.data.expiresAt = value; return this; }
  send() { return this.phone.sendDetailed(this.data); }
  sendLegacy() { return this.phone.sendSMS(this.data); }
  queue() { return this.phone.queue(this.data); }
  later(value) { this.data.scheduleTime = value; return this.phone.queue(this.data); }
  inspect() { return { ...this.data }; }
}

export default MessageBuilder;
