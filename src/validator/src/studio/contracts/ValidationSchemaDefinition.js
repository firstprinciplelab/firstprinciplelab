'use strict';

const { cloneSafe, isPlainObject, stableStringify } = require('../../platform/support');

const ID_PATTERN = /^[a-z0-9][a-z0-9._:/-]{0,255}$/i;

function strings(value) {
  const list = Array.isArray(value) ? value : value == null ? [] : [value];
  return Object.freeze([...new Set(list.map(String).map((entry) => entry.trim()).filter(Boolean))]);
}

function freezeValue(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object') return value;
  if (seen.has(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) freezeValue(item, seen);
    return Object.freeze(value);
  }
  for (const item of Object.values(value)) freezeValue(item, seen);
  return Object.freeze(value);
}

class ValidationSchemaDefinition {
  static id = null;
  static version = '1.0.0';
  static description = '';
  static schema = Object.freeze({});
  static messages = Object.freeze({});
  static attributes = Object.freeze({});
  static tags = Object.freeze([]);
  static targets = Object.freeze(['node', 'browser']);
  static browser = Object.freeze({ expose: true, mode: 'hybrid' });
  static metadata = Object.freeze({});

  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!ID_PATTERN.test(id)) throw new TypeError('ValidationSchemaDefinition requires a stable, safe id.');
    const schema = this.schema;
    if (!schema || (!isPlainObject(schema) && typeof schema !== 'object')) {
      throw new TypeError(`Validation schema [${id}] must be an object or SchemaDefinition.`);
    }
    const browser = isPlainObject(this.browser) ? cloneSafe(this.browser) : {};
    const value = {
      kind: 'validation-schema',
      id,
      version: String(this.version || '1.0.0'),
      description: String(this.description || ''),
      schema,
      messages: cloneSafe(this.messages || {}),
      attributes: cloneSafe(this.attributes || {}),
      tags: strings(this.tags),
      targets: strings(this.targets || ['node', 'browser']),
      browser: {
        expose: browser.expose !== false,
        mode: String(browser.mode || 'hybrid'),
        sensitiveFields: strings(browser.sensitiveFields),
        metadata: cloneSafe(browser.metadata || {}),
      },
      metadata: cloneSafe(this.metadata || {}),
      source: this,
    };
    value.fingerprint = stableStringify({
      id: value.id,
      version: value.version,
      description: value.description,
      schema: value.schema,
      targets: value.targets,
      browser: value.browser,
      metadata: value.metadata,
    });
    return freezeValue(value);
  }
}

module.exports = { ValidationSchemaDefinition, ID_PATTERN };
