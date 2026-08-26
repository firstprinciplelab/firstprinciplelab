'use strict';

const { cloneSafe } = require('../../platform/support');
const { ID_PATTERN } = require('./ValidationSchemaDefinition');

class ValidationRuleDefinition {
  static id = null;
  static version = '1.0.0';
  static description = '';
  static rule = null;
  static contract = Object.freeze({});
  static tags = Object.freeze([]);

  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!ID_PATTERN.test(id)) throw new TypeError('ValidationRuleDefinition requires a stable, safe id.');
    const rule = this.rule;
    if (typeof rule !== 'function' && typeof rule?.validate !== 'function') {
      throw new TypeError(`Validation rule [${id}] requires a function or validate() contract.`);
    }
    return Object.freeze({
      kind: 'validation-rule',
      id,
      version: String(this.version || '1.0.0'),
      description: String(this.description || ''),
      rule,
      contract: Object.freeze(cloneSafe(this.contract || {})),
      tags: Object.freeze([...new Set((this.tags || []).map(String))]),
      source: this,
    });
  }
}

module.exports = { ValidationRuleDefinition };
