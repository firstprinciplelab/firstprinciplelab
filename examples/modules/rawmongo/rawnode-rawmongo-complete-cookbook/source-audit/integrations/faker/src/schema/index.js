'use strict';

import { FakerSchema, defineSchema } from './Schema.js';
import { fromJsonSchema as convertJsonSchema, generatePatternString } from './JsonSchema.js';

export { FakerSchema, defineSchema };
export { FakerField, field, SKIP_FIELD } from './Field.js';
export { SchemaRegistry } from './SchemaRegistry.js';
export { generatePatternString };

export function fromJsonSchema(name, contract, options = {}) {
  return convertJsonSchema(name, contract, options, FakerSchema);
}
