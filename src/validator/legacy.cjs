'use strict';
const api = require('./src/index.js');
module.exports = {
  Validator: api.Validator,
  SchemaValidator: api.SchemaValidator,
  EmailDomainValidator: api.EmailDomainValidator,
};
module.exports.default = api.SchemaValidator;
