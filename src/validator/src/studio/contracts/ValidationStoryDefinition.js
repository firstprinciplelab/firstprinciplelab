'use strict';

const { cloneSafe, isPlainObject } = require('../../platform/support');
const { ID_PATTERN } = require('./ValidationSchemaDefinition');

class ValidationStoryDefinition {
  static id = null;
  static schema = null;
  static description = '';
  static data = Object.freeze({});
  static context = Object.freeze({});
  static expected = Object.freeze({ valid: true });
  static tags = Object.freeze([]);

  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!ID_PATTERN.test(id)) throw new TypeError('ValidationStoryDefinition requires a stable, safe id.');
    const schema = String(this.schema || '').trim();
    if (!schema) throw new TypeError(`Validation story [${id}] requires a schema id.`);
    if (!isPlainObject(this.data)) throw new TypeError(`Validation story [${id}] data must be a plain object.`);
    return Object.freeze({
      kind: 'validation-story',
      id,
      schema,
      description: String(this.description || ''),
      data: Object.freeze(cloneSafe(this.data)),
      context: Object.freeze(cloneSafe(this.context || {})),
      expected: Object.freeze(cloneSafe(this.expected || {})),
      tags: Object.freeze([...new Set((this.tags || []).map(String))]),
      source: this,
    });
  }
}

module.exports = { ValidationStoryDefinition };
