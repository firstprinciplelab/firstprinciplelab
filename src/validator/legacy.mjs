'use strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const api = require('./legacy.cjs');
export const Validator = api.Validator;
export const SchemaValidator = api.SchemaValidator;
export const EmailDomainValidator = api.EmailDomainValidator;
export default api.SchemaValidator;
