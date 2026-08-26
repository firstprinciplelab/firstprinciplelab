'use strict';

const { cloneSafe } = require('../support');

function normalizeLocale(locale) {
  return String(locale || 'en').trim().replace('_', '-') || 'en';
}

function interpolate(template, replacements = {}) {
  return String(template || '').replace(/{([^}]+)}/g, (match, key) => {
    const value = replacements[key];
    if (value === undefined || value === null) return match;
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'object') return value.path || value.$ref || JSON.stringify(value);
    return String(value);
  });
}

class MessageRegistry {
  constructor(options = {}) {
    this.fallbackLocale = normalizeLocale(options.fallbackLocale || 'en');
    this.locales = new Map();
    this.attributes = new Map();
    for (const [locale, messages] of Object.entries(options.locales || {})) {
      this.register(locale, messages, options.attributes?.[locale]);
    }
  }

  register(locale, messages = {}, attributes = undefined) {
    const key = normalizeLocale(locale);
    const current = this.locales.get(key) || Object.create(null);
    this.locales.set(key, Object.freeze({ ...current, ...(messages || {}) }));
    if (attributes) {
      const names = this.attributes.get(key) || Object.create(null);
      this.attributes.set(key, Object.freeze({ ...names, ...attributes }));
    }
    return this;
  }

  has(locale) { return this.locales.has(normalizeLocale(locale)); }

  _candidates(locale) {
    const normalized = normalizeLocale(locale);
    const language = normalized.split('-')[0];
    return Array.from(new Set([normalized, language, this.fallbackLocale, 'en']));
  }

  template(locale, key, fallback = undefined) {
    for (const candidate of this._candidates(locale)) {
      const messages = this.locales.get(candidate);
      if (!messages) continue;
      if (Object.prototype.hasOwnProperty.call(messages, key)) return messages[key];
      const lower = String(key || '').toLowerCase();
      if (Object.prototype.hasOwnProperty.call(messages, lower)) return messages[lower];
    }
    return fallback;
  }

  attribute(locale, field, fallback = undefined) {
    for (const candidate of this._candidates(locale)) {
      const attributes = this.attributes.get(candidate);
      if (attributes && Object.prototype.hasOwnProperty.call(attributes, field)) return attributes[field];
    }
    return fallback;
  }

  format(locale, key, fallback, replacements = {}) {
    return interpolate(this.template(locale, key, fallback), replacements);
  }

  snapshot() {
    return {
      fallbackLocale: this.fallbackLocale,
      locales: Object.fromEntries(Array.from(this.locales, ([locale, messages]) => [locale, cloneSafe(messages)])),
      attributes: Object.fromEntries(Array.from(this.attributes, ([locale, attributes]) => [locale, cloneSafe(attributes)])),
    };
  }
}

module.exports = { MessageRegistry, interpolate, normalizeLocale };


