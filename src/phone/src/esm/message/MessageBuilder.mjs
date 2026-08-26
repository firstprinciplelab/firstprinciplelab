
'use strict';

import { durationMs, normalizeArray, safeClone } from '../support/utilities.mjs';

export class MessageBuilder {
  constructor(manager, state = {}) { this.manager = manager; this.state = { ...safeClone(state) }; }
  _set(key, value) { this.state[key] = value; return this; }
  to(value) { return this._set('to', value); }
  from(value) { return this._set('from', value); }
  text(value) { return this._set('message', value); }
  body(value) { return this.text(value); }
  media(...urls) { return this._set('mediaUrls', urls.flat().filter(Boolean)); }
  via(provider) { return this._set('provider', provider); }
  fallback(...providers) { return this._set('fallbackProviders', providers.flat().filter(Boolean)); }
  callback(url) { return this._set('callbackUrl', url); }
  idempotent(key) { return this._set('idempotencyKey', key); }
  reference(value) { return this._set('clientReference', value); }
  tenant(value) { return this._set('tenantId', value); }
  user(value) { return this._set('userId', value); }
  locale(value) { return this._set('locale', value); }
  template(name, data = {}) { this.state.template = name; this.state.templateData = safeClone(data); return this; }
  priority(value) { return this._set('priority', Number(value)); }
  tags(...values) { return this._set('tags', values.flat().filter(Boolean)); }
  metadata(value) { return this._set('metadata', { ...(this.state.metadata || {}), ...safeClone(value) }); }
  options(provider, value) { this.state.providerOptions = { ...(this.state.providerOptions || {}), [provider]: safeClone(value) }; return this; }
  unicode(value = true) { return this._set('isUnicode', value === true); }
  expiresAt(value) { return this._set('expiresAt', value); }
  scheduleAt(value) { return this._set('scheduleAt', value); }
  later(value) { const ms = value instanceof Date ? value.getTime() - Date.now() : durationMs(value, Number(value || 0)); return this.scheduleAt(new Date(Date.now() + Math.max(0, ms))); }
  clone() { return new MessageBuilder(this.manager, this.state); }
  async send(options = {}) { return this.manager.send({ ...this.state, ...options }); }
  async sendRaw(options = {}) { return this.manager.sendLegacy({ ...this.state, ...options }); }
  async queue(options = {}) { return this.manager.queueMessage({ ...this.state, ...options }); }
  toJSON() { return safeClone(this.state); }
}

export default MessageBuilder;
