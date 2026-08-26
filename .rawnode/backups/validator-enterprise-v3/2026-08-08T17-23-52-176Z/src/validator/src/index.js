#!/usr/bin/env node
'use strict';

const Validator = require('./submodules/validator');
const SchemaValidator = require('./submodules/app');
const EmailDomainValidator = require('./submodules/email-domain');
const Enterprise = require('./enterprise');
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
  ...Enterprise,
};

Validator.Rule = Enterprise.Rule;
Validator.Schema = Enterprise.Schema;
Validator.manager = (options = {}) => new Enterprise.ValidatorManager(options);
Validator.compile = (schema, options = {}) => new Enterprise.ValidatorManager(options).compile(schema, options);
Validator.create = Enterprise.createValidator;

module.exports = api;
