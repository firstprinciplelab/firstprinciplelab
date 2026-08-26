#!/usr/bin/env node
'use strict';

const Validator = require('./submodules/validator');
const SchemaValidator = require('./submodules/app');
const EmailDomainValidator = require('./submodules/email-domain');
const Enterprise = require('./enterprise');
const Manifest = require('./manifest');
const Compatibility = require('./compatibility');
const Studio = require('./studio');
const Integrations = require('./integrations');
const { UniversalRuntimeLoader } = require('./runtime/node/UniversalRuntimeLoader');
const Provider = require('../ValidatorServiceProvider');

const api = {
  Validator,
  SchemaValidator,
  EmailDomainValidator,
  ValidatorServiceProvider: Provider.ValidatorServiceProvider || Provider,
  ValidatorDoctorCommand: Provider.ValidatorDoctorCommand,
  ValidatorRulesCommand: Provider.ValidatorRulesCommand,
  ValidatorExplainCommand: Provider.ValidatorExplainCommand,
  ValidatorBenchCommand: Provider.ValidatorBenchCommand,
  UniversalRuntimeLoader,
  ...Enterprise,
  ...Manifest,
  ...Compatibility,
  ...Studio,
  ...Integrations,
};

Validator.Rule = Enterprise.Rule;
Validator.Schema = Enterprise.Schema;
Validator.manager = (options = {}) => new Enterprise.ValidatorManager(options);
Validator.compile = (schema, options = {}) => new Enterprise.ValidatorManager(options).compile(schema, options);
Validator.create = Enterprise.createValidator;
Validator.universal = (options = {}) => new UniversalRuntimeLoader(options);
Validator.studio = (options = {}) => {
  const manager = options.manager || new Enterprise.ValidatorManager(options);
  const universal = options.universal || new UniversalRuntimeLoader(options.universal || {});
  const manifest = options.manifest || new Manifest.ValidatorManifestManager({ manager, root: options.root || process.cwd(), ...(options.manifestOptions || {}) });
  const compatibility = options.compatibility || new Compatibility.ValidatorCompatibilityLab({ api, manager, universal, root: options.root || process.cwd(), ...(options.compatibilityOptions || {}) });
  return new Studio.ValidatorStudioManager({ ...options, manager, universal, manifest, compatibility });
};

module.exports = api;
