'use strict';
export class LiveVariableValidator {
  validate(definition, variables, options = {}) { return definition.variables.validate(variables, options); }
}
export default LiveVariableValidator;
