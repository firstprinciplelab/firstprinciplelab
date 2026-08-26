'use strict';
import { freeze } from '../support/index.js';

function normalize(name, rule) {
  const value = rule && typeof rule === 'object' ? rule : { type: typeof rule === 'string' ? rule : 'any' };
  return freeze({
    name,
    type: value.type || value.kind || 'any',
    required: value.required === true,
    nullable: value.nullable === true,
    immutable: value.immutable === true,
    modelable: value.modelable === true,
    sensitive: value.sensitive === true,
    exposed: value.expose !== false && value.exposed !== false,
    alias: value.alias || null,
    maxBytes: value.maxBytes || null,
    maxDepth: value.maxDepth || null,
    hasDefault: Object.prototype.hasOwnProperty.call(value, 'default'),
  });
}

export class LivePropsCompiler {
  compile(definition) {
    const props = Object.entries(definition.props || {}).map(([name, rule]) => normalize(name, rule));
    const errors = [];
    for (const prop of props) {
      if (prop.sensitive && prop.exposed) errors.push({ code: 'sensitive_prop_exposed', prop: prop.name });
      if (prop.required && prop.hasDefault) errors.push({ code: 'required_prop_has_default', prop: prop.name });
    }
    return freeze({ props, errors, ok: errors.length === 0 });
  }
}
export default LivePropsCompiler;
