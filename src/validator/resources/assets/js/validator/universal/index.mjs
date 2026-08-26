'use strict';

export * from './contracts.mjs';
export * from './errors.mjs';
export * from './support.mjs';
export * from './RuleParser.mjs';
export * from './RuleBuilder.mjs';
export * from './SchemaDefinition.mjs';
export * from './UniversalRuleRegistry.mjs';
export * from './builtins.mjs';
export * from './InputGuard.mjs';
export * from './SchemaCompiler.mjs';
export * from './ValidationScheduler.mjs';
export * from './ValidationEngine.mjs';
export * from './ValidationResult.mjs';
export * from './UniversalValidatorManager.mjs';

import { UniversalValidatorManager } from './UniversalValidatorManager.mjs';
import { Rule } from './RuleBuilder.mjs';
import { Schema } from './SchemaDefinition.mjs';

export const UniversalValidator = Object.freeze({
  manager: (options = {}) => new UniversalValidatorManager(options),
  compile: (schema, options = {}) => new UniversalValidatorManager(options).compile(schema, options),
  validate: (schema, data, context = {}, options = {}) => new UniversalValidatorManager(options).validate(schema, data, context, options),
  validateAsync: (schema, data, context = {}, options = {}) => new UniversalValidatorManager(options).validateAsync(schema, data, context, options),
  Rule,
  Schema,
});

export default UniversalValidator;
