'use strict';

const { ValidatorManager } = require('../ValidatorManager');

class ValidationException extends Error {
  constructor(result, options = {}) {
    super(options.message || 'The given data was invalid.');
    this.name = 'ValidationException';
    this.code = 'VALIDATION_FAILED';
    this.status = options.status || 422;
    this.result = result;
    this.errors = result?.errors || {};
    this.redirectTo = options.redirectTo || null;
  }
}

class FormRequest {
  constructor(options = {}) {
    this.app = options.app || null;
    this.request = options.request || options.req || null;
    this.response = options.response || options.res || null;
    this.manager = options.manager || this._resolve('validator.manager') || new ValidatorManager({ profile: options.profile || 'enterprise' });
    this._ownsManager = !options.manager && !this._resolve('validator.manager');
    this._result = null;
    this._input = null;
  }

  _resolve(key) {
    try { return this.app?.resolve?.(key) || this.request?.app?.resolve?.(key) || null; }
    catch { return null; }
  }

  authorize() { return true; }
  rules() { return {}; }
  messages() { return {}; }
  attributes() { return {}; }
  validationData() { return this._input || this.request?.body || {}; }
  prepareForValidation(data) { return data; }
  after() { return []; }
  passedValidation() {}
  failedValidation(result) { throw new ValidationException(result, { redirectTo: this.redirectTo?.() }); }
  failedAuthorization() {
    const error = new Error('This action is unauthorized.');
    error.name = 'AuthorizationException';
    error.code = 'AUTHORIZATION_DENIED';
    error.status = 403;
    throw error;
  }

  async validate(input = undefined, context = {}) {
    const authorized = await this.authorize();
    if (!authorized) return this.failedAuthorization();
    let data = input ?? this.validationData();
    data = await this.prepareForValidation(data) ?? data;
    this._input = data;
    const rules = this._applyMessagesAndAttributes(this.rules());
    const validator = this.manager.make(rules, { profile: this.manager.configuration.get('profile') });
    const result = await validator.validateAsync(data, {
      request: this.request,
      user: this.request?.user,
      tenantId: this.request?.tenantId,
      teamId: this.request?.teamId,
      transport: 'http',
      signal: this.request?.signal,
      ...context,
    });
    for (const callback of [].concat(await this.after(result) || []).filter((value) => typeof value === 'function')) {
      await callback(result, data, context);
    }
    result.refresh?.();
    this._result = result;
    if (!result.isValid) return this.failedValidation(result);
    await this.passedValidation(result);
    return result;
  }

  _applyMessagesAndAttributes(rules) {
    const messages = this.messages() || {};
    const attributes = this.attributes() || {};
    const out = { ...rules };
    for (const [field, rule] of Object.entries(out)) {
      const fieldMessages = Object.create(null);
      for (const [key, message] of Object.entries(messages)) {
        const prefix = `${field}.`;
        if (key.startsWith(prefix)) fieldMessages[key.slice(prefix.length)] = message;
        else if (key === field) fieldMessages['*'] = message;
      }
      if (!Object.keys(fieldMessages).length && !attributes[field]) continue;
      if (rule && typeof rule.message === 'function') {
        let built = rule;
        for (const [name, message] of Object.entries(fieldMessages)) built = built.message(name, message);
        if (attributes[field] && typeof built.label === 'function') built = built.label(attributes[field]);
        out[field] = built;
      } else if (typeof rule === 'object' && rule !== null && !Array.isArray(rule)) {
        out[field] = { ...rule, messages: { ...(rule.messages || {}), ...fieldMessages }, meta: { ...(rule.meta || {}), ...(attributes[field] ? { label: attributes[field] } : {}) } };
      }
    }
    return out;
  }

  validated() { return this._result?.validated?.() || {}; }
  safe() { return this._result?.safe?.() || null; }
  errors() { return this._result?.errorBag || null; }
  result() { return this._result; }
  input(key = undefined, fallback = undefined) {
    if (key === undefined) return this._input;
    return this._input?.[key] ?? fallback;
  }
  async close() { if (this._ownsManager) await this.manager.close(); }
}

module.exports = { FormRequest, ValidationException };


