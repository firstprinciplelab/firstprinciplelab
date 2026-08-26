'use strict';

const { ValidatorManager, ManagedValidator } = require('./ValidatorManager');
const { ValidatorConfiguration, PROFILE_DEFAULTS } = require('./ValidatorConfiguration');
const { RuleRegistry } = require('./RuleRegistry');
const { Rule, RuleBuilder, FieldReference } = require('./RuleBuilder');
const { Schema, SchemaDefinition } = require('./SchemaDefinition');
const { SchemaCompiler, CompiledSchema, CompiledField } = require('./SchemaCompiler');
const { ValidationEngine } = require('./ValidationEngine');
const { ValidationContext } = require('./ValidationContext');
const { ValidationResult, SafeValidatedInput } = require('./ValidationResult');
const { ValidationIssue } = require('./ValidationIssue');
const { ErrorBag } = require('./ErrorBag');
const Errors = require('./errors');
const { ValidatorMetrics } = require('./observability/ValidatorMetrics');
const { ValidatorHealth } = require('./observability/ValidatorHealth');
const { MessageRegistry } = require('./localization/MessageRegistry');
const { ValidationWorkerPool } = require('./workers/ValidationWorkerPool');
const { ValidationDatabaseAdapter } = require('./adapters/DatabaseAdapter');
const { RawMongoValidationAdapter } = require('./adapters/RawMongoValidationAdapter');
const { FormRequest, ValidationException } = require('./integrations/FormRequest');
const { createValidationMiddleware, attachValidationHelpers, sendValidationError } = require('./integrations/ValidationMiddleware');
const Transport = require('./integrations/TransportValidationMiddleware');
const { ValidatorFake, FakeDatabaseAdapter } = require('./testing/ValidatorFake');
const { CompatibilityProbe } = require('./compatibility/CompatibilityProbe');
const { baseline: compatibilityManifest, capturePublicApi, comparePublicApi } = require('./compatibility/PublicApiManifest');
const Constants = require('./constants');
const { ValidatorManifestCompiler } = require('../manifest/ValidatorManifestCompiler');
const { ValidatorManifestValidator } = require('../manifest/ValidatorManifestValidator');
const { ValidatorManifestManager } = require('../manifest/ValidatorManifestManager');
const { ValidatorCompatibilityLab } = require('../compatibility/ValidatorCompatibilityLab');
const { DifferentialValidationRunner } = require('../compatibility/DifferentialValidationRunner');
const { BehavioralContractManifest } = require('../compatibility/BehavioralContractManifest');
const { UniversalRuntimeLoader } = require('../runtime/node/UniversalRuntimeLoader');

function createValidator(schema, options = {}) {
  const manager = options.manager || new ValidatorManager(options);
  const validator = manager.make(schema, options);
  validator.ownsManager = !options.manager;
  const close = validator.close;
  validator.close = async () => {
    if (typeof close === 'function') await close.call(validator);
    if (validator.ownsManager) await manager.close();
  };
  return validator;
}

module.exports = {
  ValidatorManager,
  ManagedValidator,
  ValidatorConfiguration,
  PROFILE_DEFAULTS,
  RuleRegistry,
  Rule,
  RuleBuilder,
  FieldReference,
  Schema,
  SchemaDefinition,
  SchemaCompiler,
  CompiledSchema,
  CompiledField,
  ValidationEngine,
  ValidationContext,
  ValidationResult,
  SafeValidatedInput,
  ValidationIssue,
  ErrorBag,
  ValidatorMetrics,
  ValidatorHealth,
  MessageRegistry,
  ValidationWorkerPool,
  ValidationDatabaseAdapter,
  RawMongoValidationAdapter,
  FormRequest,
  ValidationException,
  createValidationMiddleware,
  attachValidationHelpers,
  sendValidationError,
  ...Transport,
  ValidatorFake,
  FakeDatabaseAdapter,
  CompatibilityProbe,
  compatibilityManifest,
  capturePublicApi,
  comparePublicApi,
  ValidatorManifestCompiler,
  ValidatorManifestValidator,
  ValidatorManifestManager,
  ValidatorCompatibilityLab,
  DifferentialValidationRunner,
  BehavioralContractManifest,
  UniversalRuntimeLoader,
  createValidator,
  ...Errors,
  ...Constants,
};


