'use strict';

import { deepFreeze } from '../support/index.js';

export class EditorScenario {
  constructor(input = {}) {
    this.definition = String(input.definition || '');
    this.name = String(input.name || 'default');
    this.document = deepFreeze({ ...(input.document || {}) });
    this.variables = deepFreeze({ ...(input.variables || {}) });
    this.context = deepFreeze({ ...(input.context || {}) });
    this.operations = Object.freeze([...(input.operations || [])]);
    this.expect = deepFreeze({ ...(input.expect || {}) });
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    Object.freeze(this);
  }
  static create(input) { return input instanceof EditorScenario ? input : new EditorScenario(input); }
  toJSON() { return { definition: this.definition, name: this.name, document: this.document, variables: this.variables, context: this.context, operations: this.operations, expect: this.expect, metadata: this.metadata }; }
}
export default EditorScenario;
